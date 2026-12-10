(function () {
  "use strict";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function initUmbrella() {
    var section = document.getElementById("umbrella-story");
    if (!section) return;

    var stage = section.querySelector(".umbrella-stage");
    if (!stage) return;

    var ticking = false;
    var lastProgress = -1;

    function update() {
      ticking = false;
      var rect = section.getBoundingClientRect();
      var viewport = window.innerHeight || 1;
      var scrollable = Math.max(1, section.offsetHeight - viewport);
      var passed = -rect.top;
      var progress = clamp(passed / scrollable, 0, 1);

      if (Math.abs(progress - lastProgress) < 0.001) return;
      lastProgress = progress;

      stage.style.setProperty("--open", (0.2 + progress * 0.8).toFixed(3));
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();

  }

  function initReveals() {
    var items = document.querySelectorAll(".reveal");
    if (!items.length) return;

    if (!("IntersectionObserver" in window)) {
      items.forEach(function (item) {
        item.classList.add("is-visible");
      });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          entry.target.classList.toggle("is-visible", entry.isIntersecting);
        });
      },
      { threshold: 0.18, rootMargin: "0px 0px -40px 0px" }
    );

    items.forEach(function (item) {
      observer.observe(item);
    });
  }

  function init() {
    initUmbrella();
    initReveals();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
