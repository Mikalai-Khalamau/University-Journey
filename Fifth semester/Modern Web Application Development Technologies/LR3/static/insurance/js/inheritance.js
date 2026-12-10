(function () {
  "use strict";

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseStudentForm(form) {
    var data = {
      lastName: form.elements.lastName.value.trim(),
      firstName: form.elements.firstName.value.trim(),
      patronymic: form.elements.patronymic.value.trim(),
      gender: form.elements.gender.value,
      age: Number(form.elements.age.value),
      course: Number(form.elements.course.value)
    };

    var namePattern = /^[A-Za-zА-Яа-яЁёІіЎў]{1,12}$/;
    if (
      !namePattern.test(data.lastName) ||
      !namePattern.test(data.firstName) ||
      !namePattern.test(data.patronymic)
    ) {
      throw new Error("Фамилия, имя и отчество должны содержать от 1 до 12 букв.");
    }
    if (data.gender !== "М" && data.gender !== "Ж") {
      throw new Error("Выберите пол.");
    }
    if (!Number.isInteger(data.age) || data.age < 16 || data.age > 35) {
      throw new Error("Возраст должен быть от 16 до 35 лет.");
    }
    if (!Number.isInteger(data.course) || data.course < 1 || data.course > 5) {
      throw new Error("Курс должен быть от 1 до 5.");
    }
    return data;
  }

  function computeBestCourse(list) {
    var byCourse = {};
    list.forEach(function (student) {
      if (!byCourse[student.course]) {
        byCourse[student.course] = { total: 0, men: 0 };
      }
      byCourse[student.course].total += 1;
      if (student.gender === "М") byCourse[student.course].men += 1;
    });

    var courses = Object.keys(byCourse).map(Number);
    if (!courses.length) return null;

    var best = -1;
    courses.forEach(function (course) {
      var group = byCourse[course];
      var percent = (group.men / group.total) * 100;
      if (percent > best) best = percent;
    });

    var winners = courses.filter(function (course) {
      var group = byCourse[course];
      return Math.abs((group.men / group.total) * 100 - best) < 1e-9;
    });

    return {
      percent: best,
      courses: winners.sort(function (a, b) {
        return a - b;
      }),
      details: byCourse
    };
  }

  function renderRows(list) {
    if (!list.length) {
      return '<tr><td colspan="5" class="emp-empty">Список студентов пуст.</td></tr>';
    }
    return list
      .map(function (student, index) {
        return (
          "<tr>" +
          "<td>" + escapeHtml(student.getFullName()) + "</td>" +
          "<td>" + (student.gender === "М" ? "Мужской" : "Женский") + "</td>" +
          "<td>" + student.age + "</td>" +
          "<td>" + student.course + "</td>" +
          '<td><button type="button" class="btn js-age-edit" data-index="' + index +
          '">Изменить возраст</button></td>' +
          "</tr>"
        );
      })
      .join("");
  }

  function PersonProto(lastName, firstName, patronymic, gender, age) {
    this.lastName = lastName;
    this.firstName = firstName;
    this.patronymic = patronymic;
    this.gender = gender;
    this.setAge(age);
  }

  PersonProto.prototype.getFullName = function () {
    return [this.lastName, this.firstName, this.patronymic]
      .filter(Boolean)
      .join(" ");
  };

  PersonProto.prototype.setAge = function (age) {
    var value = Number(age);
    if (!Number.isInteger(value) || value < 16 || value > 35) {
      throw new Error("Возраст должен быть от 16 до 35 лет.");
    }
    this.age = value;
    return this;
  };

  function StudentProto(lastName, firstName, patronymic, gender, age, course) {
    PersonProto.call(this, lastName, firstName, patronymic, gender, age);
    var courseValue = Number(course);
    if (!Number.isInteger(courseValue) || courseValue < 1 || courseValue > 5) {
      throw new Error("Курс должен быть от 1 до 5.");
    }
    this.course = courseValue;
  }

  StudentProto.prototype = Object.create(PersonProto.prototype);
  StudentProto.prototype.constructor = StudentProto;


  StudentProto.prototype.addFromForm = function (form, list) {
    var data = parseStudentForm(form);
    var student = new StudentProto(
      data.lastName,
      data.firstName,
      data.patronymic,
      data.gender,
      data.age,
      data.course
    );
    list.push(student);
    return student;
  };

  StudentProto.prototype.renderTable = function (tbody, list) {
    tbody.innerHTML = renderRows(list);
  };

  StudentProto.prototype.showBestCourse = function (list, target) {
    var result = computeBestCourse(list);
    if (!result) {
      target.hidden = false;
      target.textContent = "Нет данных для расчёта.";
      return null;
    }

    var coursesText = result.courses
      .map(function (course) {
        var group = result.details[course];
        return "курс " + course + " (" + group.men + " из " + group.total + ")";
      })
      .join(", ");

    target.hidden = false;
    target.innerHTML =
      "Курс с наибольшим процентом мужчин — <strong>" +
      result.courses.join(", ") +
      "</strong>: " +
      result.percent.toFixed(1) +
      "%.<br><span class=\"hint\">Победитель: " +
      coursesText +
      ".</span>";
    return result;
  };

  class PersonES6 {
    constructor(lastName, firstName, patronymic, gender, age) {
      this.lastName = lastName;
      this.firstName = firstName;
      this.patronymic = patronymic;
      this.gender = gender;
      this.setAge(age);
    }

    getFullName() {
      return [this.lastName, this.firstName, this.patronymic]
        .filter(Boolean)
        .join(" ");
    }

    setAge(age) {
      var value = Number(age);
      if (!Number.isInteger(value) || value < 16 || value > 35) {
        throw new Error("Возраст должен быть от 16 до 35 лет.");
      }
      this.age = value;
      return this;
    }

  }

  class StudentES6 extends PersonES6 {
    constructor(lastName, firstName, patronymic, gender, age, course) {
      super(lastName, firstName, patronymic, gender, age);
      var courseValue = Number(course);
      if (!Number.isInteger(courseValue) || courseValue < 1 || courseValue > 5) {
        throw new Error("Курс должен быть от 1 до 5.");
      }
      this.course = courseValue;
    }

    addFromForm(form, list) {
      var data = parseStudentForm(form);
      var student = new StudentES6(
        data.lastName,
        data.firstName,
        data.patronymic,
        data.gender,
        data.age,
        data.course
      );
      list.push(student);
      return student;
    }

    renderTable(tbody, list) {
      tbody.innerHTML = renderRows(list);
    }

    showBestCourse(list, target) {
      var result = computeBestCourse(list);
      if (!result) {
        target.hidden = false;
        target.textContent = "Нет данных для расчёта.";
        return null;
      }

      var coursesText = result.courses
        .map(function (course) {
          var group = result.details[course];
          return "курс " + course + " (" + group.men + " из " + group.total + ")";
        })
        .join(", ");

      target.hidden = false;
      target.innerHTML =
        "Курс с наибольшим процентом мужчин — <strong>" +
        result.courses.join(", ") +
        "</strong>: " +
        result.percent.toFixed(1) +
        "%.<br><span class=\"hint\">Победитель: " +
        coursesText +
        ".</span>";
      return result;
    }
  }

  var SAMPLE = [
    ["Иванов", "Иван", "Иванович", "М", 20, 2],
    ["Петрова", "Анна", "Сергеевна", "Ж", 19, 1],
    ["Сидоров", "Пётр", "Николаевич", "М", 21, 3],
    ["Кузнецова", "Мария", "Игоревна", "Ж", 22, 2],
    ["Смирнов", "Алексей", "Олегович", "М", 23, 4],
    ["Волкова", "Екатерина", "Павловна", "Ж", 20, 3],
    ["Морозов", "Дмитрий", "Сергеевич", "М", 24, 5],
    ["Новикова", "Ольга", "Андреевна", "Ж", 18, 1],
    ["Лебедев", "Артём", "Викторович", "М", 19, 1],
    ["Соколов", "Никита", "Дмитриевич", "М", 25, 5],
    ["Фёдорова", "Дарья", "Максимовна", "Ж", 22, 5],
    ["Козлов", "Егор", "Андреевич", "М", 20, 2]
  ];

  var state = {
    variant: "proto",
    students: []
  };

  var els = {};

  function createStudent(variant, data) {
    if (variant === "es6") {
      return new StudentES6(
        data.lastName,
        data.firstName,
        data.patronymic,
        data.gender,
        data.age,
        data.course
      );
    }
    return new StudentProto(
      data.lastName,
      data.firstName,
      data.patronymic,
      data.gender,
      data.age,
      data.course
    );
  }

  function plainFrom(student) {
    return {
      lastName: student.lastName,
      firstName: student.firstName,
      patronymic: student.patronymic,
      gender: student.gender,
      age: student.age,
      course: student.course
    };
  }

  function worker() {
    return state.students[0];
  }

  function rebuildFromPlain(plain, variant) {
    state.variant = variant;
    state.students = plain.map(function (data) {
      return createStudent(variant, data);
    });
  }

  function render() {
    var prototypeWorker = worker();
    if (!prototypeWorker) return;
    prototypeWorker.renderTable(els.tbody, state.students);
    els.result.hidden = true;
    els.result.innerHTML = "";
  }

  function handleAdd(event) {
    event.preventDefault();
    els.error.textContent = "";

    var currentWorker = worker();
    if (!currentWorker) {
      currentWorker = createStudent(state.variant, {
        lastName: "Шаблон",
        firstName: "Шаблон",
        patronymic: "Шаблонович",
        gender: "М",
        age: 18,
        course: 1
      });
    }

    try {
      currentWorker.addFromForm(els.form, state.students);
      els.form.reset();
      render();
    } catch (error) {
      els.error.textContent = error.message;
    }
  }

  function handleCalculate() {
    var currentWorker = worker();
    if (!currentWorker) return;
    currentWorker.showBestCourse(state.students, els.result);
  }

  function handleTableClick(event) {
    var button = event.target.closest(".js-age-edit");
    if (!button) return;

    var index = Number(button.dataset.index);
    var student = state.students[index];
    if (!student) return;

    var raw = window.prompt("Новый возраст (16–35):", String(student.age));
    if (raw === null) return;

    try {
      student.setAge(raw);
      render();
    } catch (error) {
      window.alert(error.message);
    }
  }

  function handleVariantChange() {
    var nextVariant = els.variantEs6.checked ? "es6" : "proto";
    if (nextVariant === state.variant) return;

    var plain = state.students.map(plainFrom);
    rebuildFromPlain(plain, nextVariant);
    render();
  }

  function init() {
    els.tbody = document.getElementById("students-tbody");
    els.form = document.getElementById("student-form");
    els.error = document.getElementById("student-form-error");
    els.result = document.getElementById("inheritance-result");
    els.calculate = document.getElementById("students-calculate");
    els.variantProto = document.getElementById("variant-proto");
    els.variantEs6 = document.getElementById("variant-es6");
    if (!els.tbody || !els.form) return;

    var plain = SAMPLE.map(function (row) {
      return {
        lastName: row[0],
        firstName: row[1],
        patronymic: row[2],
        gender: row[3],
        age: row[4],
        course: row[5]
      };
    });

    rebuildFromPlain(plain, "proto");
    render();

    els.form.addEventListener("submit", handleAdd);
    if (els.calculate) els.calculate.addEventListener("click", handleCalculate);
    els.tbody.addEventListener("click", handleTableClick);
    if (els.variantProto) els.variantProto.addEventListener("change", handleVariantChange);
    if (els.variantEs6) els.variantEs6.addEventListener("change", handleVariantChange);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
