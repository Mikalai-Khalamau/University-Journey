#include "config.h"
#include "winutil.h"
#include <cwchar>
#include <cstdlib>
#include <cerrno>
#include <cmath>

static bool ParseU64(const std::wstring &s, unsigned long long maxv, unsigned long long &out)
{
    if (s.empty() || s[0] == L'-') return false;
    wchar_t *end = NULL;
    errno = 0;
    unsigned long long v = wcstoull(s.c_str(), &end, 10);
    if (errno != 0 || end == s.c_str() || *end != L'\0' || v > maxv) return false;
    out = v;
    return true;
}

static bool ParseDouble(const std::wstring &s, double &out)
{
    if (s.empty()) return false;
    wchar_t *end = NULL;
    errno = 0;
    double v = wcstod(s.c_str(), &end);
    if (errno != 0 || end == s.c_str() || *end != L'\0' || !std::isfinite(v)) return false;
    out = v;
    return true;
}

static bool ValidName(const std::wstring &s)
{
    if (s.empty() || s.size() > 64) return false;
    for (size_t i = 0; i < s.size(); ++i) {
        wchar_t c = s[i];
        bool ok = (c >= L'0' && c <= L'9') || (c >= L'a' && c <= L'z') ||
                  (c >= L'A' && c <= L'Z') || c == L'_' || c == L'-';
        if (!ok) return false;
    }
    return true;
}

bool ParseArgs(int argc, wchar_t **argv, Config &cfg, std::string &err)
{
    for (int i = 1; i < argc; ++i) {
        std::wstring arg = argv[i];
        if (arg == L"-h" || arg == L"--help" || arg == L"/?") { cfg.help = true; continue; }
        if (arg == L"--no-export-data") { cfg.exportData = false; continue; }
        if (arg.size() < 3 || arg.compare(0, 2, L"--") != 0) {
            err = "unexpected argument: " + wu::ToUtf8(arg);
            return false;
        }
        std::wstring key = arg.substr(2), val;
        size_t eq = key.find(L'=');
        if (eq != std::wstring::npos) {
            val = key.substr(eq + 1);
            key = key.substr(0, eq);
        } else {
            if (i + 1 >= argc) { err = "missing value for --" + wu::ToUtf8(key); return false; }
            val = argv[++i];
        }

        unsigned long long u = 0;
        if (key == L"mode") {
            if (val != L"menu" && val != L"info" && val != L"calc" && val != L"array" &&
                val != L"verify" && val != L"bench" && val != L"all") {
                err = "unknown mode: " + wu::ToUtf8(val) +
                      " (use info|calc|array|verify|bench|all)";
                return false;
            }
            cfg.mode = val;
        } else if (key == L"student-id") {
            if (!ParseU64(val, 99999, u)) { err = "invalid --student-id"; return false; }
            cfg.studentId = (int)u;
        } else if (key == L"seed") {
            if (!ParseU64(val, 0xFFFFFFFFFFFFFFFFULL, u)) { err = "invalid --seed"; return false; }
            cfg.seed = u;
            cfg.seedSet = true;
        } else if (key == L"sizes") {
            std::vector<size_t> v;
            size_t pos = 0;
            while (pos <= val.size()) {
                size_t comma = val.find(L',', pos);
                if (comma == std::wstring::npos) comma = val.size();
                std::wstring tok = val.substr(pos, comma - pos);
                if (!ParseU64(tok, 50000000ULL, u) || u == 0) {
                    err = "invalid --sizes element '" + wu::ToUtf8(tok) +
                          "' (positive integers up to 50000000, comma separated)";
                    return false;
                }
                v.push_back((size_t)u);
                pos = comma + 1;
            }
            cfg.sizes = v;
        } else if (key == L"size") {
            if (!ParseU64(val, 50000000ULL, u) || u == 0) { err = "invalid --size"; return false; }
            cfg.size = (size_t)u;
        } else if (key == L"runs") {
            if (!ParseU64(val, 1000, u) || u == 0) { err = "invalid --runs (1..1000)"; return false; }
            cfg.runs = (int)u;
        } else if (key == L"reps") {
            if (!ParseU64(val, 1000000000ULL, u) || u == 0) { err = "invalid --reps"; return false; }
            cfg.reps = (long long)u;
        } else if (key == L"reps-scalar") {
            if (!ParseU64(val, 2000000000ULL, u) || u == 0) { err = "invalid --reps-scalar"; return false; }
            cfg.repsScalar = (long long)u;
        } else if (key == L"dist-runs") {
            if (!ParseU64(val, 100000, u)) { err = "invalid --dist-runs"; return false; }
            cfg.distRuns = (int)u;
        } else if (key == L"load-iters") {
            if (!ParseU64(val, 10000, u)) { err = "invalid --load-iters"; return false; }
            cfg.loadIters = (int)u;
        } else if (key == L"out") {
            if (val.empty()) { err = "empty --out"; return false; }
            cfg.outDir = val;
        } else if (key == L"run-id") {
            if (!ValidName(val)) { err = "invalid --run-id (letters, digits, _ and - only)"; return false; }
            cfg.runId = val;
        } else if (key == L"format") {
            if (val != L"csv" && val != L"json" && val != L"both") {
                err = "invalid --format (csv|json|both)";
                return false;
            }
            cfg.format = val;
        } else if (key == L"input") {
            if (val.empty()) { err = "empty --input"; return false; }
            cfg.inputFile = val;
        } else if (key == L"a") {
            if (!ParseDouble(val, cfg.a)) { err = "invalid --a (finite number expected)"; return false; }
        } else if (key == L"b") {
            if (!ParseDouble(val, cfg.b)) { err = "invalid --b (finite number expected)"; return false; }
        } else {
            err = "unknown option --" + wu::ToUtf8(key);
            return false;
        }
    }
    if (!cfg.seedSet) cfg.seed = 1000ULL + (unsigned long long)cfg.studentId * 97ULL;
    if (cfg.runId.empty()) cfg.runId = wu::TimestampId();
    return true;
}

