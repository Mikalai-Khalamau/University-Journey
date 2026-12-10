/*
 * s113_client - client application for s113math.dll.
 * Lab 06, variant 27: math DLL with IMPLICIT linking (import library s113math.lib).
 *
 * The DLL is bound by the Windows loader before main()/wmain() starts. If the DLL
 * is missing, this program is never entered: the loader fails with
 * STATUS_DLL_NOT_FOUND (0xC0000135). Use s113_launcher.exe to observe/handle that case.
 */
#include "../dll/s113math.h"
#include "config.h"
#include "experiments.h"
#include "export.h"
#include "prng.h"
#include "winutil.h"
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <iostream>
#include <string>
#include <vector>

enum { EXIT_OK = 0, EXIT_VERIFY = 1, EXIT_ARGS = 2, EXIT_SYSTEM = 3 };

static const wchar_t *kDllName = L"s113math.dll";

/* Restores the console code page on exit (resource clean-up, requirement 4.5). */
class ConsoleCp {
public:
    ConsoleCp() : old_(GetConsoleOutputCP()), changed_(false)
    {
        if (old_ != 0 && SetConsoleOutputCP(CP_UTF8)) changed_ = true;
    }
    ~ConsoleCp() { if (changed_) SetConsoleOutputCP(old_); }
private:
    UINT old_;
    bool changed_;
};

struct App {
    Config cfg;
    wu::Logger log;
    RunMeta meta;
    std::wstring runDir;
    double startupMs = 0.0;
};

/* ---------------------------------------------------------------- */
static double ProcessStartupMs()
{
    FILETIME created, exited, kernel, user, now;
    if (!GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user)) return -1.0;
    GetSystemTimeAsFileTime(&now);
    ULARGE_INTEGER c, n;
    c.LowPart = created.dwLowDateTime; c.HighPart = created.dwHighDateTime;
    n.LowPart = now.dwLowDateTime;     n.HighPart = now.dwHighDateTime;
    if (n.QuadPart < c.QuadPart) return 0.0;
    return (double)(n.QuadPart - c.QuadPart) / 10000.0;      /* 100 ns -> ms */
}

static std::string NowString()
{
    SYSTEMTIME st;
    GetLocalTime(&st);
    return wu::Format("%04u-%02u-%02u %02u:%02u:%02u", (unsigned)st.wYear, (unsigned)st.wMonth,
                      (unsigned)st.wDay, (unsigned)st.wHour, (unsigned)st.wMinute,
                      (unsigned)st.wSecond);
}

/* Reads the export table of a module that is already mapped into this process. */
static bool ListExports(HMODULE mod, std::vector<std::string> &names, std::string &why)
{
    const BYTE *base = (const BYTE *)mod;
    const IMAGE_DOS_HEADER *dos = (const IMAGE_DOS_HEADER *)base;
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) { why = "bad DOS signature"; return false; }
    const IMAGE_NT_HEADERS *nt = (const IMAGE_NT_HEADERS *)(base + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) { why = "bad NT signature"; return false; }
    const IMAGE_DATA_DIRECTORY &dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_EXPORT];
    if (dir.VirtualAddress == 0 || dir.Size == 0) { why = "no export directory"; return false; }
    const IMAGE_EXPORT_DIRECTORY *ex = (const IMAGE_EXPORT_DIRECTORY *)(base + dir.VirtualAddress);
    const DWORD *nm = (const DWORD *)(base + ex->AddressOfNames);
    for (DWORD i = 0; i < ex->NumberOfNames; ++i)
        names.push_back((const char *)(base + nm[i]));
    return true;
}

