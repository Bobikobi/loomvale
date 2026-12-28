/* global document, window, setTimeout, clearTimeout */
// The sign-in buttons' waiting state (components/DevSignin.astro): after a press the button says where it is going and a
// second press, on either button, does nothing. Plain browser JavaScript with no imports: the area's pages paste it in as
// text (Dev.astro) and the home page's script imports it.
(function () {
  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-sign]'));
  var label = function (a) {
    return a.querySelector('[data-sign-label]');
  };
  var words = buttons.map(function (a) {
    return label(a).textContent;
  });
  var going = null;
  var rest = function () {
    clearTimeout(going);
    going = null;
    buttons.forEach(function (a, i) {
      a.removeAttribute('aria-disabled');
      label(a).textContent = words[i];
    });
  };
  buttons.forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (going !== null) {
        e.preventDefault();
        return;
      }
      // a press that opens another tab leaves this page as it is
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      a.setAttribute('aria-disabled', 'true');
      label(a).textContent = 'Opening ' + a.getAttribute('data-sign') + '...';
      // a page that never arrives (the reader stopped it, the line dropped) gives the buttons back
      going = setTimeout(rest, 12000);
    });
  });
  // the back button can bring this page back as it was left
  window.addEventListener('pageshow', rest);
})();
