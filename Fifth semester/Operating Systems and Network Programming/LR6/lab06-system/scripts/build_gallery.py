#!/usr/bin/env python3
"""Rebuilds graphics/index.html: one offline page with all graphs, tables and diagrams."""
import html
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s113_common import GRAPHICS_ROOT, ROOT  # noqa: E402

FIGS = [("fig1_time_vs_size", "График 1 – время вызова от размера массива"),
        ("fig2_distribution", "График 2 – распределение времени выполнения"),
        ("fig3_ns_per_element", "График 3 – время на элемент"),
        ("fig4_scalar_calls", "График 4 – скалярные функции"),
        ("fig5_dll_load_time", "График 5 – загрузка DLL"),
        ("fig6_accuracy", "График 6 – точность среднего")]

DIAGRAMS = [("architecture_graphviz", "Архитектура (Graphviz, исходник diagrams/architecture.dot)"),
            ("loading_sequence", "Последовательность неявной загрузки DLL (Graphviz, diagrams/loading_sequence.dot)"),
            ("client_flow", "Алгоритм клиента (Graphviz, diagrams/client_flow.dot)"),
            ("error_handling", "Обработка ошибок (Graphviz, diagrams/error_handling.dot)")]

CSS = """body{font-family:Segoe UI,Arial,sans-serif;max-width:1000px;margin:20px auto;padding:0 12px;color:#222}
h1{border-bottom:2px solid #444}h2{margin-top:36px;border-bottom:1px solid #aaa}
img{max-width:100%;border:1px solid #ddd;margin:6px 0;background:#fff}
table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #888;padding:3px 8px;text-align:right}
th{background:#eee}.demo{color:#b00020;font-weight:bold}.note{color:#555;font-size:.9em}"""


def build_gallery():
    parts = ["<!doctype html><html lang='ru'><head><meta charset='utf-8'>"
             "<title>Лаб. 6, вариант 27 – графики и диаграммы</title><style>%s</style></head><body>" % CSS,
             "<h1>Лабораторная работа 6, вариант 27 – графики и диаграммы</h1>",
             "<p class='note'>Страница статическая и работает без интернета. Графики строит "
             "<code>scripts/plot_results.py</code>, диаграммы лежат в <code>diagrams/</code>.</p>"]

    # diagrams
    parts.append("<h2>Схемы и диаграммы</h2>")
    shown = False
    for name, title in DIAGRAMS:
        rel = "../diagrams/rendered/%s.svg" % name
        if os.path.isfile(os.path.join(ROOT, "diagrams", "rendered", name + ".svg")):
            parts.append("<h3>%s</h3><img src='%s' alt='%s'>" % (html.escape(title), rel, html.escape(title)))
            shown = True
    parts.append("<h3>Редактируемая схема draw.io</h3><p>Файл <code>diagrams/architecture.drawio</code> "
                 "открывается в <a href='https://app.diagrams.net'>app.diagrams.net</a> "
                 "(File → Open from → Device) или в draw.io Desktop.</p>")
    if not shown:
        parts.append("<p>Отрисованные SVG не найдены (см. README_GRAPHS.md, раздел «Диаграммы»).</p>")

    # runs
    dirs = []
    if os.path.isdir(GRAPHICS_ROOT):
        for d in os.listdir(GRAPHICS_ROOT):
            p = os.path.join(GRAPHICS_ROOT, d)
            if os.path.isdir(p) and os.path.isfile(os.path.join(p, "fig1_time_vs_size.png")):
                dirs.append(d)
    # real runs first (newest name first), demo and "latest" copy last
    real = sorted([d for d in dirs if d not in ("demo", "latest")], reverse=True)
    order = (["latest"] if "latest" in dirs else []) + real + (["demo"] if "demo" in dirs else [])
    if not order:
        parts.append("<h2>Графики</h2><p>Графики ещё не построены. Выполните <code>make_graphs.bat</code> "
                     "после <code>run_experiments.bat</code>, либо <code>make_graphs.bat --demo</code> "
                     "для проверки на синтетических данных.</p>")
    for d in order:
        label = {"demo": "ДЕМО (синтетические данные, не результаты эксперимента)",
                 "latest": "Последний запуск (копия)"}.get(d, "Запуск %s" % d)
        parts.append("<h2>%s</h2>" % html.escape(label))
        frag = os.path.join(GRAPHICS_ROOT, d, "results_table.fragment.html")
        if os.path.isfile(frag):
            with open(frag, encoding="utf-8") as f:
                parts.append(f.read())
        for name, title in FIGS:
            if os.path.isfile(os.path.join(GRAPHICS_ROOT, d, name + ".png")):
                parts.append("<h3>%s</h3><a href='%s/%s.svg'><img src='%s/%s.png' alt='%s'></a>"
                             % (html.escape(title), d, name, d, name, html.escape(title)))
    parts.append("</body></html>")
    out = os.path.join(GRAPHICS_ROOT, "index.html")
    os.makedirs(GRAPHICS_ROOT, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(parts))
    print("  written", out)


if __name__ == "__main__":
    build_gallery()