static bool PrepareMeta(App &app)
{
    RunMeta &m = app.meta;
    m.startedAt = NowString();
    m.startupMs = app.startupMs;
    m.dllVersion = S113_GetVersion();
    LARGE_INTEGER f;
    f.QuadPart = 0;
    QueryPerformanceFrequency(&f);
    m.qpcFreq = (unsigned long long)f.QuadPart;
    SYSTEM_INFO si;
    GetNativeSystemInfo(&si);
    m.cpuCount = si.dwNumberOfProcessors;
    m.cpuArch = si.wProcessorArchitecture;
    MEMORYSTATUSEX ms;
    ms.dwLength = sizeof(ms);
    if (GlobalMemoryStatusEx(&ms)) m.physMemMB = ms.ullTotalPhys / (1024ULL * 1024ULL);
    else app.log.Err("read physical memory size", "GlobalMemoryStatusEx", GetLastError());

    HMODULE h = GetModuleHandleW(kDllName);
    if (h == NULL) {
        app.log.Err("locate loaded s113math.dll", "GetModuleHandleW", GetLastError());
        return false;
    }
    wchar_t path[MAX_PATH];
    DWORD n = GetModuleFileNameW(h, path, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        app.log.Err("read path of s113math.dll", "GetModuleFileNameW", GetLastError());
        return false;
    }
    m.modulePath = wu::ToUtf8(std::wstring(path, n));
    m.moduleBase = wu::Format("0x%llX", (unsigned long long)(size_t)h);
    return true;
}

/* ---------------------------------------------------------------- */
static int DoInfo(App &app)
{
    wu::Logger &log = app.log;
    log.Log("INFO_BEGIN", "dll=s113math.dll linking=implicit(import library)");
    if (!PrepareMeta(app)) return EXIT_SYSTEM;
    const RunMeta &m = app.meta;
    log.Log("DLL_MODULE", "status=OK name=s113math.dll base=%s path=%s", m.moduleBase.c_str(),
            m.modulePath.c_str());
    log.Log("DLL_VERSION", "version=%u.%u", m.dllVersion >> 16, m.dllVersion & 0xFFFF);
    if (m.startupMs >= 0)
        log.Log("STARTUP", "process_creation_to_main_ms=%.3f (approx: includes loader work "
                           "for the implicitly linked DLL)", m.startupMs);
    log.Log("SYSTEM", "logical_cpus=%u arch_code=%u physical_memory_mb=%llu qpc_hz=%llu", m.cpuCount,
            m.cpuArch, m.physMemMB, m.qpcFreq);

    HMODULE h = GetModuleHandleW(kDllName);
    std::vector<std::string> names;
    std::string why;
    if (!ListExports(h, names, why)) {
        log.Log("ERROR", "op=read export table why=%s", why.c_str());
        return EXIT_SYSTEM;
    }
    log.Log("EXPORT_TABLE", "count=%llu", (unsigned long long)names.size());
    int rc = EXIT_OK;
    for (size_t i = 0; i < names.size(); ++i) {
        FARPROC p = GetProcAddress(h, names[i].c_str());
        if (p == NULL) {
            log.Err("resolve export", "GetProcAddress", GetLastError(),
                    ("name=" + names[i]).c_str());
            rc = EXIT_SYSTEM;
        } else {
            log.Log("EXPORT", "name=%s address=0x%llX status=OK", names[i].c_str(),
                    (unsigned long long)(size_t)p);
        }
    }
    /* A function that the DLL does not export: shows the error path (GetProcAddress). */
    FARPROC missing = GetProcAddress(h, "S113_NoSuchFunction");
    if (missing == NULL)
        log.Log("PROBE", "name=S113_NoSuchFunction GetProcAddress=NULL code=%lu (expected) text=\"%s\"",
                (unsigned long)GetLastError(), wu::ErrorText(GetLastError()).c_str());
    log.Log("INFO_END", "status=%s", rc == EXIT_OK ? "OK" : "ERROR");
    return rc;
}

