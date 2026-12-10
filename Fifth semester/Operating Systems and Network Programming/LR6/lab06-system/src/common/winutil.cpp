#include "winutil.h"
#include <vector>
#include <cstdio>

namespace wu {

std::string ToUtf8(const std::wstring &w)
{
    if (w.empty()) return std::string();
    int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), NULL, 0, NULL, NULL);
    if (n <= 0) return std::string("?");
    std::string s((size_t)n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), &s[0], n, NULL, NULL);
    return s;
}

std::wstring FromUtf8(const std::string &s)
{
    if (s.empty()) return std::wstring();
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), NULL, 0);
    if (n <= 0) return std::wstring(L"?");
    std::wstring w((size_t)n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &w[0], n);
    return w;
}

std::string VFormat(const char *fmt, va_list ap)
{
    va_list ap2;
    va_copy(ap2, ap);
    int n = vsnprintf(NULL, 0, fmt, ap2);
    va_end(ap2);
    if (n < 0) return std::string();
    std::string s((size_t)n + 1, '\0');
    vsnprintf(&s[0], s.size(), fmt, ap);
    s.resize((size_t)n);
    return s;
}

std::string Format(const char *fmt, ...)
{
    va_list ap;
    va_start(ap, fmt);
    std::string s = VFormat(fmt, ap);
    va_end(ap);
    return s;
}

std::string ErrorText(DWORD code)
{
    LPWSTR buf = NULL;
    DWORD n = FormatMessageW(
        FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM |
        FORMAT_MESSAGE_IGNORE_INSERTS,
        NULL, code, 0, (LPWSTR)&buf, 0, NULL);
    if (n == 0 || buf == NULL)
        return Format("(no system text for code %lu)", (unsigned long)code);
    std::wstring w(buf, n);
    LocalFree(buf);
    while (!w.empty() && (w.back() == L'\r' || w.back() == L'\n' || w.back() == L' '))
        w.pop_back();
    return ToUtf8(w);
}

bool MakeDirs(const std::wstring &path, DWORD *err)
{
    std::wstring cur;
    for (size_t i = 0; i <= path.size(); ++i) {
        wchar_t c = (i < path.size()) ? path[i] : L'\0';
        if (c == L'\\' || c == L'/' || c == L'\0') {
            if (!cur.empty() && !(cur.size() == 2 && cur[1] == L':')) {
                if (!CreateDirectoryW(cur.c_str(), NULL)) {
                    DWORD e = GetLastError();
                    if (e != ERROR_ALREADY_EXISTS) { if (err) *err = e; return false; }
                }
            }
            if (c != L'\0') cur.push_back(L'\\');
        } else {
            cur.push_back(c);
        }
    }
    return true;
}

bool WriteTextFile(const std::wstring &path, const std::string &content, DWORD *err)
{
    HANDLE h = CreateFileW(path.c_str(), GENERIC_WRITE, FILE_SHARE_READ, NULL,
                           CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) { if (err) *err = GetLastError(); return false; }
    bool ok = true;
    size_t off = 0;
    while (off < content.size()) {
        DWORD chunk = (DWORD)((content.size() - off > 0x10000000u) ? 0x10000000u
                                                                  : content.size() - off);
        DWORD written = 0;
        if (!WriteFile(h, content.data() + off, chunk, &written, NULL)) {
            if (err) *err = GetLastError();
            ok = false;
            break;
        }
        off += written;
    }
    if (!CloseHandle(h) && ok) { if (err) *err = GetLastError(); ok = false; }
    return ok;
}

bool ReadTextFile(const std::wstring &path, std::string &content, DWORD *err)
{
    HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, NULL,
                           OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) { if (err) *err = GetLastError(); return false; }
    content.clear();
    std::vector<char> buf(1 << 16);
    bool ok = true;
    for (;;) {
        DWORD got = 0;
        if (!ReadFile(h, buf.data(), (DWORD)buf.size(), &got, NULL)) {
            if (err) *err = GetLastError();
            ok = false;
            break;
        }
        if (got == 0) break;
        content.append(buf.data(), got);
    }
    CloseHandle(h);
    return ok;
}

std::wstring TimestampId()
{
    SYSTEMTIME st;
    GetLocalTime(&st);
    return FromUtf8(Format("%04u%02u%02u_%02u%02u%02u", (unsigned)st.wYear, (unsigned)st.wMonth,
                           (unsigned)st.wDay, (unsigned)st.wHour, (unsigned)st.wMinute,
                           (unsigned)st.wSecond));
}

/* ---- Timer ---- */
static LARGE_INTEGER g_freq;

bool Timer::Init()
{
    return QueryPerformanceFrequency(&g_freq) && g_freq.QuadPart > 0;
}
long long Timer::Now()
{
    LARGE_INTEGER t;
    t.QuadPart = 0;
    QueryPerformanceCounter(&t);
    return t.QuadPart;
}
double Timer::ToMs(long long ticks) { return (double)ticks * 1000.0 / (double)g_freq.QuadPart; }
double Timer::ToNs(long long ticks) { return (double)ticks * 1e9 / (double)g_freq.QuadPart; }

/* ---- Logger ---- */
Logger::Logger() : file_(INVALID_HANDLE_VALUE), errors_(0) {}
Logger::~Logger() { Close(); }

bool Logger::Open(const std::wstring &path, DWORD *err)
{
    Close();
    file_ = CreateFileW(path.c_str(), GENERIC_WRITE, FILE_SHARE_READ, NULL,
                        CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (file_ == INVALID_HANDLE_VALUE) { if (err) *err = GetLastError(); return false; }
    return true;
}

void Logger::Close()
{
    if (file_ != INVALID_HANDLE_VALUE) {
        CloseHandle(file_);
        file_ = INVALID_HANDLE_VALUE;
    }
}

static void RawWrite(HANDLE h, const std::string &s)
{
    if (h == NULL || h == INVALID_HANDLE_VALUE) return;
    size_t off = 0;
    while (off < s.size()) {
        DWORD written = 0;
        if (!WriteFile(h, s.data() + off, (DWORD)(s.size() - off), &written, NULL) ||
            written == 0)
            break;
        off += written;
    }
}

void Logger::Out(const std::string &text)
{
    RawWrite(GetStdHandle(STD_OUTPUT_HANDLE), text);
}

void Logger::WriteBoth(const std::string &line)
{
    RawWrite(GetStdHandle(STD_OUTPUT_HANDLE), line);
    RawWrite(file_, line);
}

void Logger::Log(const char *op, const char *fmt, ...)
{
    SYSTEMTIME st;
    GetLocalTime(&st);
    va_list ap;
    va_start(ap, fmt);
    std::string body = VFormat(fmt, ap);
    va_end(ap);
    std::string line = Format("[%02u:%02u:%02u.%03u] %s%s%s\r\n",
                              (unsigned)st.wHour, (unsigned)st.wMinute,
                              (unsigned)st.wSecond, (unsigned)st.wMilliseconds, op,
                              body.empty() ? "" : " ", body.c_str());
    WriteBoth(line);
}

void Logger::Err(const char *operation, const char *func, DWORD code, const char *extra)
{
    ++errors_;
    Log("ERROR", "op=%s func=%s code=%lu (0x%08lX) text=\"%s\"%s%s", operation, func,
        (unsigned long)code, (unsigned long)code, ErrorText(code).c_str(),
        extra ? " " : "", extra ? extra : "");
}

} // namespace wu
