#include "experiments.h"
#include "prng.h"
#include "../dll/s113math.h"      /* implicit linking: import library s113math.lib */
#include <algorithm>
#include <cmath>
#include <limits>
#include <map>

static volatile double g_sink = 0.0;   /* keeps the compiler from dropping calls */

typedef int (*ArrayFn)(const double *, size_t, double *);

double RefMean(const std::vector<double> &v)
{
    long double s = 0.0L;            /* plain summation in extended precision */
    for (size_t i = 0; i < v.size(); ++i) s += v[i];
    return (double)(s / (long double)v.size());
}

double RefMax(const std::vector<double> &v)
{
    return *std::max_element(v.begin(), v.end());
}

/* ------------------------------------------------------------------ */
/* Verification                                                        */
/* ------------------------------------------------------------------ */
namespace {
struct Checker {
    wu::Logger &log;
    int total, failed;
    explicit Checker(wu::Logger &l) : log(l), total(0), failed(0) {}
    void Check(const char *name, bool cond, const std::string &detail)
    {
        ++total;
        if (!cond) ++failed;
        log.Log("VERIFY", "name=%s status=%s %s", name, cond ? "PASS" : "FAIL",
                detail.c_str());
    }
};

bool Close(double a, double b)
{
    if (a == b) return true;                       /* also inf == inf */
    return std::fabs(a - b) <= 1e-9 + 1e-12 * std::fabs(b);
}
} // namespace

bool RunVerify(wu::Logger &log, const Config &cfg, int &total, int &failed)
{
    Checker c(log);
    log.Log("VERIFY_BEGIN", "seed=%llu sizes=%llu", (unsigned long long)cfg.seed,
            (unsigned long long)cfg.sizes.size());

    /* scalar functions against built-in operators (exact IEEE results) */
    const double pairs[][2] = {{0, 0},     {1.5, 2.25}, {-3, 7},   {0.1, 0.2},
                               {1e308, 1e308}, {1e-300, 1e-300}, {-8.5, -0.5}};
    for (size_t i = 0; i < sizeof(pairs) / sizeof(pairs[0]); ++i) {
        double a = pairs[i][0], b = pairs[i][1];
        std::string d = wu::Format("a=%.17g b=%.17g", a, b);
        c.Check("Add", S113_Add(a, b) == a + b, d);
        c.Check("Sub", S113_Sub(a, b) == a - b, d);
        c.Check("Mul", S113_Mul(a, b) == a * b, d);
    }

    /* known answer */
    {
        const double v[] = {1, 2, 3, 4, 5};
        double m = 0, x = 0;
        int s1 = S113_Mean(v, 5, &m), s2 = S113_Max(v, 5, &x);
        c.Check("Mean_known", s1 == S113_OK && m == 3.0, wu::Format("mean=%.17g", m));
        c.Check("Max_known", s2 == S113_OK && x == 5.0, wu::Format("max=%.17g", x));
    }
    /* single element / negatives / equal values */
    {
        const double one[] = {-7.5};
        const double neg[] = {-9, -3, -5};
        const double eq[]  = {2, 2, 2, 2};
        double m = 0, x = 0;
        S113_Mean(one, 1, &m); S113_Max(one, 1, &x);
        c.Check("single_element", m == -7.5 && x == -7.5, "n=1");
        S113_Max(neg, 3, &x);
        c.Check("max_all_negative", x == -3.0, wu::Format("max=%.17g", x));
        S113_Mean(eq, 4, &m); S113_Max(eq, 4, &x);
        c.Check("equal_values", m == 2.0 && x == 2.0, "n=4");
    }

    /* random arrays: sizes from the configuration */
    for (size_t k = 0; k < cfg.sizes.size(); ++k) {
        size_t n = cfg.sizes[k];
        std::vector<double> v = MakeDataset(cfg.seed, n);
        double m = 0, x = 0;
        int s1 = S113_Mean(v.data(), n, &m);
        int s2 = S113_Max(v.data(), n, &x);
        double rm = RefMean(v), rx = RefMax(v);
        std::string d = wu::Format("n=%llu dll_mean=%.17g ref_mean=%.17g dll_max=%.17g ref_max=%.17g",
                                   (unsigned long long)n, m, rm, x, rx);
        c.Check("Mean_random", s1 == S113_OK && Close(m, rm), d);
        c.Check("Max_random", s2 == S113_OK && x == rx, d);
    }

    /* error handling of the DLL */
    {
        const double v[] = {1, 2, 3};
        double r = 123.0;
        c.Check("Mean_null_data", S113_Mean(NULL, 3, &r) == S113_ERR_NULL_POINTER, "");
        c.Check("Max_null_data",  S113_Max(NULL, 3, &r)  == S113_ERR_NULL_POINTER, "");
        c.Check("Mean_null_result", S113_Mean(v, 3, NULL) == S113_ERR_NULL_POINTER, "");
        c.Check("Max_null_result",  S113_Max(v, 3, NULL)  == S113_ERR_NULL_POINTER, "");
        c.Check("Mean_empty", S113_Mean(v, 0, &r) == S113_ERR_EMPTY_ARRAY, "");
        c.Check("Max_empty",  S113_Max(v, 0, &r)  == S113_ERR_EMPTY_ARRAY, "");
        c.Check("result_untouched_on_error", r == 123.0, "result must not change");
        const double nanv[] = {1.0, std::numeric_limits<double>::quiet_NaN(), 3.0};
        c.Check("Max_nan",  S113_Max(nanv, 3, &r)  == S113_ERR_NAN, "");
        c.Check("Mean_nan", S113_Mean(nanv, 3, &r) == S113_ERR_NAN, "");
        c.Check("ErrorText", std::string(S113_ErrorText(S113_ERR_EMPTY_ARRAY)) == "empty array", "");
        c.Check("Version", S113_GetVersion() == ((1u << 16) | 0u),
                wu::Format("version=0x%08X", S113_GetVersion()));
    }

    total = c.total;
    failed = c.failed;
    log.Log("VERIFY_END", "total=%d passed=%d failed=%d", c.total, c.total - c.failed, c.failed);
    return true;
}

