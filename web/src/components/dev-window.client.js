/* global document, fetch, URLSearchParams, location, history, AbortSignal */
// The home page's two doors to the developers' area (components/DevWindow.astro). A press asks /api/dev/me/ who is signed
// in (nothing is asked before a press): signed in goes straight to the area, anyone else gets the window. A reader whose
// sign-in stopped comes back as /?signin=why and finds the window open with the reason. It builds no markup.
(function () {
  var win = document.querySelector('[data-dev-window]');
  // a browser without the dialog keeps the doors as the plain links they are
  if (!win || typeof win.showModal !== 'function') return;
  var doors = Array.prototype.slice.call(document.querySelectorAll('[data-dev-door]'));
  var opener = doors[0];
  var asking = false;
  var show = function (name) {
    var e = win.querySelector('[data-dev="' + name + '"]');
    if (e) e.hidden = false;
  };
  var open = function (door) {
    opener = door;
    win.showModal();
  };

  doors.forEach(function (door) {
    door.addEventListener('click', function (e) {
      // a press that opens another tab is the browser's
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (asking) return;
      asking = true;
      door.setAttribute('aria-busy', 'true');
      // a slow or failed answer opens the window: its buttons work for anyone
      var limit = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(4000) : undefined;
      fetch('/api/dev/me/', { credentials: 'same-origin', signal: limit })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .catch(function () {
          return null;
        })
        .then(function (me) {
          asking = false;
          door.removeAttribute('aria-busy');
          if (me && me.signedIn) {
            location.assign('/developers/');
            return;
          }
          if (me && Array.isArray(me.open)) {
            ['google', 'github'].forEach(function (p) {
              if (me.open.indexOf(p) < 0) show('soon-' + p);
            });
          }
          open(door);
        });
    });
  });

  var close = win.querySelector('[data-dev-close]');
  if (close) {
    close.addEventListener('click', function () {
      win.close();
    });
  }
  // a press outside the window: the dialog itself is the target, and the point is not inside its box. It must have begun
  // out there too, so a text selection dragged out of the window does not close it
  var outside = function (e) {
    if (e.target !== win) return false;
    var box = win.getBoundingClientRect();
    return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
  };
  var begun = false;
  win.addEventListener('pointerdown', function (e) {
    begun = outside(e);
  });
  win.addEventListener('click', function (e) {
    if (begun && outside(e)) win.close();
    begun = false;
  });
  win.addEventListener('close', function () {
    if (opener) opener.focus();
  });

  var query = new URLSearchParams(location.search);
  var why = query.get('signin');
  if (why === 'soon' || why === 'declined' || why === 'failed') {
    show('note-' + why);
    // a reload is a fresh home page, not the same stop again
    query.delete('signin');
    var rest = query.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    open(opener);
  }
})();
