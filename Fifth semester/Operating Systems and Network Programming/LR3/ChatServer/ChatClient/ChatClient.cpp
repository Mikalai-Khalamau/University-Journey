#include "Protocol.h"

#include <thread>
#include <atomic>
#include <string>
#include <vector>
#include <algorithm>
#include <stdexcept>

static std::atomic<bool> g_clientRunning{ true };
static std::atomic<bool> g_connectionLost{ false };
static HANDLE g_clientStopEvent = nullptr;
static uint32_t g_runId = 0;
static std::string g_clientName;

bool SendRawClient(HANDLE h, const RawMessage& msg)
{
    return WriteBytes(h, msg.data, msg.size, nullptr);
}

HANDLE ConnectToServer()
{
    DWORD lastErr = 0;

    for (int attempt = 1; attempt <= 20; ++attempt)
    {
        HANDLE h = CreateFileW(
            PIPE_NAME,
            GENERIC_READ | GENERIC_WRITE,
            0,
            nullptr,
            OPEN_EXISTING,
            FILE_FLAG_OVERLAPPED,
            nullptr
        );

        if (h != INVALID_HANDLE_VALUE)
            return h;

        lastErr = GetLastError();

        if (lastErr == ERROR_PIPE_BUSY)
        {
            WaitNamedPipeW(PIPE_NAME, 1000);
        }

        std::cout << "[INFO] Server is not ready. Attempt " << attempt << "/20" << std::endl;
        Sleep(500);
    }

    SetLastError(lastErr);
    PrintWinError("CreateFileW(connect timeout)");
    return INVALID_HANDLE_VALUE;
}

bool RunBenchmarkRTT(HANDLE hPipe, uint32_t extraSize, const char* label)
{
    std::vector<char> extra(extraSize);
    std::fill(extra.begin(), extra.end(), static_cast<char>(0x5A));

    RawMessage req{};
    RawMessage rep{};

    if (!BuildMessage(req, MSG_BENCHMARK, GetCurrentProcessId(), 0, g_runId,
        "Bench", "", "", extra.data(), extraSize))
    {
        std::cerr << "[BENCHMARK] BuildMessage failed" << std::endl;
        return false;
    }

    std::cout << "\n[BENCHMARK] " << label
        << ": iterations=" << BENCHMARK_MESSAGES
        << ", wire size=" << req.size
        << " bytes"
        << std::endl;

    LARGE_INTEGER frequency{};
    LARGE_INTEGER start{};
    LARGE_INTEGER end{};

    if (!QueryPerformanceFrequency(&frequency) || frequency.QuadPart == 0)
    {
        PrintWinError("QueryPerformanceFrequency");
        return false;
    }

    QueryPerformanceCounter(&start);

    for (uint32_t i = 1; i <= BENCHMARK_MESSAGES; ++i)
    {
        SetRawRequestId(req, i);

        if (LOG_BENCHMARK)
            PrintLog(GetCurrentProcessId(), g_runId, "SEND", i, MSG_BENCHMARK, req.size);

        if (!WriteBytes(hPipe, req.data, req.size, nullptr))
        {
            PrintWinError("WriteBytes(Benchmark)");
            return false;
        }

        DWORD read = 0;
        if (!ReadBytes(hPipe, rep.data, MAX_MESSAGE_SIZE, read, nullptr))
        {
            PrintWinError("ReadBytes(Benchmark)");
            return false;
        }

        rep.size = read;

        MessageHeader hdr{};
        std::string reason;

        if (!ParseHeader(rep, hdr, reason))
        {
            std::cerr << "[BENCHMARK] Protocol error: " << reason << std::endl;
            return false;
        }

        if (hdr.messageType != MSG_BENCHMARK_ACK || hdr.requestId != i)
        {
            std::cerr << "[BENCHMARK] Unexpected reply" << std::endl;
            return false;
        }

        if (LOG_BENCHMARK)
            PrintLog(GetCurrentProcessId(), g_runId, "RECEIVE", hdr.requestId, hdr.messageType, rep.size);
    }

    QueryPerformanceCounter(&end);

    double elapsed = static_cast<double>(end.QuadPart - start.QuadPart) / static_cast<double>(frequency.QuadPart);
    double iterationsPerSec = static_cast<double>(BENCHMARK_MESSAGES) / elapsed;
    double messagesPerSec = (2.0 * static_cast<double>(BENCHMARK_MESSAGES)) / elapsed;
    double bytesPerSec = (2.0 * static_cast<double>(BENCHMARK_MESSAGES) * static_cast<double>(req.size)) / elapsed;

    std::cout << ">>> RESULTS [" << label << "]"
        << " time=" << elapsed << " s"
        << " | iterations/s=" << iterationsPerSec
        << " | messages/s(req+ack)=" << messagesPerSec
        << " | bytes/s=" << bytesPerSec
        << " <<<" << std::endl;

    return true;
}

