(function () {
  "use strict";

  var PER_PAGE = 3;

  var state = {
    all: [],
    filtered: [],
    page: 1,
    sortKey: "full_name",
    sortDir: "asc",
    query: "",
    selected: new Set(),
    detailId: null
  };

  var els = {};

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizePhone(value) {
    return String(value || "").replace(/[\s()\-]/g, "");
  }

  function isValidPhone(value) {
    return /^(?:\+375|80|375)\d{9}$/.test(normalizePhone(value));
  }

  function isValidPhotoUrl(value) {
    return /^https?:\/\/.+\.(?:php|html)$/i.test(String(value || "").trim());
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
  }

  function showPreloader() {
    var preloader = document.getElementById("global-preloader");
    if (preloader) preloader.classList.add("is-active");
  }

  function hidePreloader() {
    var preloader = document.getElementById("global-preloader");
    if (preloader) preloader.classList.remove("is-active");
  }

  function withPreloader(action, minMs) {
    return new Promise(function (resolve) {
      var started = Date.now();
      showPreloader();
      Promise.resolve()
        .then(action)
        .catch(function (error) {
          console.error(error);
        })
        .then(function (result) {
          var left = Math.max(0, (minMs || 260) - (Date.now() - started));
          window.setTimeout(function () {
            hidePreloader();
            resolve(result);
          }, left);
        });
    });
  }

  function setStatus(text, type) {
    if (!els.status) return;
    els.status.textContent = text || "";
    els.status.className = "status-text" + (type ? " is-" + type : "");
  }

  function loadEmployees() {
    return withPreloader(function () {
      return fetch(els.apiUrl, { headers: { Accept: "application/json" } })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        })
        .then(function (data) {
          state.all = Array.isArray(data.employees) ? data.employees : [];
          state.selected.clear();
          render();
        })
        .catch(function (error) {
          els.tbody.innerHTML =
            '<tr><td colspan="6" class="emp-empty">Не удалось загрузить данные: ' +
            escapeHtml(error.message) +
            "</td></tr>";
          setStatus("Ошибка загрузки данных", "error");
        });
    }, 420);
  }

  function applyFilter() {
    var q = state.query.toLocaleLowerCase("ru");
    var source = state.all;

    if (q) {
      source = source.filter(function (employee) {
        return [employee.full_name, employee.description, employee.phone, employee.email]
          .join(" ")
          .toLocaleLowerCase("ru")
          .indexOf(q) !== -1;
      });
    }

    source = source.slice().sort(function (a, b) {
      var av = String(a[state.sortKey] || "").toLocaleLowerCase("ru");
      var bv = String(b[state.sortKey] || "").toLocaleLowerCase("ru");
      if (av < bv) return state.sortDir === "asc" ? -1 : 1;
      if (av > bv) return state.sortDir === "asc" ? 1 : -1;
      return 0;
    });

    state.filtered = source;
    var pages = Math.max(1, Math.ceil(source.length / PER_PAGE));
    if (state.page > pages) state.page = pages;
  }

  function updateSortIndicators() {
    els.table.querySelectorAll("th[data-sort]").forEach(function (th) {
      var indicator = th.querySelector(".sort-ind");
      if (!indicator) return;
      if (th.getAttribute("data-sort") === state.sortKey) {
        indicator.textContent = state.sortDir === "asc" ? "▲" : "▼";
      } else {
        indicator.textContent = "↕";
      }
    });
  }

  function render() {
    applyFilter();
    updateSortIndicators();

    var start = (state.page - 1) * PER_PAGE;
    var pageItems = state.filtered.slice(start, start + PER_PAGE);

    if (!state.filtered.length) {
      els.tbody.innerHTML =
        '<tr><td colspan="6" class="emp-empty">Ничего не найдено. Измените поисковый запрос.</td></tr>';
    } else {
      els.tbody.innerHTML = pageItems
        .map(function (employee) {
          var checked = state.selected.has(employee.id);
          return (
            '<tr data-id="' + employee.id + '" class="' + (checked ? "is-selected" : "") + '">' +
            '<td class="emp-check"><input type="checkbox" class="emp-row-check" data-id="' +
            employee.id + '"' + (checked ? " checked" : "") + "></td>" +
            "<td><strong>" + escapeHtml(employee.full_name) + "</strong></td>" +
            '<td><img class="emp-photo" src="' + escapeHtml(employee.photo) +
            '" alt="Фото: ' + escapeHtml(employee.full_name) +
            '" loading="lazy" onerror="this.onerror=null;this.src=\'' +
            escapeHtml(els.fallbackPhoto) + "'\"></td>" +
            '<td class="emp-desc">' + escapeHtml(employee.description) + "</td>" +
            '<td><a href="tel:' + escapeHtml(employee.phone) + '">' +
            escapeHtml(employee.phone) + "</a></td>" +
            '<td><a href="mailto:' + escapeHtml(employee.email) + '">' +
            escapeHtml(employee.email) + "</a></td>" +
            "</tr>"
          );
        })
        .join("");
    }

    renderPagination();
  }

  function renderPagination() {
    var totalPages = Math.max(1, Math.ceil(state.filtered.length / PER_PAGE));
    var parts = [];

    parts.push(
      '<button type="button" class="emp-page-btn" data-page="' +
        (state.page - 1) + '"' + (state.page <= 1 ? " disabled" : "") +
        ">« Назад</button>"
    );

    for (var i = 1; i <= totalPages; i += 1) {
      parts.push(
        '<button type="button" class="emp-page-btn' +
          (i === state.page ? " is-active" : "") +
          '" data-page="' + i + '">' + i + "</button>"
      );
    }

    parts.push(
      '<button type="button" class="emp-page-btn" data-page="' +
        (state.page + 1) + '"' + (state.page >= totalPages ? " disabled" : "") +
        ">Вперёд »</button>"
    );

    parts.push(
      '<span class="emp-page-info">Страница ' + state.page + " из " + totalPages +
      " · записей: " + state.filtered.length + "</span>"
    );

    els.pagination.innerHTML = parts.join("");
  }

  function showDetail(id) {
    if (state.detailId === id && !els.detail.hidden) {
      els.detail.hidden = true;
      els.detail.innerHTML = "";
      state.detailId = null;
      return;
    }

    var employee = state.all.find(function (item) {
      return item.id === id;
    });
    if (!employee) return;

    state.detailId = id;
    els.detail.hidden = false;
    els.detail.innerHTML =
      '<img src="' + escapeHtml(employee.photo) + '" alt="Фото: ' +
      escapeHtml(employee.full_name) +
      '" onerror="this.onerror=null;this.src=\'' + escapeHtml(els.fallbackPhoto) + "'\">" +
      "<div>" +
      "<h3>" + escapeHtml(employee.full_name) + "</h3>" +
      "<p>" + escapeHtml(employee.description) + "</p>" +
      "<dl>" +
      "<dt>Телефон</dt><dd><a href=\"tel:" + escapeHtml(employee.phone) + "\">" +
      escapeHtml(employee.phone) + "</a></dd>" +
      "<dt>Email</dt><dd><a href=\"mailto:" + escapeHtml(employee.email) + "\">" +
      escapeHtml(employee.email) + "</a></dd>" +
      "<dt>ID записи</dt><dd>" + employee.id + "</dd>" +
      "</dl></div>";
  }

  function showBonus() {
    var people = state.all.filter(function (employee) {
      return state.selected.has(employee.id);
    });

    if (!people.length) {
      els.bonus.hidden = false;
      els.bonus.innerHTML = "Сначала отметьте хотя бы одного сотрудника.";
      return;
    }

    var names = people
      .slice()
      .sort(function (a, b) {
        return a.full_name.localeCompare(b.full_name, "ru");
      })
      .map(function (employee) {
        return escapeHtml(employee.full_name.trim().split(/\s+/)[0]);
      });

    els.bonus.hidden = false;
    els.bonus.innerHTML =
      "<strong>Премированы сотрудники:</strong> " + names.join(", ");
  }

  var validators = {
    full_name: function (value) {
      return value.trim().length >= 3 ? "" : "Укажите ФИО (минимум 3 символа).";
    },
    photo_url: function (value) {
      if (!value.trim()) return "Укажите URL фотографии.";
      return isValidPhotoUrl(value)
        ? ""
        : "URL должен начинаться с http:// или https:// и заканчиваться на .php или .html.";
    },
    description: function (value) {
      return value.trim().length >= 5 ? "" : "Добавьте описание (минимум 5 символов).";
    },
    phone: function (value) {
      if (!value.trim()) return "Укажите телефон.";
      return isValidPhone(value)
        ? ""
        : "Форматы: 80291112233, 8 (029) 1112233, +375 (29) 111-22-33, +375 (29) 111 22 33.";
    },
    email: function (value) {
      if (!value.trim()) return "Укажите email.";
      return isValidEmail(value) ? "" : "Некорректный email.";
    }
  };

  function fieldByName(name) {
    return els.form.elements.namedItem(name);
  }

  function setFieldError(name, message) {
    var input = fieldByName(name);
    var errorBox = els.form.querySelector('[data-error-for="' + name + '"]');
    if (input) input.classList.toggle("is-invalid", Boolean(message));
    if (errorBox) errorBox.textContent = message || "";
  }

  function validateForm() {
    var valid = true;
    Object.keys(validators).forEach(function (name) {
      var input = fieldByName(name);
      if (!input) return;
      var message = validators[name](input.value);
      setFieldError(name, message);
      if (message) valid = false;
    });
    els.submit.disabled = !valid;
    return valid;
  }

  function resetForm() {
    els.form.reset();
    Object.keys(validators).forEach(function (name) {
      setFieldError(name, "");
    });
    els.submit.disabled = true;
  }

  function openModal() {
    resetForm();
    els.modal.hidden = false;
    document.body.style.overflow = "hidden";
    var first = fieldByName("full_name");
    if (first) first.focus();
  }

  function closeModal() {
    els.modal.hidden = true;
    document.body.style.overflow = "";
  }

  function submitForm(event) {
    event.preventDefault();
    if (!validateForm()) return;

    var payload = {};
    Object.keys(validators).forEach(function (name) {
      payload[name] = fieldByName(name).value.trim();
    });

    var tokenInput = els.form.querySelector("[name=csrfmiddlewaretoken]");
    var token = tokenInput ? tokenInput.value : "";

    els.submit.disabled = true;
    withPreloader(function () {
      return fetch(els.apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": token,
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      })
        .then(function (response) {
          return response.json().then(function (data) {
            return { ok: response.ok, data: data };
          });
        })
        .then(function (result) {
          if (!result.ok || !result.data.ok) {
            var errors = result.data.errors || {};
            Object.keys(errors).forEach(function (name) {
              if (validators[name]) setFieldError(name, errors[name]);
            });
            throw new Error("Проверьте правильность заполнения полей.");
          }

          closeModal();
          setStatus("Сотрудник добавлен: " + result.data.employee.full_name, "ok");
          return loadEmployees();
        })
        .catch(function (error) {
          setStatus(error.message, "error");
        });
    }, 380);
  }

  function init() {
    var root = document.getElementById("employees-section");
    if (!root) return;

    els = {
      root: root,
      apiUrl: root.dataset.apiUrl,
      fallbackPhoto: root.dataset.fallbackPhoto,
      tbody: document.getElementById("emp-tbody"),
      table: document.getElementById("emp-table"),
      pagination: document.getElementById("emp-pagination"),
      status: document.getElementById("emp-status"),
      search: document.getElementById("emp-search"),
      searchBtn: document.getElementById("emp-search-btn"),
      addBtn: document.getElementById("emp-add-btn"),
      bonusBtn: document.getElementById("emp-bonus-btn"),
      bonus: document.getElementById("emp-bonus-result"),
      detail: document.getElementById("emp-detail"),
      modal: document.getElementById("emp-modal"),
      form: document.getElementById("emp-form"),
      submit: document.getElementById("emp-submit"),
      cancel: document.getElementById("emp-cancel")
    };

    if (!els.tbody || !els.table) return;

    els.table.querySelectorAll("th[data-sort]").forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortKey = key;
          state.sortDir = "asc";
        }
        withPreloader(function () {
          render();
        }, 260);
      });
    });

    if (els.pagination) {
      els.pagination.addEventListener("click", function (event) {
        var button = event.target.closest("[data-page]");
        if (!button || button.disabled) return;
        state.page = Number(button.dataset.page);
        withPreloader(function () {
          render();
        }, 220);
      });
    }

    function search() {
      state.query = els.search ? els.search.value.trim() : "";
      state.page = 1;
      withPreloader(function () {
        render();
      }, 260);
    }
    if (els.searchBtn) els.searchBtn.addEventListener("click", search);
    if (els.search) {
      els.search.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          search();
        }
      });
    }
    els.tbody.addEventListener("change", function (event) {
      var checkbox = event.target.closest(".emp-row-check");
      if (!checkbox) return;
      var id = Number(checkbox.dataset.id);
      if (checkbox.checked) {
        state.selected.add(id);
      } else {
        state.selected.delete(id);
      }
      var row = checkbox.closest("tr");
      if (row) row.classList.toggle("is-selected", checkbox.checked);
    });

    if (els.bonusBtn) els.bonusBtn.addEventListener("click", showBonus);

    els.tbody.addEventListener("click", function (event) {
      if (event.target.closest("input, button, a, label")) return;
      var row = event.target.closest("tr[data-id]");
      if (!row) return;
      showDetail(Number(row.dataset.id));
    });

    if (els.addBtn) els.addBtn.addEventListener("click", openModal);
    if (els.cancel) els.cancel.addEventListener("click", closeModal);
    if (els.modal) {
      els.modal.querySelector(".modal__backdrop").addEventListener("click", closeModal);
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !els.modal.hidden) closeModal();
      });
    }

    if (els.form) {
      els.form.addEventListener("input", validateForm);
      els.form.addEventListener("change", validateForm);
      els.form.addEventListener("submit", submitForm);
      validateForm();
    }

    loadEmployees();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
