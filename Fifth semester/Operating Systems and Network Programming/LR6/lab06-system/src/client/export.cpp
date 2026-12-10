#include "export.h"
#include <cmath>

static std::string Num(double v)
{
    if (std::isnan(v) || std::isinf(v)) return "nan";
    return wu::Format("%.17g", v);
}
static std::string JNum(double v)
{
    if (std::isnan(v) || std::isinf(v)) return "null";
    return wu::Format("%.17g", v);
}
static std::string JStr(const std::string &s)
{
    std::string o = "\"";
    for (size_t i = 0; i < s.size(); ++i) {
        unsigned char c = (unsigned char)s[i];
        if (c == '"' || c == '\\') { o += '\\'; o += (char)c; }
        else if (c == '\n') o += "\\n";
        else if (c == '\r') o += "\\r";
        else if (c == '\t') o += "\\t";
        else if (c < 0x20) o += wu::Format("\\u%04x", c);
        else o += (char)c;
    }
    return o + "\"";
}

static bool Save(wu::Logger &log, const std::wstring &path, const std::string &content,
                 const char *what)
{
    DWORD err = 0;
    if (!wu::WriteTextFile(path, content, &err)) {
        log.Err((std::string("export ") + what).c_str(), "CreateFileW/WriteFile", err,
                ("file=" + wu::ToUtf8(path)).c_str());
        return false;
    }
    log.Log("EXPORT", "what=%s file=%s bytes=%llu status=OK", what, wu::ToUtf8(path).c_str(),
            (unsigned long long)content.size());
    return true;
}

