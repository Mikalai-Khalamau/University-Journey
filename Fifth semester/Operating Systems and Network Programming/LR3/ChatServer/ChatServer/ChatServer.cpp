#include "Protocol.h"

#include <vector>
#include <thread>
#include <mutex>
#include <memory>
#include <atomic>
#include <algorithm>
#include <stdexcept>

struct ClientInfo
{
    std::string name;
    HANDLE hPipe = INVALID_HANDLE_VALUE;
    DWORD pid = 0;
    uint32_t runId = 0;

    std::mutex writeMtx;
    std::atomic<bool> closed{ false };
};

static std::mutex g_clientsMutex;
static std::vector<std::shared_ptr<ClientInfo>> g_activeClients;

static std::atomic<bool> g_shutdownRequested{ false };
static HANDLE g_shutdownEvent = nullptr;
static uint32_t g_runId = 0;
static std::atomic<uint32_t> g_requestId{ 1000000 };

uint32_t NextRequestId()
{
    return g_requestId.fetch_add(1, std::memory_order_relaxed) + 1;
}

bool SendMessageRaw(const std::shared_ptr<ClientInfo>& c, const RawMessage& msg)
{
    if (!c || c->closed.load())
        return false;

    std::lock_guard<std::mutex> lk(c->writeMtx);

    if (c->closed.load())
        return false;

    bool ok = WriteBytes(c->hPipe, msg.data, msg.size, g_shutdownEvent);
    if (!ok)
        c->closed.store(true);

    return ok;
}

void RemoveClient(const std::shared_ptr<ClientInfo>& c)
{
    if (!c)
        return;

    c->closed.store(true);

    std::lock_guard<std::mutex> lk(g_clientsMutex);

    auto it = std::find_if(
        g_activeClients.begin(),
        g_activeClients.end(),
        [&](const std::shared_ptr<ClientInfo>& x)
        {
            return x == c;
        });

    if (it != g_activeClients.end())
        g_activeClients.erase(it);
}

std::shared_ptr<ClientInfo> FindClientByName(const std::string& name)
{
    std::lock_guard<std::mutex> lk(g_clientsMutex);

    for (auto& c : g_activeClients)
    {
        if (!c->closed.load() && c->name == name)
            return c;
    }

    return nullptr;
}

void SendErrorToHandle(HANDLE h, uint32_t requestId, uint32_t runId, const std::string& text)
{
    RawMessage msg{};
    if (!BuildMessage(msg, MSG_ERROR, GetCurrentProcessId(), requestId, runId, "SERVER", "", text))
        return;

    WriteBytes(h, msg.data, msg.size, g_shutdownEvent);
    PrintLog(GetCurrentProcessId(), runId, "SEND", requestId, MSG_ERROR, msg.size);
}

void InitiateServerShutdown();

