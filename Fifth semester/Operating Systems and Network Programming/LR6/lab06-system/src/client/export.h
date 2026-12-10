/* export.h - writing of experiment results (CSV / JSON / datasets). */
#ifndef EXPORT_H
#define EXPORT_H
#include "config.h"
#include "experiments.h"
#include "winutil.h"

struct RunMeta {
    std::string modulePath;
    std::string moduleBase;
    unsigned dllVersion = 0;
    double startupMs = 0;
    unsigned long long qpcFreq = 0;
    unsigned cpuCount = 0;
    unsigned cpuArch = 0;
    unsigned long long physMemMB = 0;
    std::string startedAt;
};

/* Writes all enabled files into runDir. Returns false if some file failed. */
bool ExportResults(wu::Logger &log, const Config &cfg, const BenchData &d,
                   const RunMeta &meta, const std::wstring &runDir);
#endif
