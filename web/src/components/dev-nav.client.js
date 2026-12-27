/* global document, location */
// The next place is fetched when a finger or the pointer reaches its link, so the press shows it at once. Pages of this
// site only, each once; nothing is stored.
(function () {
  var done = {};
  var ahead = function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="/developers/"], a[href^="/docs/"], a[href^="/hub/"]') : null;
    if (!a || a.getAttribute('data-dev-door') !== null) return;
    var to = a.getAttribute('href').split('#')[0];
    if (done[to] || to === location.pathname) return;
    done[to] = true;
    var link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = to;
    document.head.appendChild(link);
  };
  ['pointerover', 'touchstart', 'focusin'].forEach(function (name) {
    document.addEventListener(name, ahead, { passive: true });
  });
})();
