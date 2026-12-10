/* s113math.cpp - implementation of the math DLL (Lab 06, variant 27). */
#define S113_BUILD_DLL
#include "s113math.h"
#include <cmath>

#if defined(_WIN32)
#include <windows.h>
/* DllMain does nothing but is kept to show the loader entry point. */
BOOL WINAPI DllMain(HINSTANCE, DWORD, LPVOID) { return TRUE; }
#endif

extern "C" {

double S113_Add(double a, double b) { return a + b; }
double S113_Sub(double a, double b) { return a - b; }
double S113_Mul(double a, double b) { return a * b; }

/* Neumaier compensated summation: more accurate than a naive loop. */
int S113_Mean(const double *data, size_t count, double *result)
{
    if (data == NULL || result == NULL) return S113_ERR_NULL_POINTER;
    if (count == 0)                     return S113_ERR_EMPTY_ARRAY;

    double sum = 0.0, comp = 0.0;
    for (size_t i = 0; i < count; ++i) {
        double x = data[i];
        double t = sum + x;
        if (std::fabs(sum) >= std::fabs(x)) comp += (sum - t) + x;
        else                                comp += (x - t) + sum;
        sum = t;
    }
    /* with +-inf the compensation term becomes NaN: use the plain sum then */
    double total = std::isfinite(sum) ? (sum + comp) : sum;
    double mean = total / (double)count;
    if (std::isnan(mean)) return S113_ERR_NAN;
    *result = mean;
    return S113_OK;
}

int S113_Max(const double *data, size_t count, double *result)
{
    if (data == NULL || result == NULL) return S113_ERR_NULL_POINTER;
    if (count == 0)                     return S113_ERR_EMPTY_ARRAY;

    double m = data[0];
    if (m != m) return S113_ERR_NAN;
    for (size_t i = 1; i < count; ++i) {
        double x = data[i];
        if (x != x) return S113_ERR_NAN;
        if (x > m) m = x;
    }
    *result = m;
    return S113_OK;
}

unsigned int S113_GetVersion(void) { return (1u << 16) | 0u; }

const char *S113_ErrorText(int code)
{
    switch (code) {
    case S113_OK:               return "OK";
    case S113_ERR_NULL_POINTER: return "null pointer argument";
    case S113_ERR_EMPTY_ARRAY:  return "empty array";
    case S113_ERR_NAN:          return "NaN in data or result";
    default:                    return "unknown error code";
    }
}

} /* extern "C" */