/* ------------------------------------------------------------------ */
/* Benchmarks                                                          */
/* ------------------------------------------------------------------ */
static double TimeArrayBatch(ArrayFn fn, const double *d, size_t n, long long reps,
                             double &last, int &status)
{
    double r = 0.0, acc = 0.0;
    status = S113_OK;
    long long t0 = wu::Timer::Now();
    for (long long i = 0; i < reps; ++i) {
        int s = fn(d, n, &r);
        if (s != S113_OK) status = s;
        acc += r;
    }
    long long t1 = wu::Timer::Now();
    g_sink = acc;
    last = r;
    return (double)(t1 - t0);
}

enum ScalarKind { K_ADD, K_SUB, K_MUL };

static double ScalarStep(ScalarKind k, double x, long long i, bool useDll)
{
    static const double fac[2] = {1.0000001, 0.9999999};
    switch (k) {
    case K_ADD: return useDll ? S113_Add(x, 0.5)  : x + 0.5;
    case K_SUB: return useDll ? S113_Sub(x, 0.25) : x - 0.25;
    default:    return useDll ? S113_Mul(x, fac[i & 1]) : x * fac[i & 1];
    }
}

static double TimeScalarBatch(ScalarKind k, long long reps, double &last)
{
    double x = 1.0;
    long long t0 = wu::Timer::Now();
    for (long long i = 0; i < reps; ++i) x = ScalarStep(k, x, i, true);
    long long t1 = wu::Timer::Now();
    g_sink = x;
    last = x;
    return (double)(t1 - t0);
}

static double ScalarExpected(ScalarKind k, long long reps)
{
    double x = 1.0;
    for (long long i = 0; i < reps; ++i) x = ScalarStep(k, x, i, false);
    return x;
}

static bool MeasureLoadTime(wu::Logger &log, const Config &cfg, BenchData &out)
{
    if (cfg.loadIters <= 0) return true;

    wchar_t modPath[MAX_PATH];
    HMODULE self = GetModuleHandleW(L"s113math.dll");
    if (self == NULL) {
        log.Err("find loaded s113math.dll", "GetModuleHandleW", GetLastError());
        return false;
    }
    DWORD n = GetModuleFileNameW(self, modPath, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        log.Err("get path of s113math.dll", "GetModuleFileNameW", GetLastError());
        return false;
    }
    wchar_t tmpDir[MAX_PATH];
    DWORD tn = GetTempPathW(MAX_PATH, tmpDir);
    if (tn == 0 || tn >= MAX_PATH) {
        log.Err("get temp directory", "GetTempPathW", GetLastError());
        return false;
    }

    bool allOk = true;
    for (int i = 0; i < cfg.loadIters; ++i) {
        /* a fresh file name each time, so the loader really maps a new image */
        std::wstring copy = std::wstring(tmpDir) + L"s113math_lt_" +
                            std::to_wstring((unsigned long)GetCurrentProcessId()) + L"_" +
                            std::to_wstring(i) + L".dll";
        if (!CopyFileW(modPath, copy.c_str(), FALSE)) {
            log.Err("copy DLL for load-time test", "CopyFileW", GetLastError());
            allOk = false;
            break;
        }
        long long t0 = wu::Timer::Now();
        HMODULE h = LoadLibraryExW(copy.c_str(), NULL, 0);
        long long t1 = wu::Timer::Now();
        if (h == NULL) {
            log.Err("load DLL copy", "LoadLibraryExW", GetLastError());
            DeleteFileW(copy.c_str());
            allOk = false;
            break;
        }
        long long t2 = wu::Timer::Now();
        BOOL freed = FreeLibrary(h);
        long long t3 = wu::Timer::Now();
        if (!freed) {
            log.Err("unload DLL copy", "FreeLibrary", GetLastError());
            allOk = false;
        }
        if (!DeleteFileW(copy.c_str()))
            log.Err("delete DLL copy", "DeleteFileW", GetLastError());
        (void)t2;
        out.loadMs.push_back(wu::Timer::ToMs(t1 - t0));
        out.unloadMs.push_back(wu::Timer::ToMs(t3 - t2));
    }
    if (!out.loadMs.empty()) {
        double s = 0;
        for (size_t i = 0; i < out.loadMs.size(); ++i) s += out.loadMs[i];
        log.Log("DLL_LOADTIME", "iterations=%llu avg_ms=%.4f status=%s",
                (unsigned long long)out.loadMs.size(), s / out.loadMs.size(),
                allOk ? "OK" : "PARTIAL");
    }
    return allOk;
}

