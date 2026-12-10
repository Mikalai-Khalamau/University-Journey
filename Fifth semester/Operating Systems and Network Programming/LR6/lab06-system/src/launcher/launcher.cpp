/*
 * s113_launcher - starts s113_client.exe and reports problems with the implicitly
 * linked DLL in a human readable way.
 *
 * Why it exists: with implicit linking the Windows loader resolves s113math.dll BEFORE
 * the client's main() runs. If the DLL (or one of its exports) is missing, the client
 * never starts and Windows only shows a dialog / returns an NT status as exit code.
 * The launcher checks the DLL first (SearchPathW), starts the client, and translates
 * loader exit codes (0xC0000135, 0xC0000139, 0xC000007B, 0xC0000142).
 *
 * Usage: s113_launcher [--client PATH] [--dll NAME] [--force] [-- client arguments]
 *   --force   start the client even when the DLL was not found
 *             (demonstrates the real loader failure, no dialog is shown)
 */
#include "winutil.h"
#include <string>
#include <vector>
#include <cstdio>

enum { L_OK = 0, L_DLL_MISSING = 10, L_ARGS = 2, L_SYSTEM = 3 };

static std::wstring DirOf(const std::wstring &p)
{
    size_t k = p.find_last_of(L"\\/");
    return k == std::wstring::npos ? L"." : p.substr(0, k);
}

static bool FileExists(const std::wstring &p)
{
    DWORD a = GetFileAttributesW(p.c_str());
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static std::string DescribeExit(DWORD code)
{
    switch (code) {
    case 0xC0000135: return "STATUS_DLL_NOT_FOUND: a required DLL was not found by the loader";
    case 0xC0000139: return "STATUS_ENTRYPOINT_NOT_FOUND: the DLL does not export a function "
                            "imported by the client";
    case 0xC000007B: return "STATUS_INVALID_IMAGE_FORMAT: x86/x64 mismatch between exe and DLL";
    case 0xC0000142: return "STATUS_DLL_INIT_FAILED: DllMain/initialisation of a DLL failed";
    case 0xC0000005: return "STATUS_ACCESS_VIOLATION";
    default:         return "";
    }
}

int wmain(int argc, wchar_t **argv)
{
    wu::Logger log;
    std::wstring client, dllName = L"s113math.dll";
    bool force = false;
    std::vector<std::wstring> passArgs;

    for (int i = 1; i < argc; ++i) {
        std::wstring a = argv[i];
        if (a == L"--") { for (int j = i + 1; j < argc; ++j) passArgs.push_back(argv[j]); break; }
        else if (a == L"--force") force = true;
        else if (a == L"--client" && i + 1 < argc) client = argv[++i];
        else if (a == L"--dll" && i + 1 < argc) dllName = argv[++i];
        else {
            log.Log("ARG_ERROR", "status=FAIL text=\"unknown or incomplete option %s\"",
                    wu::ToUtf8(a).c_str());
            return L_ARGS;
        }
    }

    wchar_t self[MAX_PATH];
    DWORD n = GetModuleFileNameW(NULL, self, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        log.Err("get launcher path", "GetModuleFileNameW", GetLastError());
        return L_SYSTEM;
    }
    std::wstring selfDir = DirOf(std::wstring(self, n));
    if (client.empty()) client = selfDir + L"\\s113_client.exe";

    log.Log("LAUNCH_BEGIN", "client=%s dll=%s", wu::ToUtf8(client).c_str(),
            wu::ToUtf8(dllName).c_str());

    if (!FileExists(client)) {
        log.Err("find client executable", "GetFileAttributesW", GetLastError(),
                ("file=" + wu::ToUtf8(client)).c_str());
        return L_SYSTEM;
    }

    /* The loader looks first in the directory of the exe, then in system dirs / PATH. */
    std::wstring clientDir = DirOf(client);
    std::wstring local = clientDir + L"\\" + dllName;
    bool found = FileExists(local);
    if (found) {
        log.Log("DLL_CHECK", "status=OK where=%s", wu::ToUtf8(local).c_str());
    } else {
        wchar_t buf[MAX_PATH];
        DWORD r = SearchPathW(NULL, dllName.c_str(), NULL, MAX_PATH, buf, NULL);
        if (r > 0 && r < MAX_PATH) {
            found = true;
            log.Log("DLL_CHECK", "status=OK where=%s", wu::ToUtf8(buf).c_str());
        } else {
            DWORD e = (r == 0) ? GetLastError() : ERROR_BUFFER_OVERFLOW;
            log.Err("search for required DLL", "SearchPathW", e,
                    ("dll=" + wu::ToUtf8(dllName)).c_str());
        }
    }
    if (!found && !force) {
        log.Log("LAUNCH_ABORT", "status=FAIL text=\"required DLL %s is missing; the client was not "
                                "started. Put the DLL next to s113_client.exe (or use --force "
                                "to see the raw loader failure).\"",
                wu::ToUtf8(dllName).c_str());
        return L_DLL_MISSING;
    }

    /* No "DLL not found" message box: the setting is inherited by the child process. */
    UINT oldMode = SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX);

    std::wstring cmd = L"\"" + client + L"\"";
    for (size_t i = 0; i < passArgs.size(); ++i) {
        bool q = passArgs[i].find_first_of(L" \t") != std::wstring::npos || passArgs[i].empty();
        cmd += L" " + (q ? L"\"" + passArgs[i] + L"\"" : passArgs[i]);
    }
    std::vector<wchar_t> cmdBuf(cmd.begin(), cmd.end());
    cmdBuf.push_back(L'\0');

    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof(si));
    ZeroMemory(&pi, sizeof(pi));
    si.cb = sizeof(si);
    if (!CreateProcessW(NULL, cmdBuf.data(), NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
        DWORD e = GetLastError();
        SetErrorMode(oldMode);
        log.Err("start client process", "CreateProcessW", e, ("cmd=" + wu::ToUtf8(cmd)).c_str());
        return L_SYSTEM;
    }
    SetErrorMode(oldMode);
    log.Log("PROCESS", "status=STARTED pid=%lu", (unsigned long)pi.dwProcessId);

    int rc = L_OK;
    DWORD w = WaitForSingleObject(pi.hProcess, INFINITE);
    if (w != WAIT_OBJECT_0) {
        log.Err("wait for client", "WaitForSingleObject", GetLastError());
        rc = L_SYSTEM;
    } else {
        DWORD code = 0;
        if (!GetExitCodeProcess(pi.hProcess, &code)) {
            log.Err("read client exit code", "GetExitCodeProcess", GetLastError());
            rc = L_SYSTEM;
        } else {
            std::string d = DescribeExit(code);
            if (!d.empty())
                log.Log("PROCESS", "status=LOADER_FAILURE exit_code=0x%08lX text=\"%s\"",
                        (unsigned long)code, d.c_str());
            else
                log.Log("PROCESS", "status=EXITED exit_code=%lu", (unsigned long)code);
            rc = (int)code;
            if (!d.empty()) rc = L_DLL_MISSING;
        }
    }
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    log.Log("LAUNCH_END", "code=%d", rc);
    return rc;
}
