#!/usr/bin/env python3
"""Independent check of a client run with Python.

For the given run directory it
  1. regenerates the arrays from the seed (SplitMix64) and compares them with the
     dataset files exported by the client (bit-exact),
  2. computes mean (math.fsum) and max in Python and compares them with the values
     returned by s113math.dll (column "result" of results_raw.csv).

Usage:  python scripts/verify_with_python.py [--run-dir DIR]
Exit code 0 = everything matches, 1 = mismatch, 2 = files not found.
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s113_common import SEED, find_latest_run, fnum, load_run, make_dataset  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run-dir", help="Run_<id> directory (default: the newest one)")
    args = ap.parse_args()

    run_dir = args.run_dir or find_latest_run()
    if not run_dir or not os.path.isdir(run_dir):
        print("No run directory found. Run the experiments first (run_experiments.bat).")
        return 2
    try:
        run = load_run(run_dir)
    except FileNotFoundError as e:
        print(e)
        return 2
    seed = int(run["meta"].get("seed", SEED))
    print("Run directory:", run_dir)
    print("Seed:", seed)

    failures = 0
    sizes = sorted({int(r["size"]) for r in run["raw"] if int(r["size"]) > 0})
    for n in sizes:
        data = make_dataset(seed, n)
        ref_mean = math.fsum(data) / n
        ref_max = max(data)

        # 1. dataset files
        path = os.path.join(run_dir, "datasets", "dataset_seed%d_n%d.txt" % (seed, n))
        if os.path.isfile(path):
            with open(path, encoding="utf-8") as f:
                vals = [float(x) for x in f.read().split()]
            same = (vals == data)
            print("[%s] dataset n=%d: file equals Python-generated array" % ("PASS" if same else "FAIL", n))
            failures += 0 if same else 1
        else:
            print("[SKIP] dataset n=%d: file not exported (--no-export-data?)" % n)

        # 2. DLL results
        for fn, ref in (("S113_Mean", ref_mean), ("S113_Max", ref_max)):
            rows = [r for r in run["raw"] if r["function"] == fn and int(r["size"]) == n]
            for r in rows:
                got = fnum(r["result"])
                ok = (abs(got - ref) <= 1e-9 + 1e-12 * abs(ref)) if fn == "S113_Mean" else (got == ref)
                failures += 0 if ok else 1
                print("[%s] %s n=%d run=%s dll=%.17g python=%.17g" %
                      ("PASS" if ok else "FAIL", fn, n, r["run"], got, ref))

    print("\nResult:", "ALL CHECKS PASSED" if failures == 0 else "%d CHECK(S) FAILED" % failures)
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
