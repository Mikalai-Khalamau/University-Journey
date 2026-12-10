/*
 * test_s113math - unit tests of s113math.dll (implicit linking).
 * Exit code 0: all tests passed, 1: some tests failed.
 */
#include "../src/dll/s113math.h"
#include "../src/common/prng.h"
#include <cmath>
#include <string>
#include <cstdio>
#include <limits>
#include <vector>
#include <algorithm>

static int g_total = 0, g_failed = 0;

#define CHECK(cond, name) do { ++g_total; if (!(cond)) { ++g_failed; \
    std::printf("[FAIL] %s  (%s:%d)\n", name, __FILE__, __LINE__); } \
    else std::printf("[ ok ] %s\n", name); } while (0)

static bool Near(double a, double b, double tol) { return std::fabs(a - b) <= tol; }

int main()
{
    const double inf = std::numeric_limits<double>::infinity();
    const double nan = std::numeric_limits<double>::quiet_NaN();

    /* ---- scalar functions: 1000 pseudo-random pairs, exact equality ---- */
    {
        SplitMix64 g(11961);
        bool ok = true;
        for (int i = 0; i < 1000; ++i) {
            double a = -1e6 + 2e6 * g.unit(), b = -1e6 + 2e6 * g.unit();
            if (S113_Add(a, b) != a + b || S113_Sub(a, b) != a - b || S113_Mul(a, b) != a * b) ok = false;
        }
        CHECK(ok, "scalar Add/Sub/Mul on 1000 random pairs");
    }
    CHECK(S113_Add(0.1, 0.2) == 0.1 + 0.2, "Add(0.1, 0.2) matches IEEE sum");
    CHECK(S113_Sub(5, 5) == 0.0, "Sub(5,5) == 0");
    CHECK(S113_Mul(-3, 4) == -12.0, "Mul(-3,4) == -12");
    CHECK(S113_Mul(inf, 0.0) != S113_Mul(inf, 0.0), "Mul(inf,0) is NaN");
    CHECK(S113_Add(inf, 1.0) == inf, "Add(inf,1) == inf");

    /* ---- arrays: required experiment sizes ---- */
    const size_t sizes[] = {100, 1000, 10000};
    for (size_t k = 0; k < 3; ++k) {
        for (int seedShift = 0; seedShift < 3; ++seedShift) {
            size_t n = sizes[k];
            std::vector<double> v = MakeDataset(11961 + seedShift, n);
            long double s = 0;
            for (size_t i = 0; i < n; ++i) s += v[i];
            double refMean = (double)(s / (long double)n);
            double refMax = *std::max_element(v.begin(), v.end());
            double m = 0, x = 0;
            char name[96];
            std::snprintf(name, sizeof(name), "n=%llu seed=%d Mean", (unsigned long long)n, 11961 + seedShift);
            CHECK(S113_Mean(v.data(), n, &m) == S113_OK && Near(m, refMean, 1e-9), name);
            std::snprintf(name, sizeof(name), "n=%llu seed=%d Max", (unsigned long long)n, 11961 + seedShift);
            CHECK(S113_Max(v.data(), n, &x) == S113_OK && x == refMax, name);
        }
    }

    /* ---- known answers ---- */
    {
        const double v[] = {4, 8, 15, 16, 23, 42};
        double m = 0, x = 0;
        CHECK(S113_Mean(v, 6, &m) == S113_OK && m == 18.0, "Mean{4,8,15,16,23,42} == 18");
        CHECK(S113_Max(v, 6, &x) == S113_OK && x == 42.0, "Max{4,8,15,16,23,42} == 42");
    }
    {
        const double v[] = {-5};
        double m = 0, x = 0;
        CHECK(S113_Mean(v, 1, &m) == S113_OK && m == -5.0 && S113_Max(v, 1, &x) == S113_OK && x == -5.0,
              "single element");
    }
    {
        const double v[] = {-9, -3, -5};
        double x = 0;
        CHECK(S113_Max(v, 3, &x) == S113_OK && x == -3.0, "Max of negatives");
    }
    {   /* compensated summation: naive double summation would give 0 here */
        const double v[] = {1e16, 1.0, -1e16};
        double m = 0;
        CHECK(S113_Mean(v, 3, &m) == S113_OK && Near(m, 1.0 / 3.0, 1e-15), "Mean precision (Neumaier)");
    }
    {
        const double v[] = {1.0, inf, 3.0};
        double m = 0, x = 0;
        CHECK(S113_Max(v, 3, &x) == S113_OK && x == inf, "Max with +inf");
        CHECK(S113_Mean(v, 3, &m) == S113_OK && m == inf, "Mean with +inf");
        const double w[] = {inf, -inf};
        CHECK(S113_Mean(w, 2, &m) == S113_ERR_NAN, "Mean{inf,-inf} -> NaN error");
    }

    /* ---- error handling ---- */
    {
        const double v[] = {1, 2, 3};
        double r = 77.0;
        CHECK(S113_Mean(NULL, 3, &r) == S113_ERR_NULL_POINTER, "Mean(NULL data)");
        CHECK(S113_Max(NULL, 3, &r) == S113_ERR_NULL_POINTER, "Max(NULL data)");
        CHECK(S113_Mean(v, 3, NULL) == S113_ERR_NULL_POINTER, "Mean(NULL result)");
        CHECK(S113_Max(v, 3, NULL) == S113_ERR_NULL_POINTER, "Max(NULL result)");
        CHECK(S113_Mean(v, 0, &r) == S113_ERR_EMPTY_ARRAY, "Mean(count 0)");
        CHECK(S113_Max(v, 0, &r) == S113_ERR_EMPTY_ARRAY, "Max(count 0)");
        const double nv[] = {1, nan, 3};
        CHECK(S113_Max(nv, 3, &r) == S113_ERR_NAN, "Max with NaN");
        CHECK(S113_Mean(nv, 3, &r) == S113_ERR_NAN, "Mean with NaN");
        const double nf[] = {nan, 1};
        CHECK(S113_Max(nf, 2, &r) == S113_ERR_NAN, "Max with NaN at index 0");
        CHECK(r == 77.0, "result untouched after errors");
    }
    CHECK(std::string(S113_ErrorText(S113_OK)) == "OK", "ErrorText(OK)");
    CHECK(std::string(S113_ErrorText(S113_ERR_NULL_POINTER)) == "null pointer argument", "ErrorText(NULL)");
    CHECK(std::string(S113_ErrorText(999)) == "unknown error code", "ErrorText(unknown)");
    CHECK(S113_GetVersion() == 0x00010000u, "GetVersion == 1.0");

    std::printf("\n%d tests, %d passed, %d failed\n", g_total, g_total - g_failed, g_failed);
    return g_failed == 0 ? 0 : 1;
}
