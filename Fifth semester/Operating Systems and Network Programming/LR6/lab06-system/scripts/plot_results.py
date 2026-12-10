#!/usr/bin/env python3
"""Builds all graphs and tables of Lab 06 (variant 27) from a client run.

Usage:
    python scripts/plot_results.py                  # newest run in data/results/Student_113
    python scripts/plot_results.py --run-dir DIR    # a specific Run_<id> directory
    python scripts/plot_results.py --demo           # synthetic DEMO data (NOT experiment results)

Output (graphics/<RunId>/): fig1..fig6 (PNG + SVG), results_table.md, results_table.fragment.html.
After plotting, graphics/index.html (gallery of everything) is rebuilt.
Requires: Python 3.8+, numpy, matplotlib  (pip install -r scripts/requirements.txt)
"""
import argparse
import os
import shutil
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s113_common import (GRAPHICS_ROOT, STUDENT_ID, find_latest_run, fnum,  # noqa: E402
                         load_run, mean)

LETTERS = ["А", "Б", "В", "Г", "Д", "Е", "Ж", "З"]
COLORS = {"S113_Mean": "#1f77b4", "S113_Max": "#d62728",
          "S113_Add": "#2ca02c", "S113_Sub": "#ff7f0e", "S113_Mul": "#9467bd"}
DEMO_NOTE = "ДЕМО: синтетические данные для проверки скрипта, НЕ результаты эксперимента"


# ----------------------------------------------------------------- data helpers
def array_rows(run, func):
    return [r for r in run["raw"] if r["function"] == func and int(r["size"]) > 0]


def scalar_rows(run, func):
    return [r for r in run["raw"] if r["function"] == func and int(r["size"]) == 0]


def array_reps(run):
    rows = [r for r in run["raw"] if int(r["size"]) > 0]
    return rows[0]["reps"] if rows else "?"


def sizes_of(run):
    return sorted({int(r["size"]) for r in run["raw"] if int(r["size"]) > 0})


def per_size_stats(run, func, field):
    """-> sizes, mean, min, max of `field` (float column) over the runs of one function."""
    xs, m, lo, hi = [], [], [], []
    for n in sizes_of(run):
        vals = [fnum(r[field]) for r in array_rows(run, func) if int(r["size"]) == n]
        if not vals:
            continue
        xs.append(n)
        m.append(mean(vals))
        lo.append(min(vals))
        hi.append(max(vals))
    return np.array(xs), np.array(m), np.array(lo), np.array(hi)


def finish(fig, outdir, name, demo, suptitle=None):
    if demo:
        fig.text(0.5, 0.005, DEMO_NOTE, ha="center", va="bottom", fontsize=8, color="#b00020")
    fig.tight_layout(rect=(0, 0.03 if demo else 0, 1, 1))
    for ext in ("png", "svg"):
        fig.savefig(os.path.join(outdir, "%s.%s" % (name, ext)), dpi=150)
    plt.close(fig)
    print("  written", name + ".png / .svg")


# ----------------------------------------------------------------- figures
def fig1_time_vs_size(run, outdir, demo):
    fig, ax = plt.subplots(figsize=(8, 5.2))
    meta = run["meta"]
    first = None
    for func in ("S113_Mean", "S113_Max"):
        n, m, lo, hi = per_size_stats(run, func, "per_call_us")
        if len(n) == 0:
            continue
        ax.errorbar(n, m, yerr=[m - lo, hi - m], marker="o", capsize=4, lw=1.8,
                    color=COLORS[func], label="%s (среднее, мин–макс по запускам)" % func)
        if first is None:
            first = (n, m)
    if first is not None:
        n, m = first
        ax.plot(n, m[0] * n / n[0], "--", color="gray", lw=1,
                label="линейная зависимость O(n) (ориентир)")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlabel("Размер массива n, элементов")
    ax.set_ylabel("Время одного вызова, мкс")
    ax.set_title("График 1. Зависимость времени вызова от размера массива\n"
                 "(s113math.dll, неявное связывание, QueryPerformanceCounter)")
    ax.grid(True, which="both", alpha=0.3)
    ax.legend(fontsize=8)
    reps = array_reps(run)
    ax.text(0.99, 0.02, "Запусков: %s, вызовов в запуске (массивы): %s, SEED = %s" %
            (len({r["run"] for r in array_rows(run, 'S113_Mean')}), reps, meta.get("seed", "?")),
            transform=ax.transAxes, ha="right", fontsize=7, color="#444")
    finish(fig, outdir, "fig1_time_vs_size", demo)


