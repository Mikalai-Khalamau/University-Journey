/* Test DLL: exports ONLY S113_Add. Renamed to s113math.dll it makes the loader fail
 * with STATUS_ENTRYPOINT_NOT_FOUND (0xC0000139) for the other imports of the client. */
#include <windows.h>
extern "C" __declspec(dllexport) double S113_Add(double a, double b) { return a + b; }
BOOL WINAPI DllMain(HINSTANCE, DWORD, LPVOID) { return TRUE; }
