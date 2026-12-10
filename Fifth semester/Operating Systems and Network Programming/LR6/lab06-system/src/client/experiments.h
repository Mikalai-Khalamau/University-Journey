/* experiments.h - verification and measurements of s113math.dll. */
#ifndef EXPERIMENTS_H
#define EXPERIMENTS_H
#include "config.h"
#include "winutil.h"
#include <vector>
#include <string>
#include <utility>

struct BenchRow {            /* one timed run of one configuration */
    std::string func;        /* S113_Add ... S113_Max              */
    size_t size;             /* 0 for scalar functions             */
    int run;                 /* 1..runs                            */
    long long reps;          /* calls inside the timed run         */
    double totalMs;          /* QueryPerformanceCounter, ms        */
    double perCallUs;
    double nsPerElem;        /* 0 for scalar functions             */
    double result;           /* last result returned by the DLL    */
    double expected;         /* independent reference              */
    bool   ok;
};

struct DistRow {             /* one batch for the distribution graph */
    std::string func;
    size_t size;
    int batch;
    long long reps;
    double perCallNs;
};

struct SummaryRow {
    std::string func;
    size_t size;
    std::vector<double> runsMs;
    double avgMs, minMs, maxMs, stdevMs, avgPerCallUs, avgNsPerElem;
};

struct BenchData {
    std::vector<BenchRow> rows;
    std::vector<DistRow>  dist;
    std::vector<double>   loadMs;          /* LoadLibraryEx time, ms     */
    std::vector<double>   unloadMs;        /* FreeLibrary time, ms       */
    std::vector<std::pair<size_t, std::vector<double> > > datasets;
    std::vector<SummaryRow> summary;
    int    failedChecks = 0;
    double startupMs = 0.0;               /* process creation -> main()  */
};

/* Correctness checks. Returns number of failed checks via failed. */
bool RunVerify(wu::Logger &log, const Config &cfg, int &total, int &failed);

/* Timing experiments. Returns false on a system error. */
bool RunBench(wu::Logger &log, const Config &cfg, BenchData &out);

void BuildSummary(BenchData &d);
void PrintSummary(wu::Logger &log, const Config &cfg, const BenchData &d);

/* Independent reference implementations (no DLL). */
double RefMean(const std::vector<double> &v);
double RefMax(const std::vector<double> &v);
#endif