def fig2_distribution(run, outdir, demo):
    if not run["dist"]:
        print("  fig2 skipped: distribution.csv missing or empty")
        return
    funcs = [f for f in ("S113_Mean", "S113_Max") if any(r["function"] == f for r in run["dist"])]
    fig, axes = plt.subplots(1, len(funcs), figsize=(5.2 * len(funcs), 5.2), squeeze=False)
    sizes = sorted({int(r["size"]) for r in run["dist"]})
    for ax, func in zip(axes[0], funcs):
        data = []
        for n in sizes:
            data.append([fnum(r["per_call_ns"]) / n for r in run["dist"]
                         if r["function"] == func and int(r["size"]) == n])
        pos = list(range(1, len(sizes) + 1))
        bp = ax.boxplot(data, positions=pos, widths=0.5, patch_artist=True, showfliers=True)
        for box in bp["boxes"]:
            box.set_facecolor(COLORS[func])
            box.set_alpha(0.45)
        ax.set_xticks(pos)
        ax.set_xticklabels(["n = %d" % n for n in sizes])
        ax.set_xlabel("Размер массива")
        ax.set_ylabel("Время вызова, нормированное на элемент, нс/элемент")
        batches = len(data[0]) if data else 0
        ax.set_title("%s\n(%d пакетов, медиана, квартили, выбросы)" % (func, batches))
        ax.grid(True, axis="y", alpha=0.3)
    fig.suptitle("График 2. Распределение времени выполнения (нс на элемент массива)", fontsize=12)
    finish(fig, outdir, "fig2_distribution", demo)


def fig3_ns_per_element(run, outdir, demo):
    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    for func in ("S113_Mean", "S113_Max"):
        rows = array_rows(run, func)
        if not rows:
            continue
        n, m, lo, hi = per_size_stats(run, func, "ns_per_elem")
        ax.errorbar(n, m, yerr=[m - lo, hi - m], marker="s", capsize=4, lw=1.8,
                    color=COLORS[func], label=func)
    ax.set_xscale("log")
    ax.set_ylim(bottom=0)
    ax.set_xlabel("Размер массива n, элементов")
    ax.set_ylabel("Время на один элемент, нс")
    ax.set_title("График 3. Удельное время обработки одного элемента")
    ax.grid(True, which="both", alpha=0.3)
    ax.legend()
    finish(fig, outdir, "fig3_ns_per_element", demo)


def fig4_scalar(run, outdir, demo):
    funcs = [f for f in ("S113_Add", "S113_Sub", "S113_Mul") if scalar_rows(run, f)]
    if not funcs:
        print("  fig4 skipped: no scalar rows")
        return
    fig, ax = plt.subplots(figsize=(6.5, 4.8))
    avg, lo, hi = [], [], []
    for f in funcs:
        v = [fnum(r["per_call_us"]) * 1000.0 for r in scalar_rows(run, f)]
        avg.append(mean(v)); lo.append(min(v)); hi.append(max(v))
    avg, lo, hi = map(np.array, (avg, lo, hi))
    ax.bar(range(len(funcs)), avg, yerr=[avg - lo, hi - avg], capsize=5,
           color=[COLORS[f] for f in funcs], alpha=0.8)
    for i, a in enumerate(avg):
        ax.text(i, a, "%.2f" % a, ha="center", va="bottom", fontsize=9)
    ax.set_xticks(range(len(funcs)))
    ax.set_xticklabels(funcs)
    ax.set_ylabel("Время одного вызова, нс")
    ax.set_title("График 4. Время вызова скалярных функций DLL\n(накладные расходы вызова через таблицу импорта)")
    ax.grid(True, axis="y", alpha=0.3)
    finish(fig, outdir, "fig4_scalar_calls", demo)


def fig5_load_time(run, outdir, demo):
    if not run["load"]:
        print("  fig5 skipped: loadtime.csv missing or empty")
        return
    it = [int(r["iteration"]) for r in run["load"]]
    ld = [fnum(r["load_ms"]) for r in run["load"]]
    ul = [fnum(r["unload_ms"]) for r in run["load"]]
    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    ax.plot(it, ld, "o-", color="#1f77b4", label="LoadLibraryExW")
    ax.plot(it, ul, "s-", color="#ff7f0e", label="FreeLibrary")
    ax.axhline(mean(ld), color="#1f77b4", ls="--", lw=1, label="среднее загрузки = %.3f мс" % mean(ld))
    ax.set_xlabel("Номер измерения")
    ax.set_ylabel("Время, мс")
    ax.set_title("График 5. Время загрузки и выгрузки DLL\n(свежая копия файла при каждом измерении)")
    ax.grid(True, alpha=0.3)
    ax.legend()
    finish(fig, outdir, "fig5_dll_load_time", demo)


