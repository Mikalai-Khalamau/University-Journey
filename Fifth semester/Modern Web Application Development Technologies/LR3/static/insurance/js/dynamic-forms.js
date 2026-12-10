(function () {
  "use strict";

  var STORAGE_KEY = "lr3_password_fields_v1";
  var MASTER_KEY = "lr3_password_master_v1";

  var els = {};
  var fields = [];

  function uid() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function escapeAttr(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function defaultConfig() {
    return {
      id: uid(),
      name: "password_" + (fields.length + 1),
      placeholder: "Введите пароль",
      maxlength: 20,
      minlength: 6,
      required: true,
      pattern: ""
    };
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fields));
      localStorage.setItem(MASTER_KEY, els.master.checked ? "1" : "0");
    } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        fields = parsed.map(function (item) {
          return {
            id: item.id || uid(),
            name: item.name || "",
            placeholder: item.placeholder || "",
            maxlength: item.maxlength === "" ? "" : Number(item.maxlength) || "",
            minlength: item.minlength === "" ? "" : Number(item.minlength) || "",
            required: Boolean(item.required),
            pattern: item.pattern || ""
          };
        });
      }
      return localStorage.getItem(MASTER_KEY) === "1" || fields.length > 0;
    } catch (e) {
      fields = [];
      return false;
    }
  }

  function applyConfig(config, preview) {
    if (!preview) return;

    if (config.name.trim()) preview.setAttribute("name", config.name.trim());
    else preview.removeAttribute("name");

    if (config.placeholder) preview.setAttribute("placeholder", config.placeholder);
    else preview.removeAttribute("placeholder");

    if (config.maxlength !== "" && Number(config.maxlength) > 0) {
      preview.setAttribute("maxlength", String(config.maxlength));
    } else {
      preview.removeAttribute("maxlength");
    }

    if (config.minlength !== "" && Number(config.minlength) > 0) {
      preview.setAttribute("minlength", String(config.minlength));
    } else {
      preview.removeAttribute("minlength");
    }

    if (config.required) preview.setAttribute("required", "required");
    else preview.removeAttribute("required");

    var pattern = config.pattern.trim();
    if (pattern && isValidPattern(pattern)) {
      preview.setAttribute("pattern", pattern);
    } else {
      preview.removeAttribute("pattern");
    }
  }

  function isValidPattern(pattern) {
    try {
      new RegExp(pattern);
      return true;
    } catch (error) {
      return false;
    }
  }

  function updateValidity(config, item) {
    var preview = item.querySelector(".pw-input");
    var message = item.querySelector(".pw-validation");
    if (!preview || !message) return;

    var pattern = config.pattern.trim();
    if (pattern && !isValidPattern(pattern)) {
      message.textContent = "Шаблон pattern задан некорректно.";
      message.className = "pw-validation is-invalid";
      preview.classList.add("is-invalid");
      preview.classList.remove("is-valid");
      return;
    }

    if (
      config.minlength !== "" &&
      config.maxlength !== "" &&
      Number(config.minlength) > Number(config.maxlength)
    ) {
      message.textContent = "minlength не может быть больше maxlength.";
      message.className = "pw-validation is-invalid";
      preview.classList.add("is-invalid");
      preview.classList.remove("is-valid");
      return;
    }

    if (!preview.value && !config.required) {
      message.textContent = "Поле необязательное. Введите пароль для проверки.";
      message.className = "pw-validation";
      preview.classList.remove("is-invalid", "is-valid");
      return;
    }

    var validity = preview.validity;
    if (validity.valid) {
      message.textContent = "Пароль соответствует заданным ограничениям.";
      message.className = "pw-validation is-valid";
      preview.classList.remove("is-invalid");
      preview.classList.add("is-valid");
    } else {
      if (validity.valueMissing) {
        message.textContent = "Введите пароль: поле обязательное.";
      } else if (validity.tooShort) {
        message.textContent =
          "Пароль слишком короткий. Минимум: " + config.minlength + " символов.";
      } else if (validity.tooLong) {
        message.textContent =
          "Пароль слишком длинный. Максимум: " + config.maxlength + " символов.";
      } else if (validity.patternMismatch) {
        message.textContent = "Пароль не соответствует шаблону pattern.";
      } else {
        message.textContent = preview.validationMessage || "Пароль не прошёл проверку.";
      }
      message.className = "pw-validation is-invalid";
      preview.classList.add("is-invalid");
      preview.classList.remove("is-valid");
    }
  }

  function itemTemplate(config) {
    return (
      '<article class="pw-item" data-id="' + escapeAttr(config.id) + '">' +
      '  <div class="pw-preview">' +
      '    <label>Проверка пароля<input type="password" class="pw-input" autocomplete="new-password"></label>' +
      '    <p class="pw-validation" aria-live="polite"></p>' +
      "  </div>" +
      '  <div class="pw-settings">' +
      '    <label>name<input type="text" data-attr="name" value="' + escapeAttr(config.name) + '"></label>' +
      '    <label>placeholder<input type="text" data-attr="placeholder" value="' + escapeAttr(config.placeholder) + '"></label>' +
      '    <label>maxlength<input type="number" min="1" max="200" data-attr="maxlength" value="' + escapeAttr(config.maxlength) + '"></label>' +
      '    <label>minlength<input type="number" min="0" max="200" data-attr="minlength" value="' + escapeAttr(config.minlength) + '"></label>' +
      '    <label>pattern<input type="text" data-attr="pattern" value="' + escapeAttr(config.pattern) + '"></label>' +
      '    <label class="pw-check"><input type="checkbox" data-attr="required"' + (config.required ? " checked" : "") + "> required</label>" +
      "  </div>" +
      '  <div class="pw-item__footer">' +
      '    <button type="button" class="btn btn-danger pw-remove">Удалить</button>' +
      "  </div>" +
      "</article>"
    );
  }

  function render() {
    els.list.innerHTML = fields.map(itemTemplate).join("");

    fields.forEach(function (config) {
      var item = els.list.querySelector('[data-id="' + config.id + '"]');
      if (!item) return;
      applyConfig(config, item.querySelector(".pw-input"));
      updateValidity(config, item);
    });

    els.list.hidden = !els.master.checked;
  }

  function addField() {
    var config = defaultConfig();
    fields.push(config);
    els.master.checked = true;
    render();
    save();

  }

  function onListInput(event) {
    var preview = event.target.closest(".pw-input");
    if (preview) {
      var previewItem = preview.closest(".pw-item");
      if (!previewItem) return;
      var previewConfig = fields.find(function (entry) {
        return entry.id === previewItem.dataset.id;
      });
      if (previewConfig) updateValidity(previewConfig, previewItem);
      return;
    }

    var control = event.target.closest("[data-attr]");
    if (!control) return;
    var item = control.closest(".pw-item");
    if (!item) return;

    var config = fields.find(function (entry) {
      return entry.id === item.dataset.id;
    });
    if (!config) return;

    var attr = control.getAttribute("data-attr");
    if (attr === "required") {
      config.required = control.checked;
    } else if (attr === "maxlength" || attr === "minlength") {
      config[attr] = control.value === "" ? "" : Number(control.value);
    } else {
      config[attr] = control.value;
    }

    applyConfig(config, item.querySelector(".pw-input"));
    updateValidity(config, item);
    save();
  }

  function onListClick(event) {
    var remove = event.target.closest(".pw-remove");
    if (!remove) return;
    var item = remove.closest(".pw-item");
    if (!item) return;

    fields = fields.filter(function (entry) {
      return entry.id !== item.dataset.id;
    });
    render();
    save();
  }

  function init() {
    els.master = document.getElementById("pw-generator-toggle");
    els.list = document.getElementById("pw-list");
    els.addBtn = document.getElementById("pw-add-btn");
    if (!els.master || !els.list) return;

    var masterOn = load();
    els.master.checked = masterOn;
    render();
    if (masterOn && !fields.length) {
      fields.push(defaultConfig());
      render();
      save();
    }

    els.master.addEventListener("change", function () {
      if (els.master.checked && !fields.length) {
        fields.push(defaultConfig());
      }
      render();
      save();
    });

    if (els.addBtn) els.addBtn.addEventListener("click", addField);
    els.list.addEventListener("input", onListInput);
    els.list.addEventListener("change", onListInput);
    els.list.addEventListener("click", onListClick);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
