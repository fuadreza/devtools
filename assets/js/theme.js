/*
 * Theme switcher. Loaded in <head> (not deferred) so the theme applies before first paint.
 * To add a theme: add a [data-theme="<id>"] block in assets/css/themes.css and register it here.
 */
(function () {
  var THEMES = [
    { id: "dark", label: "Dark" },
    // { id: "light", label: "Light" },
    // { id: "neon", label: "Neon" },
  ];
  var DEFAULT_THEME = "dark";
  var STORAGE_KEY = "devtools:theme";

  function isKnown(id) {
    return THEMES.some(function (t) { return t.id === id; });
  }

  function read() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function write(id) {
    try { localStorage.setItem(STORAGE_KEY, id); } catch (e) { /* storage unavailable */ }
  }

  function apply(id) {
    var theme = isKnown(id) ? id : DEFAULT_THEME;
    document.documentElement.setAttribute("data-theme", theme);
    return theme;
  }

  var current = apply(read());

  window.DevtoolsTheme = {
    themes: THEMES,
    get current() { return current; },
    set: function (id) {
      current = apply(id);
      write(current);
    },
  };

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-theme-select]").forEach(function (select) {
      THEMES.forEach(function (t) {
        var option = document.createElement("option");
        option.value = t.id;
        option.textContent = t.label;
        select.appendChild(option);
      });
      select.value = current;
      select.disabled = THEMES.length < 2;
      select.addEventListener("change", function () {
        window.DevtoolsTheme.set(select.value);
      });
    });
  });
})();