void ClientHandler(HANDLE hPipe)
{
    const DWORD serverPid = GetCurrentProcessId();
    bool handleClosed = false;

    auto ClosePipeOnce = [&]()
        {
            if (!handleClosed)
            {
                DisconnectNamedPipe(hPipe);
                CloseHandle(hPipe);
                handleClosed = true;
            }
        };

    RawMessage raw{};
    if (!ReadRaw(hPipe, raw, g_shutdownEvent))
    {
        ClosePipeOnce();
        return;
    }

    MessageHeader hdr{};
    std::string reason;

    if (!ParseHeader(raw, hdr, reason))
    {
        SendErrorToHandle(hPipe, hdr.requestId, g_runId, std::string("Protocol error: ") + reason);
        ClosePipeOnce();
        return;
    }

    if (hdr.messageType != MSG_HELLO)
    {
        SendErrorToHandle(hPipe, hdr.requestId, g_runId, "First message must be HELLO");
        ClosePipeOnce();
        return;
    }

    ParsedMessage hello{};
    if (!ParseMessage(raw, hello, reason))
    {
        SendErrorToHandle(hPipe, hdr.requestId, g_runId, std::string("Bad HELLO: ") + reason);
        ClosePipeOnce();
        return;
    }

    std::string clientName = hello.sender;

    if (clientName.empty())
    {
        SendErrorToHandle(hPipe, hdr.requestId, g_runId, "Empty client name");
        ClosePipeOnce();
        return;
    }

    if (clientName.size() > MAX_NAME_LEN)
    {
        SendErrorToHandle(hPipe, hdr.requestId, g_runId, "Client name too long");
        ClosePipeOnce();
        return;
    }

    auto me = std::make_shared<ClientInfo>();
    me->name = clientName;
    me->hPipe = hPipe;
    me->pid = hdr.sourcePid;
    me->runId = hdr.runId != 0 ? hdr.runId : g_runId;

    {
        std::lock_guard<std::mutex> lk(g_clientsMutex);

        for (auto& c : g_activeClients)
        {
            if (!c->closed.load() && c->name == clientName)
            {
                SendErrorToHandle(hPipe, hdr.requestId, g_runId, "Name already exists: " + clientName);
                ClosePipeOnce();
                return;
            }
        }

        g_activeClients.push_back(me);
    }

    PrintLog(serverPid, g_runId, "RECEIVE", hdr.requestId, hdr.messageType, raw.size);

    RawMessage helloOk{};
    if (BuildMessage(helloOk, MSG_HELLO_OK, serverPid, hdr.requestId, g_runId, "SERVER", "", "Registered successfully"))
    {
        SendMessageRaw(me, helloOk);
        PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_HELLO_OK, helloOk.size);
    }

    while (!g_shutdownRequested)
    {
        if (!ReadRaw(hPipe, raw, g_shutdownEvent))
            break;

        if (!ParseHeader(raw, hdr, reason))
        {
            SendErrorToHandle(hPipe, hdr.requestId, g_runId, std::string("Protocol error: ") + reason);
            continue;
        }

        if (hdr.messageType == MSG_BENCHMARK)
        {
            if (LOG_BENCHMARK)
                PrintLog(serverPid, g_runId, "RECEIVE", hdr.requestId, hdr.messageType, raw.size);

            SetRawMessageType(raw, MSG_BENCHMARK_ACK);

            if (!SendMessageRaw(me, raw))
                break;

            if (LOG_BENCHMARK)
                PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_BENCHMARK_ACK, raw.size);

            continue;
        }

        PrintLog(serverPid, g_runId, "RECEIVE", hdr.requestId, hdr.messageType, raw.size);

        ParsedMessage pm{};
        if (!ParseMessage(raw, pm, reason))
        {
            SendErrorToHandle(hPipe, hdr.requestId, g_runId, std::string("Bad message body: ") + reason);
            continue;
        }

        switch (hdr.messageType)
        {
        case MSG_CHAT:
        {
            std::shared_ptr<ClientInfo> target = FindClientByName(pm.receiver);

            if (!target)
            {
                RawMessage err{};
                if (BuildMessage(err, MSG_ERROR, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender,
                    "Error: user '" + pm.receiver + "' not found"))
                {
                    SendMessageRaw(me, err);
                    PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_ERROR, err.size);
                }
            }
            else
            {
                RawMessage forward{};
                if (!BuildMessage(forward, MSG_CHAT, hdr.sourcePid, hdr.requestId, hdr.runId,
                    pm.sender, pm.receiver, pm.text))
                {
                    RawMessage err{};
                    if (BuildMessage(err, MSG_ERROR, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender,
                        "Cannot forward message"))
                    {
                        SendMessageRaw(me, err);
                        PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_ERROR, err.size);
                    }
                    break;
                }

                bool delivered = SendMessageRaw(target, forward);

                if (delivered)
                {
                    PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_CHAT, forward.size);

                    RawMessage ack{};
                    if (BuildMessage(ack, MSG_CHAT_ACK, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender, "Delivered"))
                    {
                        SendMessageRaw(me, ack);
                        PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_CHAT_ACK, ack.size);
                    }
                }
                else
                {
                    RemoveClient(target);

                    RawMessage err{};
                    if (BuildMessage(err, MSG_ERROR, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender,
                        "Delivery failed"))
                    {
                        SendMessageRaw(me, err);
                        PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_ERROR, err.size);
                    }
                }
            }

            break;
        }

        case MSG_STOP:
        {
            RawMessage stopped{};
            if (BuildMessage(stopped, MSG_STOPPED, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender, "Stopped"))
            {
                SendMessageRaw(me, stopped);
                PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_STOPPED, stopped.size);
            }

            break;
        }

        case MSG_SHUTDOWN:
        {
            RawMessage ack{};
            if (BuildMessage(ack, MSG_SHUTDOWN_ACK, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender, "Server shutdown accepted"))
            {
                SendMessageRaw(me, ack);
                PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_SHUTDOWN_ACK, ack.size);
            }

            InitiateServerShutdown();
            break;
        }

        default:
        {
            RawMessage err{};
            if (BuildMessage(err, MSG_ERROR, serverPid, hdr.requestId, g_runId, "SERVER", pm.sender,
                std::string("Unexpected message type: ") + TypeToString(hdr.messageType)))
            {
                SendMessageRaw(me, err);
                PrintLog(serverPid, g_runId, "SEND", hdr.requestId, MSG_ERROR, err.size);
            }

            break;
        }
        }

        if (g_shutdownRequested)
            break;
    }

    std::cout << "[INFO] Client " << me->name << " disconnected." << std::endl;

    RemoveClient(me);
    ClosePipeOnce();
}

