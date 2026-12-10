(function () {
  "use strict";

  var OFFICES = [
    { city: "Минск", address: "пр. Независимости, 4", lat: 53.9006, lon: 27.559 },
    { city: "Гродно", address: "ул. Советская, 15", lat: 53.6667, lon: 23.8333 },
    { city: "Брест", address: "ул. Гоголя, 18", lat: 52.0976, lon: 23.7341 },
    { city: "Гомель", address: "пр. Ленина, 25", lat: 52.4345, lon: 30.9754 },
    { city: "Витебск", address: "ул. Замковая, 8", lat: 55.1904, lon: 30.2049 },
    { city: "Могилёв", address: "ул. Первомайская, 31", lat: 53.9007, lon: 30.3319 }
  ];

  var els = {};
  var batteryManager = null;
  var batteryRequest = null;
  var batteryListenersAttached = false;
  var speechText =
    "Здравствуйте! Страховая фирма Гарант поможет выбрать полис для автомобиля, здоровья, дома и путешествий.";

  function toRad(value) {
    return (value * Math.PI) / 180;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function showError(message) {
    els.output.className = "api-output is-error";
    els.output.textContent = message;
  }

  function renderOffices(lat, lon) {
    var nearest = OFFICES.reduce(function (closest, office) {
      var distance = haversine(lat, lon, office.lat, office.lon);
      return !closest || distance < closest.distance
        ? { city: office.city, address: office.address, distance: distance }
        : closest;
    }, null);
    els.output.className = "api-output";
    els.output.textContent =
      "Широта: " + lat.toFixed(6) +
      ", долгота: " + lon.toFixed(6) +
      ". Ближайший офис: " + nearest.city +
      ", " + nearest.address +
      " (" + nearest.distance.toFixed(1) + " км).";
  }

  function locate() {
    if (!navigator.geolocation) {
      showError("Ваш браузер не поддерживает Geolocation API.");
      return;
    }

    els.output.className = "api-output";
    els.output.textContent = "Определяем ваше местоположение… Разрешите доступ в браузере.";

    navigator.geolocation.getCurrentPosition(
      function (position) {
        renderOffices(position.coords.latitude, position.coords.longitude);
      },
      function (error) {
        var messages = {
          1: "Доступ к геолокации запрещён. Разрешите его в настройках браузера.",
          2: "Не удалось определить местоположение (нет сигнала GPS/сети).",
          3: "Истекло время ожидания геолокации."
        };
        showError(messages[error.code] || "Ошибка Geolocation API: " + error.message);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  function speak() {
    if (
      !("speechSynthesis" in window) ||
      typeof window.SpeechSynthesisUtterance !== "function"
    ) {
      els.speechOutput.className = "api-output is-error";
      els.speechOutput.textContent = "Ваш браузер не поддерживает синтез речи.";
      return;
    }

    window.speechSynthesis.cancel();
    var utterance = new window.SpeechSynthesisUtterance(speechText);
    utterance.lang = "ru-RU";
    utterance.onstart = function () {
      els.speechOutput.className = "api-output";
      els.speechOutput.textContent = "Приветствие озвучивается.";
    };
    utterance.onend = function () {
      els.speechOutput.textContent = "Озвучивание завершено.";
    };
    utterance.onerror = function (event) {
      els.speechOutput.className = "api-output is-error";
      els.speechOutput.textContent =
        "Не удалось озвучить приветствие: " + event.error;
    };

    els.speechOutput.className = "api-output";
    els.speechOutput.textContent = "Запускаем синтез речи…";
    try {
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      els.speechOutput.className = "api-output is-error";
      els.speechOutput.textContent =
        "Не удалось запустить синтез речи: " + error.message;
    }
  }

  function renderBattery() {
    if (!batteryManager || !els.batteryOutput) return;

    var level = Math.round(batteryManager.level * 100);
    var charging = batteryManager.charging ? "идёт зарядка" : "не заряжается";
    els.batteryOutput.className = "api-output";
    els.batteryOutput.textContent =
      "Заряд: " + level + "%. Устройство " + charging + ".";
  }

  function showBattery() {
    if (typeof navigator.getBattery !== "function") {
      els.batteryOutput.className = "api-output is-error";
      els.batteryOutput.textContent =
        "Ваш браузер не поддерживает Battery Status API.";
      return;
    }

    if (batteryManager) {
      renderBattery();
      return;
    }

    if (batteryRequest) return;

    els.batteryOutput.className = "api-output";
    els.batteryOutput.textContent = "Получаем состояние батареи…";

    try {
      batteryRequest = navigator.getBattery();
      batteryRequest
        .then(function (battery) {
          batteryManager = battery;
          renderBattery();

          if (!batteryListenersAttached) {
            batteryManager.addEventListener("levelchange", renderBattery);
            batteryManager.addEventListener("chargingchange", renderBattery);
            batteryListenersAttached = true;
          }
        })
        .catch(function (error) {
          batteryRequest = null;
          els.batteryOutput.className = "api-output is-error";
          els.batteryOutput.textContent =
            "Не удалось получить состояние батареи: " + error.message;
        });
    } catch (error) {
      batteryRequest = null;
      els.batteryOutput.className = "api-output is-error";
      els.batteryOutput.textContent =
        "Не удалось получить состояние батареи: " + error.message;
    }
  }

  function init() {
    els.output = document.getElementById("geo-output");
    els.speechOutput = document.getElementById("speech-output");
    els.batteryOutput = document.getElementById("battery-output");
    if (!els.output || !els.speechOutput || !els.batteryOutput) return;

    var locateBtn = document.getElementById("geo-find");
    var speakBtn = document.getElementById("speech-speak");
    var batteryBtn = document.getElementById("battery-read");
    if (locateBtn) locateBtn.addEventListener("click", locate);
    if (speakBtn) speakBtn.addEventListener("click", speak);
    if (batteryBtn) batteryBtn.addEventListener("click", showBattery);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
