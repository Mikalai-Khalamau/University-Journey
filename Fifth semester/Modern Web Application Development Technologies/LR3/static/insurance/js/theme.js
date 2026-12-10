(function () {
  "use strict";

  var STORAGE_KEY = "insurance-theme";
  var root = document.documentElement;
  var checkbox = null;

  function currentTheme() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme, persist) {
    root.setAttribute("data-theme", theme);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch (e) {
      }
    }
    if (checkbox) {
      checkbox.checked = theme === "dark";
      checkbox.setAttribute("aria-checked", String(theme === "dark"));
    }
    document.dispatchEvent(
      new CustomEvent("themechange", { detail: { theme: theme } })
    );
  }

  function init() {
    checkbox = document.getElementById("theme-toggle");
    if (!checkbox) return;

    var saved = "light";
    try {
      saved = localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch (e) {}
    applyTheme(saved, false);

    checkbox.addEventListener("change", function () {
      applyTheme(checkbox.checked ? "dark" : "light", true);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
