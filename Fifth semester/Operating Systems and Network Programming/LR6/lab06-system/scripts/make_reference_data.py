#!/usr/bin/env python3
"""Writes the reference datasets and expected results for SEED = 1000 + 113*97 = 11961.

Output: data/reference/dataset_seed11961_n{100,1000,10000}.txt and expected_results.json
These files are the individual input data of the lab (section 5 of the assignment)
and let you check the client without running anything on Windows.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s113_common import ROOT, SEED, STUDENT_ID, make_dataset  # noqa: E402

SIZES = [100, 1000, 10000]


def main():
    out_dir = os.path.join(ROOT, "data", "reference")
    os.makedirs(out_dir, exist_ok=True)
    expected = {"student_id": STUDENT_ID, "seed": SEED,
                "generator": "SplitMix64, value = -1000 + 2000*u, u in [0,1) (53 bits)",
                "arrays": []}
    for n in SIZES:
        data = make_dataset(SEED, n)
        path = os.path.join(out_dir, "dataset_seed%d_n%d.txt" % (SEED, n))
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            for x in data:
                f.write("%.17g\n" % x)
        expected["arrays"].append({
            "n": n,
            "mean": math.fsum(data) / n,          # exactly rounded sum
            "max": max(data),
            "min": min(data),
            "file": os.path.basename(path)})
        print("written", path)
    with open(os.path.join(out_dir, "expected_results.json"), "w", encoding="utf-8") as f:
        json.dump(expected, f, indent=2)
    print("written expected_results.json")


if __name__ == "__main__":
    main()
