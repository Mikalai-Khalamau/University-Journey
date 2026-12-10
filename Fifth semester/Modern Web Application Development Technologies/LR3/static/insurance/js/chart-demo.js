(function () {
  "use strict";

  var state = {
    chart: null,
    points: [],
    maxPoint: null,
    animationTimer: null,
    terms: 10
  };

  var els = {};

  function arcsinSeries(x, terms) {
    var sum = x;
    var term = x;
    for (var n = 1; n < terms; n += 1) {
      term *=
        (x * x * (2 * n - 1) * (2 * n - 1)) / (2 * n * (2 * n + 1));
      sum += term;
    }
    return sum;
  }

  function cssVar(name, fallback) {
    var value = getComputedStyle(document.documentElement)
      .getPropertyValue(name)
      .trim();
    return value || fallback;
  }

  function showError(message) {
    els.error.hidden = false;
    els.error.textContent = message;
  }

  function clearError() {
    els.error.hidden = true;
    els.error.textContent = "";
  }

  function buildPoints() {
    var min = -0.9;
    var max = 0.9;
    var step = 0.1;
    var terms = Number(els.terms.value);

    if (!Number.isInteger(terms) || terms < 1 || terms > 60) {
      throw new Error("Число членов ряда должно быть от 1 до 60.");
    }
    var count = Math.floor((max - min) / step + 1e-9) + 1;

    var points = [];
    for (var i = 0; i < count; i += 1) {
      var x = min + i * step;
      x = Math.round(x * 1e10) / 1e10;
      var series = arcsinSeries(x, terms);
      var math = Math.asin(x);
      points.push({
        x: x,
        series: series,
        math: math,
        error: Math.abs(series - math)
      });
    }

    state.terms = terms;
    state.points = points;
    state.maxPoint = points.reduce(function (best, point) {
      return !best || point.error > best.error ? point : best;
    }, null);

    return points;
  }

  function format(value) {
    return Number(value).toFixed(6);
  }

  function renderTable() {
    var rows = state.points
      .map(function (point) {
        return (
          "<tr>" +
          "<td>" + point.x.toFixed(4) + "</td>" +
          "<td>" + format(point.series) + "</td>" +
          "<td>" + state.terms + "</td>" +
          "<td>" + format(point.math) + "</td>" +
          "<td>" + point.error.toExponential(3) + "</td>" +
          "</tr>"
        );
      })
      .join("");

    els.table.innerHTML = rows;
  }

  var maxErrorPlugin = {
    id: "maxErrorAnnotation",
    afterDatasetsDraw: function (chart, args, options) {
      var point = options && options.point;
      if (!point) return;

      var ctx = chart.ctx;
      var xScale = chart.scales.x;
      var yScale = chart.scales.y;
      var px = xScale.getPixelForValue(point.x);
      var py = yScale.getPixelForValue(point.y);
      var area = chart.chartArea;

      ctx.save();

      ctx.strokeStyle = "#e63946";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, area.bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#e63946";
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();

      var text = point.label;
      ctx.font = "700 12px Manrope, Segoe UI, sans-serif";
      var width = ctx.measureText(text).width + 14;
      var boxX = px + 10;
      if (boxX + width > area.right) boxX = px - width - 10;
      var boxY = Math.max(area.top + 4, py - 30);

      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.strokeStyle = "#e63946";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(boxX, boxY, width, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#b71c1c";
      ctx.fillText(text, boxX + 7, boxY + 15);

      ctx.restore();
    }
  };

  function annotationPoint() {
    if (!state.maxPoint) return null;
    return {
      x: state.maxPoint.x,
      y: state.maxPoint.series,
      label:
        "max |Δ| = " + state.maxPoint.error.toExponential(2) +
        " при x = " + state.maxPoint.x.toFixed(3)
    };
  }

  function ensureChart() {
    if (state.chart) return state.chart;

    var canvas = document.getElementById("arcsin-chart");
    if (!canvas) return null;

    var ink = cssVar("--ink", "#1f2937");
    var muted = cssVar("--muted", "#6b7280");
    var line = cssVar("--line", "#dfe5ec");

    state.chart = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        datasets: [
          {
            label: "Ряд Тейлора (N = " + state.terms + ")",
            data: [],
            borderColor: "#ff6b35",
            backgroundColor: "rgba(255, 107, 53, 0.12)",
            borderWidth: 3,
            pointRadius: 2,
            pointHoverRadius: 5,
            tension: 0.15
          },
          {
            label: "Math.asin(x)",
            data: [],
            borderColor: "#1e88e5",
            backgroundColor: "rgba(30, 136, 229, 0.12)",
            borderWidth: 2,
            borderDash: [7, 4],
            pointRadius: 2,
            pointHoverRadius: 5,
            tension: 0.15
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        layout: { padding: 10 },
        scales: {
          x: {
            type: "linear",
            title: { display: true, text: "x", color: ink, font: { weight: "700" } },
            ticks: { color: muted },
            grid: { color: line }
          },
          y: {
            title: { display: true, text: "y", color: ink, font: { weight: "700" } },
            ticks: { color: muted },
            grid: { color: line }
          }
        },
        plugins: {
          legend: {
            display: true,
            position: "top",
            labels: { color: ink, usePointStyle: true, boxWidth: 12 }
          },
          title: {
            display: true,
            text: "arcsin(x): сумма ряда Тейлора и встроенная функция Math.asin",
            color: ink,
            font: { size: 15, weight: "800" }
          },
          tooltip: {
            callbacks: {
              label: function (context) {
                return context.dataset.label + ": " + format(context.parsed.y);
              }
            }
          },
          maxErrorAnnotation: { point: null }
        }
      },
      plugins: [maxErrorPlugin]
    });

    return state.chart;
  }

  function fullDatasets() {
    return {
      series: state.points.map(function (point) {
        return { x: point.x, y: point.series };
      }),
      math: state.points.map(function (point) {
        return { x: point.x, y: point.math };
      })
    };
  }

  function stopAnimation() {
    if (state.animationTimer !== null) {
      window.clearInterval(state.animationTimer);
      state.animationTimer = null;
    }
  }

  function rebuild(animate) {
    clearError();
    stopAnimation();

    try {
      buildPoints();
    } catch (error) {
      showError(error.message);
      return;
    }

    renderTable();
    var chart = ensureChart();
    if (!chart) return;

    var data = fullDatasets();
    chart.data.datasets[0].label = "Ряд Тейлора (N = " + state.terms + ")";
    chart.options.plugins.maxErrorAnnotation.point = annotationPoint();

    if (animate) {
      chart.data.datasets[0].data = [];
      chart.data.datasets[1].data = [];
      chart.update("none");

      var index = 0;
      state.animationTimer = window.setInterval(function () {
        if (index >= data.series.length) {
          stopAnimation();
          return;
        }
        chart.data.datasets[0].data.push(data.series[index]);
        chart.data.datasets[1].data.push(data.math[index]);
        index += 1;
        chart.update("none");
      }, 40);
      return;
    }

    chart.data.datasets[0].data = data.series;
    chart.data.datasets[1].data = data.math;
    chart.update("none");
  }

  function savePng() {
    var chart = state.chart;
    if (!chart) {
      showError("Сначала постройте график.");
      return;
    }
    var canvas = chart.canvas;
    var link = document.createElement("a");
    link.download = "arcsin-chart.png";
    link.href = canvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function updateThemeColors() {
    var chart = state.chart;
    if (!chart) return;
    var ink = cssVar("--ink", "#1f2937");
    var muted = cssVar("--muted", "#6b7280");
    var line = cssVar("--line", "#dfe5ec");

    chart.options.scales.x.title.color = ink;
    chart.options.scales.y.title.color = ink;
    chart.options.scales.x.ticks.color = muted;
    chart.options.scales.y.ticks.color = muted;
    chart.options.scales.x.grid.color = line;
    chart.options.scales.y.grid.color = line;
    chart.options.plugins.legend.labels.color = ink;
    chart.options.plugins.title.color = ink;
    chart.update("none");
  }

  function init() {
    els.error = document.getElementById("chart-error");
    els.table = document.getElementById("chart-table-body");
    els.terms = document.getElementById("chart-terms");
    if (!els.table) return;

    if (typeof Chart === "undefined") {
      showError(
        "Библиотека Chart.js не загрузилась. Проверьте подключение к интернету (CDN)."
      );
      return;
    }

    var buildBtn = document.getElementById("chart-build");
    var animateBtn = document.getElementById("chart-animate");
    var saveBtn = document.getElementById("chart-save");

    if (buildBtn) buildBtn.addEventListener("click", function () { rebuild(false); });
    if (animateBtn) {
      animateBtn.addEventListener("click", function () { rebuild(true); });
    }
    if (saveBtn) saveBtn.addEventListener("click", savePng);

    document.addEventListener("themechange", updateThemeColors);

    rebuild(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
