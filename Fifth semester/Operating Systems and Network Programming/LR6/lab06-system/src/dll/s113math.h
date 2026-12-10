/*
 * s113math.h - public interface of the math DLL (Lab 06, variant 27).
 * Project: S113MathLab, library: s113math.dll, STUDENT_ID = 113.
 *
 * The same header is used by the DLL (S113_BUILD_DLL defined -> dllexport)
 * and by clients (dllimport, implicit linking through the import library).
 * Calling convention: cdecl, plain C names (no mangling).
 */
#ifndef S113MATH_H
#define S113MATH_H

#include <stddef.h>

#if defined(_WIN32)
#  if defined(S113_BUILD_DLL)
#    define S113_API __declspec(dllexport)
#  else
#    define S113_API __declspec(dllimport)
#  endif
#else
#  define S113_API
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* Status codes returned by array functions. */
#define S113_OK               0
#define S113_ERR_NULL_POINTER 1   /* data or result pointer is NULL        */
#define S113_ERR_EMPTY_ARRAY  2   /* count == 0                            */
#define S113_ERR_NAN          3   /* NaN found in data / produced result   */

/* Scalar operations. */
S113_API double S113_Add(double a, double b);
S113_API double S113_Sub(double a, double b);
S113_API double S113_Mul(double a, double b);

/* Array operations. Result is written to *result only on S113_OK. */
S113_API int S113_Mean(const double *data, size_t count, double *result);
S113_API int S113_Max (const double *data, size_t count, double *result);

/* Service functions. */
S113_API unsigned int S113_GetVersion(void);          /* (major << 16) | minor */
S113_API const char  *S113_ErrorText(int code);       /* static string         */

#ifdef __cplusplus
}
#endif
#endif /* S113MATH_H */
