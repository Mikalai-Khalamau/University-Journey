"""Common helpers for Lab 06 (variant 27) scripts.

The generator is SplitMix64 - the same algorithm as src/common/prng.h, so Python
reproduces exactly the arrays that the C++ client generates for a given SEED.
"""
import csv
import glob
import json
import math
import os

STUDENT_ID = 113
SEED = 1000 + STUDENT_ID * 97          # = 11961
MASK = (1 << 64) - 1

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS_ROOT = os.path.join(ROOT, "data", "results", "Student_%d" % STUDENT_ID)
GRAPHICS_ROOT = os.path.join(ROOT, "graphics")


def make_dataset(seed, n):
    """n values in [-1000, 1000); arrays of one seed are prefixes of each other."""
    state = seed & MASK
    out = []
    for _ in range(n):
        state = (state + 0x9E3779B97F4A7C15) & MASK
        z = state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK
        z ^= z >> 31
        out.append(-1000.0 + 2000.0 * ((z >> 11) * (1.0 / 9007199254740992.0)))
    return out


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def fnum(s):
    """Float from CSV; empty -> nan."""
    s = (s or "").strip()
    if s == "":
        return float("nan")
    return float(s)


def find_latest_run(root=RESULTS_ROOT):
    runs = [d for d in glob.glob(os.path.join(root, "Run_*")) if os.path.isdir(d)]
    if not runs:
        return None
    return max(runs, key=os.path.getmtime)


def load_run(run_dir):
    """Loads CSV/JSON files written by s113_client.exe --mode bench|all."""
    raw_path = os.path.join(run_dir, "results_raw.csv")
    if not os.path.isfile(raw_path):
        raise FileNotFoundError(
            "results_raw.csv not found in %s (run the experiments with "
            "--format csv or --format both)" % run_dir)
    run = {"dir": run_dir, "raw": read_csv(raw_path), "dist": [], "load": [], "meta": {}}
    p = os.path.join(run_dir, "distribution.csv")
    if os.path.isfile(p):
        run["dist"] = read_csv(p)
    p = os.path.join(run_dir, "loadtime.csv")
    if os.path.isfile(p):
        run["load"] = read_csv(p)
    p = os.path.join(run_dir, "meta.json")
    if os.path.isfile(p):
        with open(p, encoding="utf-8") as f:
            run["meta"] = json.load(f)
    return run


def mean(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else float("nan")


def stdev(xs):
    xs = list(xs)
    if len(xs) < 2:
        return 0.0
    m = mean(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))