bool ExportResults(wu::Logger &log, const Config &cfg, const BenchData &d,
                   const RunMeta &m, const std::wstring &runDir)
{
    bool ok = true;
    bool csv = (cfg.format == L"csv" || cfg.format == L"both");
    bool json = (cfg.format == L"json" || cfg.format == L"both");
    std::wstring p = runDir + L"\\";

    if (csv) {
        std::string s = "function,size,run,reps,total_ms,per_call_us,ns_per_elem,result,expected,ok\n";
        for (size_t i = 0; i < d.rows.size(); ++i) {
            const BenchRow &r = d.rows[i];
            s += wu::Format("%s,%llu,%d,%lld,%s,%s,%s,%s,%s,%d\n", r.func.c_str(),
                            (unsigned long long)r.size, r.run, r.reps, Num(r.totalMs).c_str(),
                            Num(r.perCallUs).c_str(),
                            r.size ? Num(r.nsPerElem).c_str() : "", Num(r.result).c_str(),
                            Num(r.expected).c_str(), r.ok ? 1 : 0);
        }
        ok &= Save(log, p + L"results_raw.csv", s, "results_raw.csv");

        s = "function,size";
        for (int r = 1; r <= cfg.runs; ++r) s += wu::Format(",run%d_ms", r);
        s += ",avg_ms,min_ms,max_ms,stdev_ms,avg_per_call_us,avg_ns_per_elem\n";
        for (size_t i = 0; i < d.summary.size(); ++i) {
            const SummaryRow &q = d.summary[i];
            s += wu::Format("%s,%llu", q.func.c_str(), (unsigned long long)q.size);
            for (size_t r = 0; r < q.runsMs.size(); ++r) s += "," + Num(q.runsMs[r]);
            s += wu::Format(",%s,%s,%s,%s,%s,%s\n", Num(q.avgMs).c_str(), Num(q.minMs).c_str(),
                            Num(q.maxMs).c_str(), Num(q.stdevMs).c_str(),
                            Num(q.avgPerCallUs).c_str(),
                            q.size ? Num(q.avgNsPerElem).c_str() : "");
        }
        ok &= Save(log, p + L"summary.csv", s, "summary.csv");

        s = "function,size,batch,reps,per_call_ns\n";
        for (size_t i = 0; i < d.dist.size(); ++i) {
            const DistRow &r = d.dist[i];
            s += wu::Format("%s,%llu,%d,%lld,%s\n", r.func.c_str(), (unsigned long long)r.size,
                            r.batch, r.reps, Num(r.perCallNs).c_str());
        }
        ok &= Save(log, p + L"distribution.csv", s, "distribution.csv");

        s = "iteration,load_ms,unload_ms\n";
        for (size_t i = 0; i < d.loadMs.size(); ++i)
            s += wu::Format("%llu,%s,%s\n", (unsigned long long)(i + 1), Num(d.loadMs[i]).c_str(),
                            Num(d.unloadMs[i]).c_str());
        ok &= Save(log, p + L"loadtime.csv", s, "loadtime.csv");
    }

    /* meta.json is always written: scripts read it */
    {
        std::string s = "{\n";
        s += "  \"project\": \"S113MathLab\",\n  \"library\": \"s113math.dll\",\n";
        s += wu::Format("  \"student_id\": %d,\n  \"seed\": %llu,\n", cfg.studentId,
                        (unsigned long long)cfg.seed);
        s += "  \"run_id\": " + JStr(wu::ToUtf8(cfg.runId)) + ",\n";
        s += "  \"started_at\": " + JStr(m.startedAt) + ",\n";
        s += "  \"sizes\": [";
        for (size_t i = 0; i < cfg.sizes.size(); ++i)
            s += wu::Format("%s%llu", i ? ", " : "", (unsigned long long)cfg.sizes[i]);
        s += "],\n";
        s += wu::Format("  \"runs\": %d,\n  \"reps\": %lld,\n  \"reps_scalar\": %lld,\n",
                        cfg.runs, cfg.reps, cfg.repsScalar);
        s += wu::Format("  \"dist_runs\": %d,\n  \"load_iters\": %d,\n", cfg.distRuns, cfg.loadIters);
        s += "  \"module_path\": " + JStr(m.modulePath) + ",\n";
        s += "  \"module_base\": " + JStr(m.moduleBase) + ",\n";
        s += wu::Format("  \"dll_version\": \"%u.%u\",\n", m.dllVersion >> 16, m.dllVersion & 0xFFFF);
        s += "  \"startup_ms_approx\": " + JNum(m.startupMs) + ",\n";
        s += wu::Format("  \"qpc_frequency_hz\": %llu,\n  \"cpu_logical_count\": %u,\n"
                        "  \"cpu_architecture\": %u,\n  \"physical_memory_mb\": %llu,\n",
                        m.qpcFreq, m.cpuCount, m.cpuArch, m.physMemMB);
        s += wu::Format("  \"failed_checks\": %d\n}\n", d.failedChecks);
        ok &= Save(log, p + L"meta.json", s, "meta.json");
    }

    if (json) {
        std::string s = "{\n  \"raw\": [\n";
        for (size_t i = 0; i < d.rows.size(); ++i) {
            const BenchRow &r = d.rows[i];
            s += wu::Format("    {\"function\": \"%s\", \"size\": %llu, \"run\": %d, \"reps\": %lld, "
                            "\"total_ms\": %s, \"per_call_us\": %s, \"result\": %s, \"expected\": %s, "
                            "\"ok\": %s}%s\n",
                            r.func.c_str(), (unsigned long long)r.size, r.run, r.reps,
                            JNum(r.totalMs).c_str(), JNum(r.perCallUs).c_str(),
                            JNum(r.result).c_str(), JNum(r.expected).c_str(),
                            r.ok ? "true" : "false", (i + 1 < d.rows.size()) ? "," : "");
        }
        s += "  ],\n  \"summary\": [\n";
        for (size_t i = 0; i < d.summary.size(); ++i) {
            const SummaryRow &q = d.summary[i];
            s += wu::Format("    {\"function\": \"%s\", \"size\": %llu, \"runs_ms\": [",
                            q.func.c_str(), (unsigned long long)q.size);
            for (size_t r = 0; r < q.runsMs.size(); ++r)
                s += (r ? ", " : "") + JNum(q.runsMs[r]);
            s += wu::Format("], \"avg_ms\": %s, \"min_ms\": %s, \"max_ms\": %s, \"stdev_ms\": %s}%s\n",
                            JNum(q.avgMs).c_str(), JNum(q.minMs).c_str(), JNum(q.maxMs).c_str(),
                            JNum(q.stdevMs).c_str(), (i + 1 < d.summary.size()) ? "," : "");
        }
        s += "  ],\n  \"load_time_ms\": [";
        for (size_t i = 0; i < d.loadMs.size(); ++i) s += (i ? ", " : "") + JNum(d.loadMs[i]);
        s += "]\n}\n";
        ok &= Save(log, p + L"results.json", s, "results.json");
    }

    if (cfg.exportData) {
        std::wstring dd = runDir + L"\\datasets";
        DWORD err = 0;
        if (!wu::MakeDirs(dd, &err)) {
            log.Err("create datasets directory", "CreateDirectoryW", err,
                    ("dir=" + wu::ToUtf8(dd)).c_str());
            ok = false;
        } else {
            for (size_t k = 0; k < d.datasets.size(); ++k) {
                const std::vector<double> &v = d.datasets[k].second;
                std::string s;
                s.reserve(v.size() * 24);
                for (size_t i = 0; i < v.size(); ++i) s += wu::Format("%.17g\n", v[i]);
                std::wstring name = dd + L"\\dataset_seed" +
                                    std::to_wstring((unsigned long long)cfg.seed) + L"_n" +
                                    std::to_wstring((unsigned long long)d.datasets[k].first) + L".txt";
                ok &= Save(log, name, s, "dataset");
            }
        }
    }
    return ok;
}