std::string UsageText()
{
    return
"s113_client - client of s113math.dll (implicit linking), Lab 06 variant 27\r\n"
"\r\n"
"Usage: s113_client [--mode MODE] [options]\r\n"
"  Without arguments an interactive menu is shown.\r\n"
"\r\n"
"Modes (--mode):\r\n"
"  info     module information of s113math.dll and its export table\r\n"
"  calc     Add/Sub/Mul of --a and --b\r\n"
"  array    Mean/Max of an array (--size N --seed S, or --input FILE)\r\n"
"  verify   correctness checks of all DLL functions\r\n"
"  bench    experiments: timing, distribution, DLL load time + export files\r\n"
"  all      info + verify + bench\r\n"
"\r\n"
"Options:\r\n"
"  --student-id N     STUDENT_ID (default 113)\r\n"
"  --seed N           data seed (default 1000 + STUDENT_ID*97 = 11961)\r\n"
"  --sizes A,B,C      array sizes for experiments (default 100,1000,10000)\r\n"
"  --size N           array size for --mode array (default 1000)\r\n"
"  --input FILE       text file with numbers (array mode)\r\n"
"  --runs N           runs per configuration (default 3)\r\n"
"  --reps N           array calls per timed run (default 1000)\r\n"
"  --reps-scalar N    scalar calls per timed run (default 1000000)\r\n"
"  --dist-runs N      batches for the distribution graph (default 30)\r\n"
"  --load-iters N     DLL load time measurements (default 20)\r\n"
"  --out DIR          output directory (default data\\results)\r\n"
"  --run-id ID        RUN_ID (default: timestamp YYYYMMDD_HHMMSS)\r\n"
"  --format F         csv | json | both (default both)\r\n"
"  --no-export-data   do not write generated datasets to files\r\n"
"  --a X --b Y        operands for --mode calc\r\n"
"  -h, --help         this text\r\n"
"\r\n"
"Exit codes: 0 ok, 1 verification failed, 2 bad parameters, 3 system/runtime error.\r\n";
}