void ReceiverThread(HANDLE hPipe)
{
    RawMessage raw{};

    while (g_clientRunning)
    {
        if (!ReadRaw(hPipe, raw, g_clientStopEvent))
        {
            if (!g_clientRunning)
                break;

            if (WaitForSingleObject(g_clientStopEvent, 0) == WAIT_OBJECT_0)
                break;

            g_connectionLost.store(true);
            g_clientRunning.store(false);
            SetEvent(g_clientStopEvent);

            std::cout << "\n[ERROR] Connection with server lost." << std::endl;
            std::cout << "> " << std::flush;
            break;
        }

        MessageHeader hdr{};
        std::string reason;

        if (!ParseHeader(raw, hdr, reason))
        {
            std::cout << "\n[PROTOCOL ERROR] " << reason << std::endl;
            std::cout << "> " << std::flush;
            continue;
        }

        if (hdr.messageType == MSG_BENCHMARK_ACK)
            continue;

        ParsedMessage pm{};
        if (!ParseMessage(raw, pm, reason))
        {
            std::cout << "\n[PROTOCOL ERROR] " << reason << std::endl;
            std::cout << "> " << std::flush;
            continue;
        }

        PrintLog(GetCurrentProcessId(), g_runId, "RECEIVE", hdr.requestId, hdr.messageType, raw.size);

        switch (hdr.messageType)
        {
        case MSG_CHAT:
            std::cout << "\n[" << pm.sender << " -> " << pm.receiver << "]: " << pm.text << std::endl;
            break;

        case MSG_CHAT_ACK:
            std::cout << "\n[OK] " << pm.text << std::endl;
            break;

        case MSG_ERROR:
            std::cout << "\n[SERVER ERROR] " << pm.text << std::endl;
            break;

        case MSG_HELLO_OK:
            std::cout << "\n[OK] " << pm.text << std::endl;
            break;

        case MSG_STOPPED:
            std::cout << "\n[OK] Server accepted STOP" << std::endl;
            g_clientRunning.store(false);
            break;

        case MSG_SHUTDOWN_ACK:
            std::cout << "\n[OK] " << pm.text << std::endl;
            break;

        case MSG_SERVER_SHUTDOWN:
            std::cout << "\n[SERVER] " << pm.text << std::endl;
            g_clientRunning.store(false);
            SetEvent(g_clientStopEvent);
            break;

        default:
            std::cout << "\n[UNKNOWN MESSAGE] type=" << TypeToString(hdr.messageType) << std::endl;
            break;
        }

        std::cout << "> " << std::flush;
    }
}