bool RunBench(wu::Logger &log, const Config &cfg, BenchData &out)
{
    log.Log("BENCH_BEGIN", "sizes=%llu runs=%d reps=%lld reps_scalar=%lld dist_runs=%d seed=%llu",
            (unsigned long long)cfg.sizes.size(), cfg.runs, cfg.reps, cfg.repsScalar,
            cfg.distRuns, (unsigned long long)cfg.seed);

    /* ---- scalar functions ---- */
    struct { ScalarKind k; const char *name; } sc[] = {
        {K_ADD, "S113_Add"}, {K_SUB, "S113_Sub"}, {K_MUL, "S113_Mul"}};
    for (size_t f = 0; f < 3; ++f) {
        double last = 0;
        TimeScalarBatch(sc[f].k, cfg.repsScalar / 10 + 1, last);          /* warm-up */
        double expected = ScalarExpected(sc[f].k, cfg.repsScalar);
        for (int r = 1; r <= cfg.runs; ++r) {
            double ticks = TimeScalarBatch(sc[f].k, cfg.repsScalar, last);
            BenchRow row;
            row.func = sc[f].name; row.size = 0; row.run = r; row.reps = cfg.repsScalar;
            row.totalMs = wu::Timer::ToMs((long long)ticks);
            row.perCallUs = row.totalMs * 1000.0 / (double)cfg.repsScalar;
            row.nsPerElem = 0.0;
            row.result = last; row.expected = expected; row.ok = (last == expected);
            if (!row.ok) ++out.failedChecks;
            out.rows.push_back(row);
            log.Log("BENCH", "func=%s run=%d reps=%lld total_ms=%.4f per_call_ns=%.2f status=%s",
                    row.func.c_str(), r, cfg.repsScalar, row.totalMs,
                    row.perCallUs * 1000.0, row.ok ? "OK" : "MISMATCH");
        }
    }

    /* ---- array functions ---- */
    struct { ArrayFn fn; const char *name; bool isMean; } af[] = {
        {&S113_Mean, "S113_Mean", true}, {&S113_Max, "S113_Max", false}};

    for (size_t k = 0; k < cfg.sizes.size(); ++k) {
        size_t n = cfg.sizes[k];
        std::vector<double> data = MakeDataset(cfg.seed, n);
        out.datasets.push_back(std::make_pair(n, data));
        log.Log("DATA_GEN", "n=%llu seed=%llu", (unsigned long long)n,
                (unsigned long long)cfg.seed);

        for (size_t f = 0; f < 2; ++f) {
            double expected = af[f].isMean ? RefMean(data) : RefMax(data);
            double last = 0;
            int status = S113_OK;
            TimeArrayBatch(af[f].fn, data.data(), n, cfg.reps / 10 + 1, last, status); /* warm-up */

            for (int r = 1; r <= cfg.runs; ++r) {
                double ticks = TimeArrayBatch(af[f].fn, data.data(), n, cfg.reps, last, status);
                BenchRow row;
                row.func = af[f].name; row.size = n; row.run = r; row.reps = cfg.reps;
                row.totalMs = wu::Timer::ToMs((long long)ticks);
                row.perCallUs = row.totalMs * 1000.0 / (double)cfg.reps;
                row.nsPerElem = row.perCallUs * 1000.0 / (double)n;
                row.result = last; row.expected = expected;
                bool good = (status == S113_OK);
                if (good) good = af[f].isMean ? (std::fabs(last - expected) <= 1e-9 + 1e-12 * std::fabs(expected))
                                              : (last == expected);
                row.ok = good;
                if (!good) ++out.failedChecks;
                out.rows.push_back(row);
                log.Log("BENCH", "func=%s n=%llu run=%d reps=%lld total_ms=%.4f per_call_us=%.4f status=%s",
                        row.func.c_str(), (unsigned long long)n, r, cfg.reps, row.totalMs,
                        row.perCallUs, good ? "OK" : "MISMATCH");
            }

            /* distribution: many short batches */
            for (int b = 1; b <= cfg.distRuns; ++b) {
                double ticks = TimeArrayBatch(af[f].fn, data.data(), n, cfg.reps, last, status);
                DistRow d;
                d.func = af[f].name; d.size = n; d.batch = b; d.reps = cfg.reps;
                d.perCallNs = wu::Timer::ToNs((long long)ticks) / (double)cfg.reps;
                out.dist.push_back(d);
            }
            if (cfg.distRuns > 0)
                log.Log("DIST", "func=%s n=%llu batches=%d", af[f].name,
                        (unsigned long long)n, cfg.distRuns);
        }
    }

    bool loadOk = MeasureLoadTime(log, cfg, out);
    BuildSummary(out);
    log.Log("BENCH_END", "rows=%llu dist_rows=%llu failed_checks=%d status=%s",
            (unsigned long long)out.rows.size(), (unsigned long long)out.dist.size(),
            out.failedChecks, loadOk ? "OK" : "PARTIAL");
    return loadOk;
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */
void BuildSummary(BenchData &d)
{
    d.summary.clear();
    for (size_t i = 0; i < d.rows.size(); ++i) {
        const BenchRow &r = d.rows[i];
        SummaryRow *s = NULL;
        for (size_t j = 0; j < d.summary.size(); ++j)
            if (d.summary[j].func == r.func && d.summary[j].size == r.size) { s = &d.summary[j]; break; }
        if (!s) {
            SummaryRow n;
            n.func = r.func; n.size = r.size;
            n.avgMs = n.minMs = n.maxMs = n.stdevMs = n.avgPerCallUs = n.avgNsPerElem = 0;
            d.summary.push_back(n);
            s = &d.summary.back();
        }
        s->runsMs.push_back(r.totalMs);
        s->avgPerCallUs += r.perCallUs;
        s->avgNsPerElem += r.nsPerElem;
    }
    for (size_t j = 0; j < d.summary.size(); ++j) {
        SummaryRow &s = d.summary[j];
        double k = (double)s.runsMs.size();
        double sum = 0;
        s.minMs = s.maxMs = s.runsMs[0];
        for (size_t i = 0; i < s.runsMs.size(); ++i) {
            sum += s.runsMs[i];
            s.minMs = std::min(s.minMs, s.runsMs[i]);
            s.maxMs = std::max(s.maxMs, s.runsMs[i]);
        }
        s.avgMs = sum / k;
        double var = 0;
        for (size_t i = 0; i < s.runsMs.size(); ++i) var += (s.runsMs[i] - s.avgMs) * (s.runsMs[i] - s.avgMs);
        s.stdevMs = (k > 1) ? std::sqrt(var / (k - 1)) : 0.0;
        s.avgPerCallUs /= k;
        s.avgNsPerElem /= k;
    }
}

void PrintSummary(wu::Logger &log, const Config &cfg, const BenchData &d)
{
    std::string t;
    t += "\r\n=== Results (time of " + wu::Format("%lld", cfg.reps) +
         " array calls / " + wu::Format("%lld", cfg.repsScalar) + " scalar calls per run, ms) ===\r\n";
    t += wu::Format("%-4s %-10s %8s", "Cfg", "Function", "n");
    for (int r = 1; r <= cfg.runs; ++r) t += wu::Format(" %10s", wu::Format("Run%d,ms", r).c_str());
    t += wu::Format(" %10s %12s\r\n", "Avg,ms", "per call");
    const char *letters[] = {"A", "B", "C", "D", "E", "F", "G", "H"};
    for (size_t j = 0; j < d.summary.size(); ++j) {
        const SummaryRow &s = d.summary[j];
        size_t cfgIdx = 0;
        for (size_t q = 0; q < cfg.sizes.size(); ++q) if (cfg.sizes[q] == s.size) cfgIdx = q;
        t += wu::Format("%-4s %-10s %8llu", s.size ? letters[cfgIdx % 8] : "-", s.func.c_str(),
                        (unsigned long long)s.size);
        for (size_t r = 0; r < s.runsMs.size(); ++r) t += wu::Format(" %10.4f", s.runsMs[r]);
        t += wu::Format(" %10.4f %9.3f us\r\n", s.avgMs, s.avgPerCallUs);
    }
    log.Out(t);
}