def fig6_accuracy(run, outdir, demo):
    fig, ax = plt.subplots(figsize=(7, 4.6))
    ns = sizes_of(run)
    dev = []
    for n in ns:
        d = [abs(fnum(r["result"]) - fnum(r["expected"])) for r in array_rows(run, "S113_Mean")
             if int(r["size"]) == n]
        dev.append(max(max(d) if d else 0.0, 1e-18))
    ax.bar(range(len(ns)), dev, color=COLORS["S113_Mean"], alpha=0.8)
    ax.set_yscale("log")
    ax.set_xticks(range(len(ns)))
    ax.set_xticklabels(["n = %d" % n for n in ns])
    ax.set_ylabel("|среднее DLL − эталон|")
    ax.set_title("График 6. Отклонение S113_Mean от эталонного значения\n(нижняя граница оси 1e-18 = «совпадение»)")
    ax.grid(True, which="both", axis="y", alpha=0.3)
    bad = sum(1 for r in run["raw"] if r["ok"].strip() not in ("1", "True", "true"))
    ax.text(0.99, 0.95, "Ошибочных измерений: %d из %d" % (bad, len(run["raw"])),
            transform=ax.transAxes, ha="right", va="top", fontsize=8)
    finish(fig, outdir, "fig6_accuracy", demo)


