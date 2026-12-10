(function () {
  "use strict";

  var WEEKDAYS = [
    "воскресенье",
    "понедельник",
    "вторник",
    "среда",
    "четверг",
    "пятница",
    "суббота"
  ];

  function calculateAge(birth, today) {
    var age = today.getFullYear() - birth.getFullYear();
    var monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age -= 1;
    }
    return age;
  }

  function parseDate(value) {
    if (!value) return null;
    var parts = value.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    var date = new Date(parts[0], parts[1] - 1, parts[2]);
    if (
      date.getFullYear() !== parts[0] ||
      date.getMonth() !== parts[1] - 1 ||
      date.getDate() !== parts[2]
    ) {
      return null;
    }
    return date;
  }

  function init() {
    var form = document.getElementById("birthday-form");
    if (!form) return;

    var input = document.getElementById("birthday-date");
    var result = document.getElementById("birthday-result");

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var birth = parseDate(input.value);
      var today = new Date();
      today.setHours(0, 0, 0, 0);

      if (!birth) {
        result.hidden = false;
        result.className = "birthday-result is-warning";
        result.textContent = "Укажите корректную дату рождения.";
        return;
      }
      if (birth > today) {
        result.hidden = false;
        result.className = "birthday-result is-warning";
        result.textContent = "Дата рождения не может быть в будущем.";
        return;
      }

      var age = calculateAge(birth, today);
      result.hidden = false;

      if (age < 18) {
        result.className = "birthday-result is-warning";
        result.innerHTML =
          "<strong>Возраст: " + age + ".</strong> " +
          "Необходимо разрешение родителей на использование сайта.";
        window.alert("Необходимо разрешение родителей на использование сайта");
      } else {
        var weekday = WEEKDAYS[birth.getDay()];
        result.className = "birthday-result is-ok";
        result.innerHTML =
          "<strong>Возраст: " + age + ".</strong> " +
          "Вы родились в <strong>" + weekday + "</strong>.<br>" +
          "Совершеннолетний, добро пожаловать!";
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
