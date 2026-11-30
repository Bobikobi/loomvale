/* global document, fetch, setTimeout */
// What players wrote, in the developers' feed (public issue 727, stage 2, item 3b-2), pasted into the page beside the other scripts
// (Dev.astro): plain browser JavaScript, no imports, and it does nothing on a page without the feed's list. The words come from
// /api/dev/voices/ after the page loads, for a signed-in account only; each is the closed copy the server kept (docs/legal/STRIP_RULE.md)
// and is set as TEXT, never as markup: the strip does not escape HTML. An entry has no heart, no comment and no id on the page
// (R8: a player's words are not reused anywhere else). Nothing is stored in the browser, not even the chosen filter. Only this site is asked.
// The team also gets the waiting list: each held copy with the reasons it needs reading, to approve (words may be taken out, never put
// in) or delete.
(function () {
  var list = document.querySelector('[data-t="feed-list"]');
  if (!list) return;
  var q = function (name) {
    return document.querySelector('[data-t="' + name + '"]');
  };
  var part = function (root, name) {
    return root.querySelector('[data-t="' + name + '"]');
  };
  var words = {};
  try {
    words = JSON.parse(list.getAttribute('data-chip-words') || '{}');
  } catch {
    words = {};
  }
  var KINDS = { feedback: 'Feedback', review: 'Review', report: 'Report' };
  var filters = q('filters');
  var toast = q('toast');
  var say = function (text) {
    if (!toast) return;
    toast.textContent = text;
    toast.hidden = !text;
    if (text) setTimeout(function () { toast.hidden = true; }, 6000);
  };
  var WORDS = {
    gone: 'That copy is already gone.',
    not_removal: 'You can take words out, not put new ones in.',
    empty: 'Nothing would be left to show. Delete it instead.',
    full: 'The approved list is full. Delete one first.',
    team: 'Only the team can do that.',
    signed_out: 'Your session ended. Sign in again.',
  };
  var why = function (res, data) {
    if (data && WORDS[data.error]) return WORDS[data.error];
    return res && res.status === 429 ? 'That is too fast. Try again in a few minutes.' : 'That did not work. Try again in a minute.';
  };

  // a day `YYYY-MM-DD` as DD.MM.YY, cut from the text (a date-only string moves when it goes through a time zone)
  var dayShort = function (day) {
    return day.slice(8, 10) + '.' + day.slice(5, 7) + '.' + day.slice(2, 4);
  };
  var join = function (ids) {
    return ids.map(function (id) { return words[id] || id; }).join(', ');
  };

  // one entry's shared parts: its kind, its day, the stars, the chips and where in the game it was written
  var fill = function (li, e) {
    part(li, 'kind').textContent = KINDS[e.kind] || e.kind;
    part(li, 'day').textContent = dayShort(e.day);
    part(li, 'rating').textContent = e.rating ? e.rating + ' of 5 stars' : '';
    part(li, 'rating').hidden = !e.rating;
    ['liked', 'confused'].forEach(function (k) {
      var el = part(li, k);
      var ids = e[k] || [];
      el.textContent = ids.length ? (k === 'liked' ? 'Liked: ' : 'Found confusing: ') + join(ids) : '';
      el.hidden = !ids.length;
    });
    var where = part(li, 'where');
    if (where) {
      var bits = [];
      if (e.map) bits.push('map ' + e.map);
      if (e.quest) bits.push('quest ' + e.quest);
      if (e.build) bits.push(e.build);
      where.textContent = bits.length ? 'In the game: ' + bits.join(', ') + '.' : '';
      where.hidden = !bits.length;
    }
  };

  // ---- the filter: all of it, the pull requests, or what players wrote
  var current = 'all';
  var none = false;
  var CAP = 100; // the server sends at most the newest 100 approved copies
  var apply = function () {
    q('voice-none').hidden = !none || current === 'pr';
    Array.prototype.forEach.call(list.children, function (li) {
      li.hidden = current !== 'all' && li.getAttribute('data-src') !== current;
    });
    Array.prototype.forEach.call(filters.querySelectorAll('[data-f]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-f') === current));
    });
  };
  filters.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('[data-f]') : null;
    if (!b) return;
    current = b.getAttribute('data-f');
    apply();
  });

  // ---- the feed: the approved copies among the pull requests, newest day first (a pull request by the day it last changed)
  var drawVoices = function (voices) {
    Array.prototype.slice.call(list.querySelectorAll('[data-src="voice"]')).forEach(function (li) { li.remove(); });
    var tpl = document.getElementById('dev-voice-t');
    voices
      .slice()
      // newest day first; within a day by the opaque id, so a reload never reshuffles the page
      .sort(function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0; })
      .forEach(function (e) {
        var li = tpl.content.firstElementChild.cloneNode(true);
        fill(li, e);
        part(li, 'text').textContent = e.text;
        part(li, 'text').hidden = !e.text;
        var before = null;
        Array.prototype.some.call(list.children, function (row) {
          var day = row.getAttribute('data-day') || '';
          if (day < e.day) { before = row; return true; }
          return false;
        });
        li.setAttribute('data-day', e.day);
        list.insertBefore(li, before);
      });
    none = voices.length === 0;
    q('voice-cap').hidden = voices.length < CAP;
  };

  // ---- the waiting list (the team only)
  var queueBox = q('queue');
  var queueList = q('queue-list');
  var drawQueue = function (held) {
    while (queueList.firstChild) queueList.removeChild(queueList.firstChild);
    q('queue-count').textContent = held.length + ' waiting';
    var tpl = document.getElementById('dev-queue-t');
    held.forEach(function (e) {
      var li = tpl.content.firstElementChild.cloneNode(true);
      fill(li, e);
      var marks = part(li, 'marks');
      (e.why || []).forEach(function (m) {
        var s = document.createElement('span');
        s.className = 'chip need';
        s.textContent = m;
        marks.appendChild(s);
      });
      marks.hidden = !(e.why || []).length;
      var edit = part(li, 'edit');
      edit.value = e.text;
      edit.hidden = !e.text;
      var buttons = [part(li, 'approve'), part(li, 'delete')];
      var send = function (body) {
        buttons.forEach(function (b) { b.disabled = true; });
        return fetch('/api/dev/voice-mod/', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          .then(function (res) {
            return res.json().catch(function () { return null; }).then(function (data) {
              if (res.ok || res.status === 404) {
                // the row goes at once and the count follows; the read after it only refreshes the feed
                li.remove();
                q('queue-count').textContent = queueList.children.length + ' waiting';
                if (!res.ok) say(why(res, data));
                return load();
              }
              say(why(res, data));
              buttons.forEach(function (b) { b.disabled = false; });
            });
          })
          .catch(function () {
            say(why(null, null));
            buttons.forEach(function (b) { b.disabled = false; });
          });
      };
      part(li, 'approve').addEventListener('click', function () {
        var body = { action: 'approve', id: e.id };
        // the words are sent only when the team changed them
        if (e.text && edit.value !== e.text) body.text = edit.value;
        send(body);
      });
      part(li, 'delete').addEventListener('click', function () {
        send({ action: 'delete', id: e.id });
      });
      queueList.appendChild(li);
    });
    queueBox.hidden = false;
  };

  // ---- the read
  var load = function () {
    return fetch('/api/dev/voices/?queue=1', { credentials: 'same-origin' })
      .then(function (res) {
        if (res.status === 401) {
          q('voice-signin').hidden = false;
          return null;
        }
        if (!res.ok) throw new Error('read');
        return res.json();
      })
      .then(function (d) {
        if (!d) return;
        q('voice-error').hidden = true;
        q('voice-signin').hidden = true;
        filters.hidden = false;
        q('voice-notice').hidden = false;
        drawVoices(d.voices || []);
        if (d.team === true && d.queue) drawQueue(d.queue);
        else queueBox.hidden = true;
        apply();
      })
      .catch(function () {
        q('voice-error').hidden = false;
      });
  };
  load();
})();
