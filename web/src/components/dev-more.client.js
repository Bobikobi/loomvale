/* global document, location, history, MutationObserver */
// The feed opens short (the owner, 27.12): the newest items and "Show more". Every item is in the page, so without script
// they all show. A row the address points at (a sign-in coming back) is shown, and going back finds the list as it was left.
(function () {
  var list = document.querySelector('[data-t="feed-list"]');
  var more = document.querySelector('[data-t="more"]');
  if (!list || !more) return;
  var STEP = 10;
  var rows = function () {
    // what a filter has put away does not count
    return Array.prototype.filter.call(list.children, function (li) {
      return !li.hidden;
    });
  };
  var shown = (history.state && history.state.shown) || STEP;
  var wanted = location.hash.slice(1);
  var paint = function () {
    var all = rows();
    // the row asked for stays shown, also when players' entries arrive above it and push it down
    var at = wanted ? all.map(function (li) { return li.id; }).indexOf(wanted) : -1;
    if (at >= shown) shown = at + 1;
    all.forEach(function (li, i) {
      li.classList.toggle('later', i >= shown);
    });
    var left = Math.max(0, all.length - shown);
    more.hidden = left === 0;
    more.textContent = 'Show more (' + left + ')';
  };
  more.addEventListener('click', function () {
    shown += STEP;
    history.replaceState({ shown: shown }, '');
    paint();
  });
  paint();
  // the filters and what players wrote change the list after this
  if (typeof MutationObserver === 'function') new MutationObserver(paint).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
})();
