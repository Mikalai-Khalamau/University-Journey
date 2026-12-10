/* config.h - command line parameters of s113_client. */
#ifndef CONFIG_H
#define CONFIG_H
#include <string>
#include <vector>
#include <cstdint>
#include <cstddef>

struct Config {
    std::wstring mode = L"menu";      /* menu|info|calc|array|verify|bench|all */
    int      studentId  = 113;
    uint64_t seed       = 0;           /* default: 1000 + STUDENT_ID * 97 */
    bool     seedSet    = false;
    std::vector<size_t> sizes = {100, 1000, 10000};
    int      runs       = 3;           /* repetitions of each configuration */
    long long reps      = 1000;        /* array calls per timed run         */
    long long repsScalar = 1000000;    /* scalar calls per timed run        */
    int      distRuns   = 30;          /* batches for distribution graph    */
    int      loadIters  = 20;          /* DLL load-time measurements        */
    std::wstring outDir = L"data\\results";
    std::wstring runId;                /* default: timestamp                */
    std::wstring format = L"both";     /* csv|json|both                     */
    std::wstring inputFile;            /* optional dataset file (array mode)*/
    size_t   size       = 1000;        /* array mode: number of elements    */
    double   a = 2.5, b = -1.25;       /* calc mode operands                */
    bool     exportData = true;
    bool     help       = false;
};

/* Returns false and fills err (UTF-8) on an invalid parameter. */
bool ParseArgs(int argc, wchar_t **argv, Config &cfg, std::string &err);
std::string UsageText();
#endif