static int DoCalc(App &app)
{
    wu::Logger &log = app.log;
    double a = app.cfg.a, b = app.cfg.b;
    double s = S113_Add(a, b), d = S113_Sub(a, b), p = S113_Mul(a, b);
    log.Log("CALC", "func=S113_Add a=%.17g b=%.17g result=%.17g expected=%.17g status=%s", a, b, s,
            a + b, s == a + b ? "OK" : "MISMATCH");
    log.Log("CALC", "func=S113_Sub a=%.17g b=%.17g result=%.17g expected=%.17g status=%s", a, b, d,
            a - b, d == a - b ? "OK" : "MISMATCH");
    log.Log("CALC", "func=S113_Mul a=%.17g b=%.17g result=%.17g expected=%.17g status=%s", a, b, p,
            a * b, p == a * b ? "OK" : "MISMATCH");
    return (s == a + b && d == a - b && p == a * b) ? EXIT_OK : EXIT_VERIFY;
}

static bool LoadNumbers(App &app, const std::wstring &path, std::vector<double> &out, int &rc)
{
    std::string text;
    DWORD err = 0;
    if (!wu::ReadTextFile(path, text, &err)) {
        app.log.Err("read input file", "CreateFileW/ReadFile", err,
                    ("file=" + wu::ToUtf8(path)).c_str());
        rc = EXIT_SYSTEM;
        return false;
    }
    size_t i = 0, idx = 0;
    while (i < text.size()) {
        while (i < text.size() && (text[i] == ' ' || text[i] == '\t' || text[i] == '\r' ||
                                   text[i] == '\n' || text[i] == ',' || text[i] == ';'))
            ++i;
        if (i >= text.size()) break;
        size_t j = i;
        while (j < text.size() && !(text[j] == ' ' || text[j] == '\t' || text[j] == '\r' ||
                                    text[j] == '\n' || text[j] == ',' || text[j] == ';'))
            ++j;
        std::string tok = text.substr(i, j - i);
        char *end = NULL;
        double v = strtod(tok.c_str(), &end);
        if (end == tok.c_str() || *end != '\0' || !std::isfinite(v)) {
            app.log.Log("ERROR", "op=parse input file file=%s element=%llu token=\"%s\" "
                                 "text=\"not a finite number (invalid data type)\"",
                        wu::ToUtf8(path).c_str(), (unsigned long long)(idx + 1), tok.c_str());
            rc = EXIT_ARGS;
            return false;
        }
        out.push_back(v);
        ++idx;
        i = j;
        if (out.size() > 50000000ULL) {
            app.log.Log("ERROR", "op=parse input file text=\"too many elements (limit 50000000)\"");
            rc = EXIT_ARGS;
            return false;
        }
    }
    return true;
}

static int DoArray(App &app)
{
    wu::Logger &log = app.log;
    std::vector<double> data;
    int rc = EXIT_OK;
    if (!app.cfg.inputFile.empty()) {
        if (!LoadNumbers(app, app.cfg.inputFile, data, rc)) return rc;
        log.Log("DATA_LOAD", "file=%s n=%llu status=OK", wu::ToUtf8(app.cfg.inputFile).c_str(),
                (unsigned long long)data.size());
    } else {
        data = MakeDataset(app.cfg.seed, app.cfg.size);
        log.Log("DATA_GEN", "n=%llu seed=%llu status=OK", (unsigned long long)data.size(),
                (unsigned long long)app.cfg.seed);
    }
    size_t n = data.size();
    double mean = 0, mx = 0;
    long long t0 = wu::Timer::Now();
    int s1 = S113_Mean(data.empty() ? NULL : data.data(), n, &mean);
    long long t1 = wu::Timer::Now();
    int s2 = S113_Max(data.empty() ? NULL : data.data(), n, &mx);
    long long t2 = wu::Timer::Now();
    if (s1 != S113_OK)
        log.Log("ERROR", "op=S113_Mean n=%llu dll_status=%d text=\"%s\"", (unsigned long long)n, s1,
                S113_ErrorText(s1));
    else
        log.Log("CALL", "func=S113_Mean n=%llu result=%.17g reference=%.17g time_ns=%.0f status=%s",
                (unsigned long long)n, mean, RefMean(data), wu::Timer::ToNs(t1 - t0),
                std::fabs(mean - RefMean(data)) <= 1e-9 + 1e-12 * std::fabs(mean) ? "OK" : "MISMATCH");
    if (s2 != S113_OK)
        log.Log("ERROR", "op=S113_Max n=%llu dll_status=%d text=\"%s\"", (unsigned long long)n, s2,
                S113_ErrorText(s2));
    else
        log.Log("CALL", "func=S113_Max n=%llu result=%.17g reference=%.17g time_ns=%.0f status=%s",
                (unsigned long long)n, mx, RefMax(data), wu::Timer::ToNs(t2 - t1),
                mx == RefMax(data) ? "OK" : "MISMATCH");
    return (s1 == S113_OK && s2 == S113_OK) ? EXIT_OK : EXIT_VERIFY;
}