void InitiateServerShutdown()
{
    if (g_shutdownRequested.exchange(true))
        return;

    std::vector<std::shared_ptr<ClientInfo>> snapshot;

    {
        std::lock_guard<std::mutex> lk(g_clientsMutex);
        snapshot = g_activeClients;
    }

    RawMessage msg{};
    if (BuildMessage(msg, MSG_SERVER_SHUTDOWN, GetCurrentProcessId(), NextRequestId(), g_runId,
        "SERVER", "", "Server is shutting down"))
    {
        for (auto& c : snapshot)
            SendMessageRaw(c, msg);
    }

    if (g_shutdownEvent != nullptr)
        SetEvent(g_shutdownEvent);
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

    std::cout << "SERVER | PID=" << GetCurrentProcessId()
        << " | VARIANT=27"
        << " | RUN_ID=" << g_runId
        << " | STUDENT_ID=" << STUDENT_ID
        << std::endl;

    g_shutdownEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (g_shutdownEvent == nullptr)
    {
        PrintWinError("CreateEventW(ServerShutdown)");
        return 1;
    }

    std::vector<std::thread> workers;

    while (!g_shutdownRequested)
    {
        HANDLE hPipe = CreateNamedPipeW(
            PIPE_NAME,
            PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED,
            PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT,
            PIPE_UNLIMITED_INSTANCES,
            MAX_MESSAGE_SIZE,
            MAX_MESSAGE_SIZE,
            0,
            nullptr
        );

        if (hPipe == INVALID_HANDLE_VALUE)
        {
            PrintWinError("CreateNamedPipeW");
            break;
        }

        OVERLAPPED ov{};
        ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);

        if (ov.hEvent == nullptr)
        {
            PrintWinError("CreateEventW(Connect)");
            CloseHandle(hPipe);
            break;
        }

        DWORD transferred = 0;
        BOOL ok = ConnectNamedPipe(hPipe, &ov);
        DWORD err = ok ? 0 : GetLastError();

        if (!ok && err == ERROR_PIPE_CONNECTED)
        {
            ok = TRUE;
        }
        else if (!ok && err == ERROR_IO_PENDING)
        {
            HANDLE handles[2] = { ov.hEvent, g_shutdownEvent };
            DWORD wait = WaitForMultipleObjects(2, handles, FALSE, INFINITE);

            if (wait == WAIT_OBJECT_0 + 1)
            {
                CancelIoEx(hPipe, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                CloseHandle(hPipe);
                break;
            }

            if (wait == WAIT_FAILED)
            {
                PrintWinError("WaitForMultipleObjects(Connect)");
                CancelIoEx(hPipe, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                CloseHandle(hPipe);
                break;
            }

            ok = GetOverlappedResult(hPipe, &ov, &transferred, FALSE);
            if (!ok)
                PrintWinError("GetOverlappedResult(Connect)");
        }
        else if (!ok)
        {
            PrintWinError("ConnectNamedPipe");
        }

        CloseHandle(ov.hEvent);

        if (ok)
        {
            try
            {
                workers.emplace_back(ClientHandler, hPipe);
            }
            catch (...)
            {
                PrintWinError("std::thread(ClientHandler)");
                DisconnectNamedPipe(hPipe);
                CloseHandle(hPipe);
            }
        }
        else
        {
            DisconnectNamedPipe(hPipe);
            CloseHandle(hPipe);
            Sleep(100);
        }
    }

    InitiateServerShutdown();

    for (auto& t : workers)
    {
        if (t.joinable())
            t.join();
    }

    CloseHandle(g_shutdownEvent);
    g_shutdownEvent = nullptr;

    std::cout << "[INFO] Server stopped. All handles released." << std::endl;
    return 0;
}