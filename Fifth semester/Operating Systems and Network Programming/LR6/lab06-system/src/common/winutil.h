/* winutil.h - small Win32 helpers: UTF-8, error text, files, timer, logger. */
#ifndef WINUTIL_H
#define WINUTIL_H

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <string>
#include <cstdarg>

namespace wu {

std::string  ToUtf8(const std::wstring &w);
std::wstring FromUtf8(const std::string &s);
std::string  VFormat(const char *fmt, va_list ap);
std::string  Format(const char *fmt, ...);

/* Text of a Win32 / registry-style error code (FormatMessageW, UTF-8). */
std::string ErrorText(DWORD code);

/* Every function returns false and fills *err with the Win32 error code. */
bool MakeDirs(const std::wstring &path, DWORD *err);
bool WriteTextFile(const std::wstring &path, const std::string &content, DWORD *err);
bool ReadTextFile(const std::wstring &path, std::string &content, DWORD *err);

/* "YYYYMMDD_HHMMSS" of local time (default RUN_ID). */
std::wstring TimestampId();

/* QueryPerformanceCounter based timer. */
class Timer {
public:
    static bool   Init();                 /* QueryPerformanceFrequency */
    static long long Now();               /* QueryPerformanceCounter   */
    static double ToMs(long long ticks);
    static double ToNs(long long ticks);
};

/* Console + file logger. Format: [HH:MM:SS.mmm] OP key=value ... */
class Logger {
public:
    Logger();
    ~Logger();
    bool Open(const std::wstring &path, DWORD *err);
    void Close();
    void Out(const std::string &text);                       /* console only  */
    void Log(const char *op, const char *fmt, ...);          /* console + file */
    /* Error report: operation, API function, code, text (requirement 4.4). */
    void Err(const char *operation, const char *func, DWORD code,
             const char *extra = nullptr);
    int  ErrorCount() const { return errors_; }
private:
    void WriteBoth(const std::string &line);
    HANDLE file_;
    int    errors_;
};

} // namespace wu
#endif