# ----------------------------------------------------------------- tables
def build_tables(run, outdir, demo):
    runs_n = max([int(r["run"]) for r in run["raw"]] or [0])
    sizes = sizes_of(run)
    md = []
    html = []
    if demo:
        md.append("> **%s**\n" % DEMO_NOTE)
        html.append('<p class="demo">%s</p>' % DEMO_NOTE)
    reps = array_reps(run)
    for func in ("S113_Mean", "S113_Max"):
        title = "Таблица 6.3 – %s: время выполнения %s вызовов, мс" % (func, reps)
        head = ["Конфигурация", "n, элементов"] + ["Запуск %d, мс" % k for k in range(1, runs_n + 1)] + ["Среднее, мс"]
        rows = []
        for i, n in enumerate(sizes):
            vals = [fnum(r["total_ms"]) for r in sorted(array_rows(run, func), key=lambda r: int(r["run"]))
                    if int(r["size"]) == n]
            rows.append([LETTERS[i % len(LETTERS)], str(n)] + ["%.4f" % v for v in vals] + ["%.4f" % mean(vals)])
        md.append("### %s\n" % title)
        md.append("| " + " | ".join(head) + " |")
        md.append("|" + "|".join(["---"] * len(head)) + "|")
        for r in rows:
            md.append("| " + " | ".join(r) + " |")
        md.append("")
        html.append("<h3>%s</h3>%s" % (title, html_table(head, rows)))

    # profile table
    prof = []
    for func in ("S113_Add", "S113_Sub", "S113_Mul"):
        v = [fnum(r["per_call_us"]) * 1000.0 for r in scalar_rows(run, func)]
        if v:
            prof.append(["Время вызова %s, нс" % func, "%.2f" % mean(v), "мин %.2f / макс %.2f" % (min(v), max(v))])
    for func in ("S113_Mean", "S113_Max"):
        for n in sizes:
            v = [fnum(r["ns_per_elem"]) for r in array_rows(run, func) if int(r["size"]) == n]
            if v:
                prof.append(["%s, n=%d: нс на элемент" % (func, n), "%.3f" % mean(v),
                             "мин %.3f / макс %.3f" % (min(v), max(v))])
    if run["load"]:
        ld = [fnum(r["load_ms"]) for r in run["load"]]
        prof.append(["Загрузка DLL (LoadLibraryExW), мс", "%.4f" % mean(ld),
                     "мин %.4f / макс %.4f, %d изм." % (min(ld), max(ld), len(ld))])
    if run["meta"].get("startup_ms_approx") is not None:
        prof.append(["От создания процесса до main (≈ неявная загрузка DLL), мс",
                     "%.3f" % float(run["meta"]["startup_ms_approx"]), "приблизительно"])
    bad = sum(1 for r in run["raw"] if r["ok"].strip() not in ("1", "True", "true"))
    prof.append(["Ошибок/несовпадений результата", str(bad), "из %d измерений" % len(run["raw"])])
    head = ["Показатель", "Значение", "Разброс / примечание"]
    md.append("### Профильные показатели варианта 27\n")
    md.append("| " + " | ".join(head) + " |")
    md.append("|---|---|---|")
    for r in prof:
        md.append("| " + " | ".join(r) + " |")
    md.append("")
    html.append("<h3>Профильные показатели варианта 27</h3>" + html_table(head, prof))

    with open(os.path.join(outdir, "results_table.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(md))
    with open(os.path.join(outdir, "results_table.fragment.html"), "w", encoding="utf-8") as f:
        f.write("\n".join(html))
    print("  written results_table.md / results_table.fragment.html")


def html_table(head, rows):
    s = "<table><thead><tr>" + "".join("<th>%s</th>" % h for h in head) + "</tr></thead><tbody>"
    for r in rows:
        s += "<tr>" + "".join("<td>%s</td>" % c for c in r) + "</tr>"
    return s + "</tbody></table>"


# ----------------------------------------------------------------- demo data
def make_demo_run(dirpath):
    """Synthetic data with the same schema as the client output. NOT measurements."""
    rng = np.random.default_rng(11961)
    os.makedirs(dirpath, exist_ok=True)
    reps, runs, sizes = 1000, 3, [100, 1000, 10000]
    ns_el = {"S113_Mean": 1.15, "S113_Max": 0.55}
    raw = ["function,size,run,reps,total_ms,per_call_us,ns_per_elem,result,expected,ok"]
    for f, base in (("S113_Add", 1.9), ("S113_Sub", 1.9), ("S113_Mul", 2.0)):
        for r in range(1, runs + 1):
            ns = base * (1 + rng.normal(0, 0.03))
            raw.append("%s,0,%d,1000000,%.6f,%.9f,,1,1,1" % (f, r, ns * 1e6 / 1e6, ns / 1000))
    for f in ("S113_Mean", "S113_Max"):
        for n in sizes:
            for r in range(1, runs + 1):
                per_call_ns = (60 + n * ns_el[f]) * (1 + rng.normal(0, 0.04))
                raw.append("%s,%d,%d,%d,%.6f,%.6f,%.6f,1,1,1" % (
                    f, n, r, reps, per_call_ns * reps / 1e6, per_call_ns / 1000, per_call_ns / n))
    with open(os.path.join(dirpath, "results_raw.csv"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(raw) + "\n")
    dist = ["function,size,batch,reps,per_call_ns"]
    for f in ("S113_Mean", "S113_Max"):
        for n in sizes:
            for b in range(1, 31):
                v = (60 + n * ns_el[f]) * (1 + abs(rng.normal(0, 0.05)))
                dist.append("%s,%d,%d,%d,%.4f" % (f, n, b, reps, v))
    with open(os.path.join(dirpath, "distribution.csv"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(dist) + "\n")
    lt = ["iteration,load_ms,unload_ms"]
    for i in range(1, 21):
        lt.append("%d,%.4f,%.4f" % (i, 0.35 * (3 if i == 1 else 1) + abs(rng.normal(0, 0.03)),
                                    0.05 + abs(rng.normal(0, 0.01))))
    with open(os.path.join(dirpath, "loadtime.csv"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lt) + "\n")
    with open(os.path.join(dirpath, "meta.json"), "w", encoding="utf-8") as fh:
        fh.write('{"seed": 11961, "startup_ms_approx": 12.0}\n')


# ----------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run-dir", help="Run_<id> directory with the client results (default: newest)")
    ap.add_argument("--out", help="output directory (default: graphics/<RunId>)")
    ap.add_argument("--demo", action="store_true", help="use synthetic DEMO data (only to try the script)")
    args = ap.parse_args()

    plt.rcParams["font.family"] = "DejaVu Sans"       # has Cyrillic glyphs
    if args.demo:
        out = args.out or os.path.join(GRAPHICS_ROOT, "demo")
        src = os.path.join(out, "_demo_data")
        make_demo_run(src)
        run = load_run(src)
        print("DEMO mode: synthetic data, NOT experiment results")
    else:
        run_dir = args.run_dir or find_latest_run()
        if not run_dir or not os.path.isdir(run_dir):
            print("No run directory found in data/results/Student_%d.\n"
                  "Run the experiments first: run_experiments.bat" % STUDENT_ID)
            return 2
        try:
            run = load_run(run_dir)
        except FileNotFoundError as e:
            print(e)
            return 2
        out = args.out or os.path.join(GRAPHICS_ROOT, os.path.basename(run_dir.rstrip("\\/")))
        print("Run directory:", run_dir)
    os.makedirs(out, exist_ok=True)
    print("Output directory:", out)

    fig1_time_vs_size(run, out, args.demo)
    fig2_distribution(run, out, args.demo)
    fig3_ns_per_element(run, out, args.demo)
    fig4_scalar(run, out, args.demo)
    fig5_load_time(run, out, args.demo)
    fig6_accuracy(run, out, args.demo)
    build_tables(run, out, args.demo)
    if not args.demo:                                   # keep a stable "latest" copy
        latest = os.path.join(GRAPHICS_ROOT, "latest")
        if os.path.isdir(latest):
            shutil.rmtree(latest)
        shutil.copytree(out, latest)
    try:
        from build_gallery import build_gallery
        build_gallery()
    except Exception as e:                              # gallery is optional
        print("gallery not rebuilt:", e)
    print("Done. Open graphics/index.html in a browser.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
