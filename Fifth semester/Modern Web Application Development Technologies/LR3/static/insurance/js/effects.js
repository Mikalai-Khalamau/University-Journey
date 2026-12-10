(function () {
  "use strict";

  var MAX_ROTATE_X = 9;
  var MAX_ROTATE_Y = 12;

  function initCard(card) {
    var frame = null;

    function onMove(event) {
      if (frame) cancelAnimationFrame(frame);

      frame = requestAnimationFrame(function () {
        var rect = card.getBoundingClientRect();
        var x = (event.clientX - rect.left) / rect.width;
        var y = (event.clientY - rect.top) / rect.height;

        var rotateX = (0.5 - y) * (MAX_ROTATE_X * 2);
        var rotateY = (x - 0.5) * (MAX_ROTATE_Y * 2);

        card.classList.add("is-tilting");
        card.style.setProperty("--gx", (x * 100).toFixed(2) + "%");
        card.style.setProperty("--gy", (y * 100).toFixed(2) + "%");
        card.style.transform =
          "perspective(900px) rotateX(" +
          rotateX.toFixed(2) +
          "deg) rotateY(" +
          rotateY.toFixed(2) +
          "deg) translateZ(12px)";
      });
    }

    function onLeave() {
      if (frame) cancelAnimationFrame(frame);
      card.classList.remove("is-tilting");
      card.style.transform =
        "perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0)";
      card.style.transition = "transform 0.45s ease, box-shadow 0.35s ease";
      window.setTimeout(function () {
        card.style.transition = "";
      }, 460);
    }

    card.addEventListener("mousemove", onMove);
    card.addEventListener("mouseleave", onLeave);
    card.addEventListener("blur", onLeave);
  }

  function init() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    document.querySelectorAll("[data-tilt]").forEach(initCard);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