int main(int argc, char* argv[])
{
    SetConsoleCP(1251);
    SetConsoleOutputCP(1251);

    try
    {
        g_runId = (argc > 1) ? static_cast<uint32_t>(std::stoul(argv[1]))
            : static_cast<uint32_t>(1000 + STUDENT_ID);
    }
    catch (...)
    {
        std::cerr << "Invalid RUN_ID" << std::endl;
        return 1;
    }

    g_clientStopEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (g_clientStopEvent == nullptr)
    {
        PrintWinError("CreateEventW(ClientStop)");
        return 1;
    }

    std::cout << "Enter your unique client name (max 32 chars): ";
    std::string name;

    if (!std::getline(std::cin, name))
    {
        std::cerr << "Cannot read client name" << std::endl;
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    while (!name.empty() && (name.back() == '\r' || name.back() == '\n'))
        name.pop_back();

    if (name.empty())
    {
        std::cerr << "Client name cannot be empty" << std::endl;
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    if (name.size() > MAX_NAME_LEN)
    {
        std::cerr << "Client name too long" << std::endl;
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    g_clientName = name;

    const DWORD pid = GetCurrentProcessId();

    std::cout << "CLIENT | PID=" << pid
        << " | VARIANT=27"
        << " | RUN_ID=" << g_runId
        << " | NAME=" << g_clientName
        << std::endl;

    HANDLE hPipe = ConnectToServer();
    if (hPipe == INVALID_HANDLE_VALUE)
    {
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    RawMessage hello{};
    if (!BuildMessage(hello, MSG_HELLO, pid, 1, g_runId, g_clientName, "", "Hello"))
    {
        std::cerr << "BuildMessage(HELLO) failed" << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    PrintLog(pid, g_runId, "SEND", hello.size ? 1 : 1, MSG_HELLO, hello.size);

    if (!SendRawClient(hPipe, hello))
    {
        PrintWinError("SendRawClient(HELLO)");
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    RawMessage reply{};
    if (!ReadRaw(hPipe, reply, nullptr))
    {
        PrintWinError("ReadRaw(HELLO_OK)");
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    ParsedMessage pm{};
    std::string reason;

    if (!ParseMessage(reply, pm, reason))
    {
        std::cerr << "[PROTOCOL ERROR] " << reason << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    PrintLog(pid, g_runId, "RECEIVE", pm.header.requestId, pm.header.messageType, reply.size);

    if (pm.header.messageType == MSG_ERROR)
    {
        std::cerr << "[SERVER ERROR] " << pm.text << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    if (pm.header.messageType != MSG_HELLO_OK)
    {
        std::cerr << "Unexpected reply to HELLO" << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    std::cout << "[OK] " << pm.text << std::endl;

    if (!RunBenchmarkRTT(hPipe, SMALL_EXTRA_SIZE, "small-64"))
    {
        std::cerr << "[ERROR] Small benchmark failed" << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    if (!RunBenchmarkRTT(hPipe, LARGE_EXTRA_SIZE, "large-4k+"))
    {
        std::cerr << "[ERROR] Large benchmark failed" << std::endl;
        CloseHandle(hPipe);
        CloseHandle(g_clientStopEvent);
        return 1;
    }

    std::thread receiver(ReceiverThread, hPipe);

    std::cout << "\n========================================\n";
    std::cout << "Chat is ready.\n";
    std::cout << "Format: <ReceiverName> <Text>\n";
    std::cout << "Commands:\n";
    std::cout << "  EXIT              - stop this client\n";
    std::cout << "  SHUTDOWN          - ask server to shutdown all\n";
    std::cout << "  TEST_UNKNOWN      - send unknown message type\n";
    std::cout << "  TEST_BAD_SIZE     - send bad payload size\n";
    std::cout << "========================================\n\n> " << std::flush;

    std::string line;
    uint32_t reqId = 100;
    bool serverShutdownRequested = false;

    while (g_clientRunning)
    {
        if (!std::getline(std::cin, line))
            break;

        if (!g_clientRunning)
            break;

        if (line.empty())
        {
            std::cout << "> " << std::flush;
            continue;
        }

        if (line == "EXIT")
        {
            break;
        }

        if (line == "SHUTDOWN")
        {
            RawMessage sd{};
            if (BuildMessage(sd, MSG_SHUTDOWN, pid, reqId++, g_runId, g_clientName, "", "Shutdown requested"))
            {
                PrintLog(pid, g_runId, "SEND", sd.size ? reqId - 1 : 0, MSG_SHUTDOWN, sd.size);
                SendRawClient(hPipe, sd);
            }

            serverShutdownRequested = true;
            g_clientRunning.store(false);
            break;
        }

        if (line == "TEST_UNKNOWN")
        {
            RawMessage bad{};
            if (BuildMessage(bad, 9999, pid, reqId++, g_runId, g_clientName, "", "Unknown type test"))
            {
                PrintLog(pid, g_runId, "SEND", reqId - 1, 9999, bad.size);
                SendRawClient(hPipe, bad);
            }

            std::cout << "> " << std::flush;
            continue;
        }

        if (line == "TEST_BAD_SIZE")
        {
            RawMessage bad{};
            if (BuildMessage(bad, MSG_CHAT, pid, reqId++, g_runId, g_clientName, g_clientName, "Bad size test"))
            {
                SetRawPayloadSize(bad, bad.size);

                PrintLog(pid, g_runId, "SEND", reqId - 1, MSG_CHAT, bad.size);
                SendRawClient(hPipe, bad);
            }

            std::cout << "> " << std::flush;
            continue;
        }

        size_t spacePos = line.find(' ');
        if (spacePos == std::string::npos)
        {
            std::cout << "[ERROR] Wrong format. Use: <Receiver> <Text>\n> " << std::flush;
            continue;
        }

        std::string receiverName = line.substr(0, spacePos);
        std::string text = line.substr(spacePos + 1);

        if (receiverName.empty() || receiverName.size() > MAX_NAME_LEN)
        {
            std::cout << "[ERROR] Bad receiver name\n> " << std::flush;
            continue;
        }

        if (text.size() > MAX_TEXT_LEN)
        {
            std::cout << "[ERROR] Text too long\n> " << std::flush;
            continue;
        }

        RawMessage chat{};
        if (!BuildMessage(chat, MSG_CHAT, pid, reqId, g_runId, g_clientName, receiverName, text))
        {
            std::cout << "[ERROR] Cannot build message\n> " << std::flush;
            continue;
        }

        PrintLog(pid, g_runId, "SEND", reqId, MSG_CHAT, chat.size);
        ++reqId;

        if (!SendRawClient(hPipe, chat))
        {
            PrintWinError("SendRawClient(CHAT)");
            g_connectionLost.store(true);
            g_clientRunning.store(false);
            break;
        }

        std::cout << "> " << std::flush;
    }

    g_clientRunning.store(false);

    if (!g_connectionLost.load() && !serverShutdownRequested)
    {
        RawMessage stop{};
        if (BuildMessage(stop, MSG_STOP, pid, reqId++, g_runId, g_clientName, "", "Client EXIT"))
        {
            PrintLog(pid, g_runId, "SEND", reqId - 1, MSG_STOP, stop.size);
            SendRawClient(hPipe, stop);
        }
    }

    SetEvent(g_clientStopEvent);

    if (receiver.joinable())
        receiver.join();

    CloseHandle(hPipe);
    CloseHandle(g_clientStopEvent);

    std::cout << "[INFO] Client stopped." << std::endl;
    return 0;
}