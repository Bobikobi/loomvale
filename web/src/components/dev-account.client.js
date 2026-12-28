/* global document, fetch, URLSearchParams, location */
// The developers' area's one account script (public issue 727, stage 2). It is pasted into every page of the area as text (see
// Dev.astro), so it is plain browser JavaScript with no imports. It asks /api/dev/me/ who is signed in and changes the words
// the page already holds: nothing is built from the answer but text (textContent), never markup, and nothing is fetched from
// another origin. Every part of the page it works on is found by a `data-dev` name.
(function () {
  var all = function (name) {
    return Array.prototype.slice.call(document.querySelectorAll('[data-dev="' + name + '"]'));
  };
  var show = function (name, on) {
    all(name).forEach(function (e) {
      e.hidden = !on;
    });
  };
  var say = function (name, text) {
    all(name).forEach(function (e) {
      e.textContent = text;
    });
  };
  var on = function (name, fn) {
    all(name).forEach(function (e) {
      e.addEventListener('click', fn);
    });
  };
  var post = function (path, body) {
    return fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  };
  var landing = '/developers/join/';

  // why the provider sent the reader back, from the address (the sign-in routes redirect with ?signin=)
  var why = new URLSearchParams(location.search).get('signin');
  if (why === 'soon' || why === 'declined' || why === 'failed') show('note-' + why, true);

  on('signout', function () {
    post('/api/dev/signout/')
      .then(function () {
        location.assign(landing);
      })
      .catch(function () {});
  });
  on('delete', function () {
    show('delete', false);
    show('confirm', true);
  });
  on('delete-no', function () {
    show('confirm', false);
    show('delete', true);
  });
  on('delete-yes', function () {
    show('delete-error', false);
    post('/api/dev/account/', { delete: true })
      .then(function (r) {
        if (r.ok) location.assign(landing);
        else show('delete-error', true);
      })
      .catch(function () {
        show('delete-error', true);
      });
  });

  fetch('/api/dev/me/', { credentials: 'same-origin' })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (me) {
      if (!me || typeof me !== 'object') return;
      if (me.signedIn) {
        say('name', String(me.name));
        say('provider', me.provider === 'google' ? 'Google' : 'GitHub');
        say('who-text', String(me.name));
        say('who-link', 'Account');
        // signed in, the place that was the sign-in is the personal area: the account and the tasks taken
        all('who-link').forEach(function (a) {
          a.setAttribute('href', '/developers/me/');
          a.removeAttribute('data-dev-door');
        });
        all('join-tab').forEach(function (a) {
          a.setAttribute('href', '/developers/me/');
          a.removeAttribute('data-dev-door');
          if (a.lastElementChild) a.lastElementChild.textContent = 'Account';
        });
        show('signin', false);
        ['soon', 'declined', 'failed'].forEach(function (n) {
          show('note-' + n, false);
        });
        show('account', true);
        return;
      }
      var open = Array.isArray(me.open) ? me.open : [];
      ['google', 'github'].forEach(function (p) {
        if (open.indexOf(p) < 0) show('soon-' + p, true);
      });
    })
    .catch(function () {});
})();