static int DoVerify(App &app)
{
    int total = 0, failed = 0;
    RunVerify(app.log, app.cfg, total, failed);
    app.log.Out(wu::Format("\r\nVerification: %d checks, %d passed, %d failed\r\n", total,
                           total - failed, failed));
    return failed == 0 ? EXIT_OK : EXIT_VERIFY;
}

static int DoBench(App &app)
{
    wu::Logger &log = app.log;
    if (!PrepareMeta(app)) return EXIT_SYSTEM;
    BenchData data;
    data.startupMs = app.startupMs;
    bool ok = RunBench(log, app.cfg, data);
    PrintSummary(log, app.cfg, data);

    if (!data.loadMs.empty()) {
        double s = 0, mn = data.loadMs[0], mx = data.loadMs[0];
        for (size_t i = 0; i < data.loadMs.size(); ++i) {
            s += data.loadMs[i];
            if (data.loadMs[i] < mn) mn = data.loadMs[i];
            if (data.loadMs[i] > mx) mx = data.loadMs[i];
        }
        log.Out(wu::Format("DLL load (LoadLibraryExW of a fresh copy, %llu iterations): "
                           "avg %.4f ms, min %.4f ms, max %.4f ms\r\n",
                           (unsigned long long)data.loadMs.size(), s / data.loadMs.size(), mn, mx));
    }
    log.Out(wu::Format("Process start -> main (approx., includes implicit DLL load): %.3f ms\r\n",
                       app.startupMs));

    bool exported = ExportResults(log, app.cfg, data, app.meta, app.runDir);
    log.Out("\r\nResults directory: " + wu::ToUtf8(app.runDir) + "\r\n");
    log.Out("Next step: scripts\\make_graphs.bat (see README_GRAPHS.md)\r\n");
    if (!ok || !exported) return EXIT_SYSTEM;
    return data.failedChecks == 0 ? EXIT_OK : EXIT_VERIFY;
}

/* ---------------------------------------------------------------- */
static bool PrepareRunDir(App &app)
{
    app.runDir = app.cfg.outDir + L"\\Student_" + std::to_wstring(app.cfg.studentId) + L"\\Run_" +
                 app.cfg.runId;
    DWORD err = 0;
    if (!wu::MakeDirs(app.runDir, &err)) {
        app.log.Err("create results directory", "CreateDirectoryW", err,
                    ("dir=" + wu::ToUtf8(app.runDir)).c_str());
        return false;
    }
    if (!app.log.Open(app.runDir + L"\\lab06.log", &err)) {
        app.log.Err("open log file", "CreateFileW", err,
                    ("file=" + wu::ToUtf8(app.runDir) + "\\lab06.log").c_str());
        return false;
    }
    return true;
}

