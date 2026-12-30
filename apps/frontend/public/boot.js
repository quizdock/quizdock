// The first moments, before the application is there: its splash in light or dark as the
// application will be (lib/color-mode.ts holds the rule, a test keeps the two alike), and a
// way on when it cannot be loaded. Not a module: it runs before the page is drawn.
(function () {
  var root = document.documentElement;
  var look = (window.__APP_CONFIG__ || {}).look || {};
  var mode = look.colorMode;
  if (mode !== 'light' && mode !== 'dark') {
    try {
      mode = localStorage.getItem('qd-color-mode');
    } catch (e) {
      mode = null;
    }
  }
  var system = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  var live = /^\/(session\/[^/]+\/projection|join(\/|$))/.test(location.pathname);
  var dark = mode === 'dark' || (mode !== 'light' && system);
  root.classList.toggle('dark', Boolean(dark && !live));

  function failed(event) {
    // A script that does not come, or the application stopped before its first page.
    if (event.type === 'error' && !(event.target && event.target.tagName === 'SCRIPT')) return;
    var splash = document.getElementById('splash');
    if (splash) splash.classList.add('failed');
  }
  addEventListener('error', failed, true);
  addEventListener('unhandledrejection', failed);
})();
