/* global document, fetch, setTimeout */
// The feed's hearts and comments (public issue 727, stage 2, PR3), pasted into the page beside the account script (Dev.astro): plain
// browser JavaScript, no imports. The page's markup carries no number: the counts come from /api/dev/social/ and are written here,
// and only when the store answered (a failed read shows nothing, never 0). Signed out, the heart and the comment stay links to the
// landing, where the sign-in is; this script changes nothing for a reader who is not signed in but the counts.
// Everything shown from the store (a name, a comment) is set as text, never as markup, and only this site is asked.
(function () {
  var rows = Array.prototype.slice.call(document.querySelectorAll('[data-item]'));
  var DAY = 86400000;
  var HOUR = 3600000;
  // how long a claim has left, in words; `warn` in its last 24 hours
  var leftWords = function (ms) {
    if (ms <= 0) return 'It ran out.';
    if (ms <= DAY) {
      var h = Math.max(1, Math.ceil(ms / HOUR));
      return 'Runs out in ' + h + (h === 1 ? ' hour' : ' hours') + '. Work on the pull request keeps it, or give it back.';
    }
    var d = Math.floor(ms / DAY);
    var hh = Math.floor((ms % DAY) / HOUR);
    return d + (d === 1 ? ' day ' : ' days ') + hh + (hh === 1 ? ' hour' : ' hours') + ' left.';
  };
  var PROGRESS = { taken: 'Taken. No pull request yet.', pr: 'A pull request is open.', done: 'Done.' };

  // ---- My work (the personal area): the account's claims, read from /api/dev/mywork/, set as text
  var workBox = document.querySelector('[data-t="mywork"]');
  if (workBox) {
    var wnote = workBox.querySelector('[data-t="work-note"]');
    var wlist = workBox.querySelector('[data-t="work-list"]');
    var tpl = document.getElementById('dev-work-t');
    var wsay = function (text) {
      wnote.textContent = text;
      wnote.hidden = !text;
    };
    var drawWork = function (list) {
      while (wlist.firstChild) wlist.removeChild(wlist.firstChild);
      wsay(list.length ? '' : 'You have not taken a task yet. Open the feed and press "Join the work" on one.');
      list.forEach(function (c) {
        var li = tpl.content.firstElementChild.cloneNode(true);
        var q = function (n) { return li.querySelector('[data-t="' + n + '"]'); };
        q('label').textContent = c.label;
        q('progress').textContent = (PROGRESS[c.progress] || '') + (c.pr && c.progress !== 'done' ? ' (#' + c.pr + ')' : '');
        q('clock').textContent = c.progress === 'done' ? '' : leftWords(c.leftMs);
        if (c.state === 'warning' && c.progress !== 'done') li.classList.add('warn');
        q('give').addEventListener('click', function () {
          fetch('/api/dev/claim/', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: c.item, action: 'give' }) })
            .then(function (r) { if (r.ok) li.remove(); else wsay('That did not work. Try again in a minute.'); })
            .catch(function () { wsay('That did not work. Try again in a minute.'); });
        });
        wlist.appendChild(li);
      });
    };
    fetch('/api/dev/mywork/', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return wsay('Your work cannot be read right now. Try again in a minute.');
        var out = d.signedIn !== true;
        var signin = workBox.querySelector('[data-t="work-signin"]');
        if (signin) signin.hidden = !out;
        if (out) return;
        drawWork(d.claims || []);
      })
      .catch(function () { wsay('Your work cannot be read right now. Try again in a minute.'); });
  }

  if (!rows.length) return;
  var signedIn = false;
  var team = false;
  var byItem = {};
  rows.forEach(function (row) {
    byItem[row.getAttribute('data-item')] = row;
  });
  var part = function (root, name) {
    return root.querySelector('[data-t="' + name + '"]');
  };
  var toast = document.querySelector('[data-t="toast"]');
  var say = function (text) {
    if (!toast) return;
    toast.textContent = text;
    toast.hidden = !text;
    if (text) setTimeout(function () { toast.hidden = true; }, 6000);
  };
  var WORDS = {
    rate: 'That is too fast. Try again in a few minutes.',
    full: 'This thread is full.',
    blocked: 'This account cannot do that.',
    too_long: 'The comment is longer than 500 characters.',
    empty: 'Write something first.',
    signed_out: 'Your session ended. Sign in again.',
    closed: 'This is not open yet.',
    own: 'You cannot report your own comment.',
  };
  var why = function (res, data) {
    return (data && WORDS[data.error]) || (res.status === 429 ? WORDS.rate : 'That did not work. Try again in a minute.');
  };
  var send = function (path, body) {
    return fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) { return { res: res, data: data }; });
    });
  };

  // ---- the numbers
  var setCount = function (row, kind, n) {
    var el = row.querySelector('[data-n="' + kind + '"]');
    if (!el) return;
    el.textContent = n > 0 ? String(n) : '';
    el.hidden = !(n > 0);
  };
  var bump = function (row, kind, by) {
    var el = row.querySelector('[data-n="' + kind + '"]');
    setCount(row, kind, Math.max(0, (Number(el && el.textContent) || 0) + by));
  };
  fetch('/api/dev/social/')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (c) {
      if (!c || !c.likes || !c.comments) return;
      rows.forEach(function (row) {
        var item = row.getAttribute('data-item');
        setCount(row, 'likes', c.likes[item] || 0);
        setCount(row, 'comments', c.comments[item] || 0);
      });
    })
    .catch(function () {});

  // ---- who: the heart and the comment become buttons for a signed-in account
  var press = function (row, on) {
    var a = row.querySelector('[data-act="like"]');
    if (!a) return;
    a.classList.toggle('on', on);
    a.setAttribute('aria-pressed', String(on));
  };
  fetch('/api/dev/likes/', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.signedIn) return;
      signedIn = true;
      rows.forEach(function (row) {
        ['like', 'comment'].forEach(function (act) {
          var a = row.querySelector('[data-act="' + act + '"]');
          if (a) {
            a.setAttribute('role', 'button');
            if (act === 'like') a.setAttribute('aria-pressed', 'false');
          }
        });
      });
      (d.items || []).forEach(function (item) {
        if (byItem[item]) press(byItem[item], true);
      });
    })
    .catch(function () {});

  // ---- a task: "Join the work" opens a panel; the claim lives in the store (see web/src/dev/claim.ts)
  var me = null;
  var mine = {};
  var taken = {};
  var stateOf = function (item) {
    return mine[item] ? 'mine' : taken[item] ? 'taken' : 'free';
  };
  var paintJoin = function (row) {
    var a = row.querySelector('[data-act="join"]');
    if (!a) return;
    var st = stateOf(row.getAttribute('data-item'));
    a.textContent = st === 'mine' ? 'Yours' : st === 'taken' ? 'Taken' : 'Join the work';
    a.classList.toggle('on', st === 'mine');
    a.setAttribute('aria-disabled', String(st === 'taken'));
    // a link to the sign-in until someone is signed in: only then is it a button
    if (me) a.setAttribute('role', 'button');
  };
  var readClaims = function () {
    return Promise.all([
      fetch('/api/dev/claims/').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch('/api/dev/mywork/', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    ]).then(function (both) {
      taken = {};
      mine = {};
      ((both[0] && both[0].taken) || []).forEach(function (i) { taken[i] = true; });
      me = both[1] && both[1].signedIn ? both[1] : null;
      (me ? me.claims : []).forEach(function (c) {
        if (c.state !== 'expired' && c.progress !== 'done') mine[c.item] = c;
      });
      rows.forEach(paintJoin);
    });
  };
  readClaims();
  var fillTask = function (row, box) {
    var item = row.getAttribute('data-item');
    var st = stateOf(item);
    part(box, 'free').hidden = st !== 'free';
    part(box, 'mine').hidden = st !== 'mine';
    if (st === 'mine') {
      part(box, 'left').textContent = leftWords(mine[item].leftMs);
      return;
    }
    var isPr = item.indexOf('pr:') === 0;
    var who = me ? me.who : '';
    part(box, 'what').textContent = isPr ? 'Take part in this pull request.' : 'Take this task.';
    part(box, 'anonrow').hidden = !isPr;
    part(box, 'notice').textContent = isPr
      ? 'A note on the pull request will say that ' + (part(box, 'anon').checked ? '"a developer"' : who) + ' is taking part' + (me && me.provider === 'google' && !part(box, 'anon').checked ? ' (your display name from Google)' : '') + '. The note is public on GitHub and stays there after the claim ends, after you give the task back and after you delete your account, because this site cannot change GitHub.'
      : 'Nothing is posted on GitHub for this task. This page only shows it as taken, without your name.';
  };
  var openTask = function (row) {
    var box = row.querySelector('[data-task]');
    if (!box) return;
    var item = row.getAttribute('data-item');
    if (stateOf(item) === 'taken') return say('Someone has this one. Pick another.');
    if (!box.hasChildNodes()) {
      box.appendChild(document.getElementById('dev-task-t').content.firstElementChild.cloneNode(true));
      // a Google display name is usually a real name: it is shown on GitHub only when the person unticks this; a GitHub login is public already
      part(box, 'anon').checked = Boolean(me && me.provider === 'google');
      part(box, 'anon').addEventListener('change', function () { fillTask(row, box); });
      part(box, 'cancel').addEventListener('click', function () { box.hidden = true; });
      var act = function (action) {
        return send('/api/dev/claim/', { item: item, action: action, asDeveloper: part(box, 'anon').checked }).then(
          function (o) {
            if (o.res.ok) return readClaims().then(function () { fillTask(row, box); });
            say(o.data && o.data.error === 'taken' ? 'Someone has this one. Pick another.' : o.data && o.data.error === 'limit' ? 'You hold three tasks already. Give one back first.' : o.data && o.data.error === 'gone' ? 'This task is no longer open.' : why(o.res, o.data));
            return readClaims().then(function () { fillTask(row, box); });
          },
          function () { say(why({ status: 0 }, null)); },
        );
      };
      part(box, 'take').addEventListener('click', function () { act('take'); });
      part(box, 'give').addEventListener('click', function () { act('give'); });
    }
    fillTask(row, box);
    box.hidden = !box.hidden;
  };

  // ---- a heart
  var toggleLike = function (row) {
    var a = row.querySelector('[data-act="like"]');
    var on = !a.classList.contains('on');
    press(row, on);
    send('/api/dev/like/', { item: row.getAttribute('data-item'), on: on }).then(
      function (out) {
        if (out.res.ok && out.data) {
          press(row, out.data.on === true);
          setCount(row, 'likes', out.data.likes);
        } else {
          press(row, !on);
          say(why(out.res, out.data));
        }
      },
      function () {
        press(row, !on);
        say(why({ status: 0 }, null));
      },
    );
  };

  // ---- a thread
  var when = function (iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
  };
  var render = function (row, list, c) {
    var item = row.getAttribute('data-item');
    var li = document.getElementById('dev-comment-t').content.firstElementChild.cloneNode(true);
    part(li, 'name').textContent = c.name;
    part(li, 'at').textContent = when(c.at);
    part(li, 'text').textContent = c.text;
    if (c.hidden) {
      li.classList.add('hidden');
      part(li, 'flag').hidden = false;
      part(li, 'flag').textContent = c.hidden === 'team' ? 'Hidden by the team' : 'Hidden after reports';
    }
    var drop = function () {
      li.remove();
      if (!c.hidden) bump(row, 'comments', -1);
    };
    var act = function (name, show, label, fn) {
      var b = part(li, name);
      b.hidden = !show;
      if (label) b.textContent = label;
      b.addEventListener('click', fn);
    };
    act('report', signedIn && !c.mine, null, function () {
      send('/api/dev/report/', { item: item, id: c.id }).then(function (o) {
        say(o.res.ok ? 'Reported. Thank you.' : why(o.res, o.data));
        if (o.res.ok) part(li, 'report').hidden = true;
      });
    });
    act('delete', c.mine || team, null, function () {
      send('/api/dev/comment-delete/', { item: item, id: c.id }).then(function (o) {
        if (o.res.ok) drop();
        else say(why(o.res, o.data));
      });
    });
    act('hide', team, c.hidden ? 'Show again' : 'Hide', function () {
      send('/api/dev/mod/', { action: c.hidden ? 'unhide' : 'hide', item: item, id: c.id }).then(function (o) {
        if (o.res.ok) load(row);
        else say(why(o.res, o.data));
      });
    });
    act('block', team && !c.mine, null, function () {
      send('/api/dev/mod/', { action: 'block', item: item, id: c.id }).then(function (o) {
        if (o.res.ok) load(row);
        else say(why(o.res, o.data));
      });
    });
    list.appendChild(li);
  };
  var load = function (row) {
    var box = row.querySelector('[data-thread]');
    var list = part(box, 'list');
    fetch('/api/dev/comments/?item=' + encodeURIComponent(row.getAttribute('data-item')), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return say(WORDS.closed);
        team = d.team === true;
        while (list.firstChild) list.removeChild(list.firstChild);
        d.comments.forEach(function (c) { render(row, list, c); });
        part(box, 'empty').hidden = d.comments.length > 0;
      })
      .catch(function () { say(why({ status: 0 }, null)); });
  };
  var openThread = function (row) {
    var box = row.querySelector('[data-thread]');
    if (!box) return;
    if (!box.hasChildNodes()) {
      box.appendChild(document.getElementById('dev-thread-t').content.firstElementChild.cloneNode(true));
      var form = part(box, 'form');
      var text = form.querySelector('textarea');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        send('/api/dev/comments/', { item: row.getAttribute('data-item'), text: text.value, asDeveloper: part(form, 'anon').checked }).then(
          function (o) {
            button.disabled = false;
            if (o.res.ok && o.data && o.data.comment) {
              text.value = '';
              part(box, 'empty').hidden = true;
              var list = part(box, 'list');
              var before = list.firstChild;
              render(row, list, o.data.comment);
              if (before) list.insertBefore(list.lastChild, before);
              bump(row, 'comments', 1);
            } else say(why(o.res, o.data));
          },
          function () {
            button.disabled = false;
            say(why({ status: 0 }, null));
          },
        );
      });
      load(row);
    }
    box.hidden = !box.hidden;
  };

  document.addEventListener('click', function (e) {
    if (!signedIn) return;
    var a = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!a) return;
    var row = a.closest('[data-item]');
    if (!row) return;
    var act = a.getAttribute('data-act');
    if (act === 'like') {
      e.preventDefault();
      toggleLike(row);
    } else if (act === 'comment') {
      e.preventDefault();
      openThread(row);
    } else if (act === 'join') {
      e.preventDefault();
      openTask(row);
    }
  });
})();
