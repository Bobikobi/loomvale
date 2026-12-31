/* global document, fetch, URLSearchParams, location, history, AbortSignal, setTimeout */
// The doors that open the sign-in window (components/DevWindow.astro): the home page's two, and in the area every press
// that needs an account. A press asks /api/dev/me/ who is signed
// in (nothing is asked before a press): signed in goes straight to the area, anyone else gets the window. A reader whose
// sign-in stopped comes back as /?signin=why and finds the window open with the reason. It builds no markup.
(function () {
  var win = document.querySelector('[data-dev-window]');
  // a browser without the dialog keeps the doors as the plain links they are
  if (!win || typeof win.showModal !== 'function') return;
  // a line under the page, where the page has one
  var say = function (words) {
    var note = document.querySelector('[data-t="toast"]');
    if (!note) return;
    note.textContent = words;
    note.hidden = false;
    setTimeout(function () {
      note.hidden = true;
    }, 6000);
  };
  // signed in, but pressed before the page's script had made the control a button: press it again once it has
  var again = function (door, tries) {
    if (door.getAttribute('role') === 'button') return door.click();
    if (!tries) return say('That did not work. Reload the page and try again.');
    setTimeout(function () {
      again(door, tries - 1);
    }, 250);
  };
  var doors = Array.prototype.slice.call(document.querySelectorAll('[data-dev-door]'));
  var opener = doors[0];
  var asking = false;
  var show = function (name) {
    var e = win.querySelector('[data-dev="' + name + '"]');
    if (e) e.hidden = false;
  };
  // over a page of the area, a sign-in comes back to the row that was pressed, or to where the door leads
  var comeBack = function (door, row) {
    var to = row && row.id ? location.pathname + '#' + row.id : door.getAttribute('data-dev-door') || '/developers/';
    Array.prototype.slice.call(win.querySelectorAll('[data-sign]')).forEach(function (a) {
      a.setAttribute('href', a.getAttribute('href').replace(/next=[^&]*/, 'next=' + encodeURIComponent(to)));
    });
  };
  var open = function (door) {
    opener = door;
    win.showModal();
  };

  doors.forEach(function (door) {
    door.addEventListener('click', function (e) {
      // a press that opens another tab is the browser's
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // signed in, the page's own script has made it a button (or the link to the account) and answers the press
      if (door.getAttribute('role') === 'button' || door.getAttribute('data-dev-door') === null) return;
      e.preventDefault();
      // a task someone holds opens nothing
      if (door.getAttribute('aria-disabled') === 'true') {
        say('Someone has this one.');
        return;
      }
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
          var row = door.closest ? door.closest('[data-item]') : null;
          if (me && me.signedIn) {
            // on an item the reader stays where they are
            if (row) again(door, 20);
            else location.assign(door.getAttribute('data-dev-door') || '/developers/');
            return;
          }
          if (win.getAttribute('data-from') === 'area') comeBack(door, row);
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