static int RunMode(App &app, const std::wstring &mode)
{
    bool needsDir = (mode == L"bench" || mode == L"all" || mode == L"verify");
    if (needsDir && !PrepareRunDir(app)) return EXIT_SYSTEM;
    app.log.Log("START", "mode=%s student_id=%d seed=%llu run_id=%s", wu::ToUtf8(mode).c_str(),
                app.cfg.studentId, (unsigned long long)app.cfg.seed,
                wu::ToUtf8(app.cfg.runId).c_str());

    int rc = EXIT_OK;
    if (mode == L"info")        rc = DoInfo(app);
    else if (mode == L"calc")   rc = DoCalc(app);
    else if (mode == L"array")  rc = DoArray(app);
    else if (mode == L"verify") rc = DoVerify(app);
    else if (mode == L"bench")  rc = DoBench(app);
    else if (mode == L"all") {
        rc = DoInfo(app);
        int r2 = DoVerify(app);
        int r3 = DoBench(app);
        if (rc == EXIT_OK) rc = r2;
        if (rc == EXIT_OK) rc = r3;
    }
    app.log.Log("EXIT", "code=%d errors_logged=%d", rc, app.log.ErrorCount());
    return rc;
}

static bool AskNumber(const char *prompt, double def, double &out)
{
    std::cout << prompt << " [" << def << "]: " << std::flush;
    std::string line;
    if (!std::getline(std::cin, line)) return false;
    if (line.empty()) { out = def; return true; }
    char *end = NULL;
    double v = strtod(line.c_str(), &end);
    if (end == line.c_str() || *end != '\0' || !std::isfinite(v)) {
        std::cout << "Invalid number, default used.\n";
        out = def;
        return true;
    }
    out = v;
    return true;
}

static int Menu(App &app)
{
    int last = EXIT_OK;
    for (;;) {
        std::cout << "\n=== S113MathLab client (Lab 06, variant 27, STUDENT_ID=" << app.cfg.studentId
                  << ", SEED=" << app.cfg.seed << ") ===\n"
                     " 1 - DLL info and export table\n"
                     " 2 - Add / Sub / Mul of two numbers\n"
                     " 3 - Mean / Max of a random array\n"
                     " 4 - Verify correctness\n"
                     " 5 - Experiments (100, 1000, 10000 elements) + export\n"
                     " 6 - Everything (info + verify + experiments)\n"
                     " 0 - Exit\n> " << std::flush;
        std::string line;
        if (!std::getline(std::cin, line)) break;
        if (line == "0") break;
        app.cfg.runId = wu::TimestampId();
        if (line == "1") last = RunMode(app, L"info");
        else if (line == "2") {
            double a = app.cfg.a, b = app.cfg.b;
            if (!AskNumber("a", a, a) || !AskNumber("b", b, b)) break;
            app.cfg.a = a; app.cfg.b = b;
            last = RunMode(app, L"calc");
        } else if (line == "3") {
            double n = (double)app.cfg.size;
            if (!AskNumber("number of elements", n, n)) break;
            if (n < 1 || n > 50000000) std::cout << "Size must be 1..50000000.\n";
            else { app.cfg.size = (size_t)n; last = RunMode(app, L"array"); }
        } else if (line == "4") last = RunMode(app, L"verify");
        else if (line == "5") last = RunMode(app, L"bench");
        else if (line == "6") last = RunMode(app, L"all");
        else std::cout << "Unknown item.\n";
        app.log.Close();        /* a new log file is opened per run */
    }
    return last;
}

int wmain(int argc, wchar_t **argv)
{
    ConsoleCp consoleCp;
    App app;
    app.startupMs = ProcessStartupMs();

    if (!wu::Timer::Init()) {
        app.log.Err("initialise timer", "QueryPerformanceFrequency", GetLastError());
        return EXIT_SYSTEM;
    }
    std::string err;
    if (!ParseArgs(argc, argv, app.cfg, err)) {
        app.log.Log("ARG_ERROR", "status=FAIL text=\"%s\" (use --help)", err.c_str());
        return EXIT_ARGS;
    }
    if (app.cfg.help) {
        app.log.Out(UsageText());
        return EXIT_OK;
    }
    if (argc == 1 || app.cfg.mode == L"menu") return Menu(app);
    return RunMode(app, app.cfg.mode);
}
