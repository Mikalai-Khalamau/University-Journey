(function () {
  "use strict";

  var catalog = document.getElementById("services-catalog");
  if (!catalog) return;

  var form = document.getElementById("services-page-size-form");
  var pageSizeSelect = document.getElementById("services-per-page");
  var grid = catalog.querySelector(".catalog-grid");
  var pager = document.getElementById("services-pagination");

  if (!form || !pageSizeSelect || !grid || !pager) return;

  var cards = Array.prototype.slice.call(
    grid.querySelectorAll(".service-tile")
  );
  var currentPage = 1;
  var allowedPageSizes = ["3", "6", "9", "all"];
  var query = new URLSearchParams(window.location.search);
  var requestedPageSize = query.get("per_page");
  var requestedPage = Number(query.get("page"));

  if (allowedPageSizes.indexOf(requestedPageSize) !== -1) {
    pageSizeSelect.value = requestedPageSize;
  }
  if (Number.isInteger(requestedPage) && requestedPage > 0) {
    currentPage = requestedPage;
  }

  function getPageSize() {
    if (pageSizeSelect.value === "all") {
      return Math.max(cards.length, 1);
    }

    var selectedSize = Number(pageSizeSelect.value);
    return selectedSize > 0 ? selectedSize : 3;
  }

  function makePageControl(label, page, disabled, current) {
    var control = document.createElement(disabled || current ? "span" : "a");
    control.textContent = label;

    if (disabled) {
      control.className = "is-disabled";
    } else if (current) {
      control.className = "is-current";
      control.setAttribute("aria-current", "page");
    } else {
      control.href =
        "?page=" +
        page +
        "&per_page=" +
        encodeURIComponent(pageSizeSelect.value) +
        "#services-catalog";
      control.dataset.page = page;
    }

    return control;
  }

  function renderPagination(pageCount) {
    pager.textContent = "";
    pager.style.display = pageCount > 1 ? "flex" : "none";

    if (pageCount <= 1) return;

    pager.appendChild(
      makePageControl("« Назад", currentPage - 1, currentPage === 1, false)
    );

    for (var page = 1; page <= pageCount; page += 1) {
      pager.appendChild(
        makePageControl(String(page), page, false, page === currentPage)
      );
    }

    pager.appendChild(
      makePageControl(
        "Вперёд »",
        currentPage + 1,
        currentPage === pageCount,
        false
      )
    );
  }

  function render() {
    var pageSize = getPageSize();
    var pageCount = Math.ceil(cards.length / pageSize);

    if (pageCount === 0) {
      pager.textContent = "";
      pager.style.display = "none";
      return;
    }

    currentPage = Math.min(currentPage, pageCount);
    var firstCardIndex = (currentPage - 1) * pageSize;
    var lastCardIndex = firstCardIndex + pageSize;

    cards.forEach(function (card, index) {
      card.style.display =
        index >= firstCardIndex && index < lastCardIndex ? "" : "none";
    });

    renderPagination(pageCount);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    currentPage = 1;
    render();
  });

  pager.addEventListener("click", function (event) {
    var link = event.target.closest("a[data-page]");
    if (!link) return;

    event.preventDefault();
    currentPage = Number(link.dataset.page);
    render();
  });

  render();
})();
