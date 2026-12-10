#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>
#include <algorithm>


constexpr uint32_t PROTOCOL_VERSION = 1;

constexpr int STUDENT_ID = 113;

constexpr uint32_t MAX_NAME_LEN = 32;
constexpr uint32_t MAX_TEXT_LEN = 4096 + static_cast<uint32_t>(STUDENT_ID);
constexpr uint32_t BENCHMARK_MESSAGES = 1000 + static_cast<uint32_t>(STUDENT_ID);

constexpr wchar_t PIPE_NAME[] = L"\\\\.\\pipe\\ChatVariant27Pipe";

constexpr bool LOG_BENCHMARK = false;

enum MessageType : uint32_t
{
    MSG_HELLO = 1,
    MSG_HELLO_OK,
    MSG_CHAT,
    MSG_CHAT_ACK,
    MSG_ERROR,
    MSG_STOP,
    MSG_STOPPED,
    MSG_BENCHMARK,
    MSG_BENCHMARK_ACK,
    MSG_SHUTDOWN,
    MSG_SHUTDOWN_ACK,
    MSG_SERVER_SHUTDOWN
};

inline const char* TypeToString(uint32_t type)
{
    switch (type)
    {
    case MSG_HELLO: return "HELLO";
    case MSG_HELLO_OK: return "HELLO_OK";
    case MSG_CHAT: return "CHAT";
    case MSG_CHAT_ACK: return "CHAT_ACK";
    case MSG_ERROR: return "ERROR";
    case MSG_STOP: return "STOP";
    case MSG_STOPPED: return "STOPPED";
    case MSG_BENCHMARK: return "BENCHMARK";
    case MSG_BENCHMARK_ACK: return "BENCHMARK_ACK";
    case MSG_SHUTDOWN: return "SHUTDOWN";
    case MSG_SHUTDOWN_ACK: return "SHUTDOWN_ACK";
    case MSG_SERVER_SHUTDOWN: return "SERVER_SHUTDOWN";
    default: return "UNKNOWN";
    }
}

inline bool IsKnownType(uint32_t type)
{
    switch (type)
    {
    case MSG_HELLO:
    case MSG_HELLO_OK:
    case MSG_CHAT:
    case MSG_CHAT_ACK:
    case MSG_ERROR:
    case MSG_STOP:
    case MSG_STOPPED:
    case MSG_BENCHMARK:
    case MSG_BENCHMARK_ACK:
    case MSG_SHUTDOWN:
    case MSG_SHUTDOWN_ACK:
    case MSG_SERVER_SHUTDOWN:
        return true;
    default:
        return false;
    }
}


struct MessageHeader
{
    uint32_t version;
    uint32_t messageType;
    uint32_t sourcePid;
    uint32_t requestId;
    uint32_t payloadSize;
    uint32_t runId;
};

struct PayloadHeader
{
    uint32_t senderLen;
    uint32_t receiverLen;
    uint32_t textLen;
    uint32_t extraLen;
};

constexpr uint32_t HEADER_SIZE = static_cast<uint32_t>(sizeof(MessageHeader));
constexpr uint32_t PAYLOAD_HEADER_SIZE = static_cast<uint32_t>(sizeof(PayloadHeader));

constexpr uint32_t MAX_PAYLOAD_SIZE =
PAYLOAD_HEADER_SIZE +
2 * MAX_NAME_LEN +
MAX_TEXT_LEN;

constexpr uint32_t MAX_MESSAGE_SIZE = HEADER_SIZE + MAX_PAYLOAD_SIZE;

constexpr uint32_t SMALL_TOTAL_BYTES = 64;
constexpr uint32_t SMALL_PAYLOAD_SIZE = SMALL_TOTAL_BYTES - HEADER_SIZE;
constexpr uint32_t SMALL_EXTRA_SIZE = SMALL_PAYLOAD_SIZE - PAYLOAD_HEADER_SIZE;

constexpr uint32_t LARGE_EXTRA_SIZE = MAX_TEXT_LEN;
constexpr uint32_t LARGE_TOTAL_BYTES = HEADER_SIZE + PAYLOAD_HEADER_SIZE + LARGE_EXTRA_SIZE;

static_assert(SMALL_PAYLOAD_SIZE >= PAYLOAD_HEADER_SIZE, "Small payload must fit PayloadHeader");
static_assert(SMALL_TOTAL_BYTES == HEADER_SIZE + PAYLOAD_HEADER_SIZE + SMALL_EXTRA_SIZE, "Small message size mismatch");
static_assert(LARGE_TOTAL_BYTES >= 4096, "Large benchmark message must be at least 4 KB");

struct RawMessage
{
    DWORD size;
    char data[MAX_MESSAGE_SIZE];
};

struct ParsedMessage
{
    MessageHeader header{};
    std::string sender;
    std::string receiver;
    std::string text;
    std::vector<char> extra;
};


inline void PrintWinError(const char* funcName)
{
    DWORD errCode = GetLastError();
    LPVOID lpMsgBuf = nullptr;

    FormatMessageA(
        FORMAT_MESSAGE_ALLOCATE_BUFFER |
        FORMAT_MESSAGE_FROM_SYSTEM |
        FORMAT_MESSAGE_IGNORE_INSERTS,
        nullptr,
        errCode,
        MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
        reinterpret_cast<LPSTR>(&lpMsgBuf),
        0,
        nullptr
    );

    std::cerr << "[ERROR] " << funcName
        << " | Code: " << errCode
        << " | " << (lpMsgBuf ? static_cast<LPSTR>(lpMsgBuf) : "")
        << std::endl;

    if (lpMsgBuf)
        LocalFree(lpMsgBuf);
}

inline void PrintLog(
    DWORD pid,
    uint32_t runId,
    const char* action,
    uint32_t requestId,
    uint32_t messageType,
    uint32_t size)
{
    SYSTEMTIME st;
    GetLocalTime(&st);

    std::printf(
        "[%02d:%02d:%02d.%03d]\n"
        "PID=%lu\n"
        "RUN_ID=%lu\n"
        "%s\n"
        "requestId=%lu\n"
        "type=%s\n"
        "size=%lu\n\n",
        st.wHour,
        st.wMinute,
        st.wSecond,
        st.wMilliseconds,
        static_cast<unsigned long>(pid),
        static_cast<unsigned long>(runId),
        action,
        static_cast<unsigned long>(requestId),
        TypeToString(messageType),
        static_cast<unsigned long>(size)
    );
}

inline bool ParseHeader(const RawMessage& raw, MessageHeader& hdr, std::string& reason)
{
    if (raw.size < static_cast<DWORD>(HEADER_SIZE))
    {
        reason = "message too small";
        return false;
    }

    std::memcpy(&hdr, raw.data, HEADER_SIZE);

    if (hdr.version != PROTOCOL_VERSION)
    {
        reason = "bad protocol version";
        return false;
    }

    if (!IsKnownType(hdr.messageType))
    {
        reason = "unknown message type";
        return false;
    }

    if (hdr.payloadSize < PAYLOAD_HEADER_SIZE)
    {
        reason = "payload too small";
        return false;
    }

    if (hdr.payloadSize > MAX_PAYLOAD_SIZE)
    {
        reason = "payload too large";
        return false;
    }

    uint64_t expectedTotal = static_cast<uint64_t>(HEADER_SIZE) + hdr.payloadSize;
    if (expectedTotal != static_cast<uint64_t>(raw.size))
    {
        reason = "payload size does not match message size";
        return false;
    }

    return true;
}

inline bool ParseMessage(const RawMessage& raw, ParsedMessage& pm, std::string& reason)
{
    if (!ParseHeader(raw, pm.header, reason))
        return false;

    PayloadHeader ph{};
    std::memcpy(&ph, raw.data + HEADER_SIZE, PAYLOAD_HEADER_SIZE);

    if (ph.senderLen > MAX_NAME_LEN)
    {
        reason = "sender too long";
        return false;
    }

    if (ph.receiverLen > MAX_NAME_LEN)
    {
        reason = "receiver too long";
        return false;
    }

    if (ph.textLen > MAX_TEXT_LEN)
    {
        reason = "text too long";
        return false;
    }

    if (ph.extraLen > MAX_TEXT_LEN)
    {
        reason = "extra too long";
        return false;
    }

    uint64_t expectedPayload =
        static_cast<uint64_t>(PAYLOAD_HEADER_SIZE) +
        ph.senderLen +
        ph.receiverLen +
        ph.textLen +
        ph.extraLen;

    if (expectedPayload != pm.header.payloadSize)
    {
        reason = "payload header lengths do not match payloadSize";
        return false;
    }

    size_t off = HEADER_SIZE + PAYLOAD_HEADER_SIZE;

    auto readString = [&](uint32_t len, std::string& dst) -> bool
        {
            if (static_cast<uint64_t>(off) + len > static_cast<uint64_t>(raw.size))
                return false;

            dst.assign(raw.data + off, len);
            off += len;
            return true;
        };

    if (!readString(ph.senderLen, pm.sender))
    {
        reason = "broken sender field";
        return false;
    }

    if (!readString(ph.receiverLen, pm.receiver))
    {
        reason = "broken receiver field";
        return false;
    }

    if (!readString(ph.textLen, pm.text))
    {
        reason = "broken text field";
        return false;
    }

    if (static_cast<uint64_t>(off) + ph.extraLen > static_cast<uint64_t>(raw.size))
    {
        reason = "broken extra field";
        return false;
    }

    pm.extra.assign(raw.data + off, raw.data + off + ph.extraLen);
    off += ph.extraLen;

    if (off != static_cast<size_t>(raw.size))
    {
        reason = "trailing bytes";
        return false;
    }

    return true;
}

inline bool BuildMessage(
    RawMessage& out,
    uint32_t messageType,
    DWORD sourcePid,
    uint32_t requestId,
    uint32_t runId,
    const std::string& sender,
    const std::string& receiver,
    const std::string& text,
    const void* extra = nullptr,
    uint32_t extraLen = 0)
{
    if (sender.size() > MAX_NAME_LEN)
        return false;

    if (receiver.size() > MAX_NAME_LEN)
        return false;

    if (text.size() > MAX_TEXT_LEN)
        return false;

    if (extraLen > MAX_TEXT_LEN)
        return false;

    if (extraLen > 0 && extra == nullptr)
        return false;

    PayloadHeader ph{};
    ph.senderLen = static_cast<uint32_t>(sender.size());
    ph.receiverLen = static_cast<uint32_t>(receiver.size());
    ph.textLen = static_cast<uint32_t>(text.size());
    ph.extraLen = extraLen;

    uint64_t payloadSize =
        static_cast<uint64_t>(PAYLOAD_HEADER_SIZE) +
        sender.size() +
        receiver.size() +
        text.size() +
        extraLen;

    if (payloadSize > MAX_PAYLOAD_SIZE)
        return false;

    uint64_t totalSize = static_cast<uint64_t>(HEADER_SIZE) + payloadSize;
    if (totalSize > MAX_MESSAGE_SIZE)
        return false;

    MessageHeader hdr{};
    hdr.version = PROTOCOL_VERSION;
    hdr.messageType = messageType;
    hdr.sourcePid = sourcePid;
    hdr.requestId = requestId;
    hdr.payloadSize = static_cast<uint32_t>(payloadSize);
    hdr.runId = runId;

    out.size = static_cast<DWORD>(totalSize);

    size_t off = 0;

    std::memcpy(out.data + off, &hdr, HEADER_SIZE);
    off += HEADER_SIZE;

    std::memcpy(out.data + off, &ph, PAYLOAD_HEADER_SIZE);
    off += PAYLOAD_HEADER_SIZE;

    if (!sender.empty())
    {
        std::memcpy(out.data + off, sender.data(), sender.size());
        off += sender.size();
    }

    if (!receiver.empty())
    {
        std::memcpy(out.data + off, receiver.data(), receiver.size());
        off += receiver.size();
    }

    if (!text.empty())
    {
        std::memcpy(out.data + off, text.data(), text.size());
        off += text.size();
    }

    if (extraLen > 0)
    {
        std::memcpy(out.data + off, extra, extraLen);
        off += extraLen;
    }

    return off == static_cast<size_t>(out.size);
}

inline void SetRawMessageType(RawMessage& raw, uint32_t type)
{
    if (raw.size < static_cast<DWORD>(HEADER_SIZE))
        return;

    MessageHeader hdr{};
    std::memcpy(&hdr, raw.data, HEADER_SIZE);
    hdr.messageType = type;
    std::memcpy(raw.data, &hdr, HEADER_SIZE);
}

inline void SetRawRequestId(RawMessage& raw, uint32_t requestId)
{
    if (raw.size < static_cast<DWORD>(HEADER_SIZE))
        return;

    MessageHeader hdr{};
    std::memcpy(&hdr, raw.data, HEADER_SIZE);
    hdr.requestId = requestId;
    std::memcpy(raw.data, &hdr, HEADER_SIZE);
}

inline void SetRawPayloadSize(RawMessage& raw, uint32_t payloadSize)
{
    if (raw.size < static_cast<DWORD>(HEADER_SIZE))
        return;

    MessageHeader hdr{};
    std::memcpy(&hdr, raw.data, HEADER_SIZE);
    hdr.payloadSize = payloadSize;
    std::memcpy(raw.data, &hdr, HEADER_SIZE);
}


inline bool WriteBytes(HANDLE h, const void* buf, DWORD size, HANDLE cancelEvent)
{
    if (size == 0)
        return true;

    if (buf == nullptr)
        return false;

    if (cancelEvent != nullptr && WaitForSingleObject(cancelEvent, 0) == WAIT_OBJECT_0)
        return false;

    OVERLAPPED ov{};
    ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (ov.hEvent == nullptr)
    {
        PrintWinError("CreateEventW(Write)");
        return false;
    }

    DWORD written = 0;
    BOOL ok = WriteFile(h, buf, size, nullptr, &ov);

    if (!ok)
    {
        DWORD err = GetLastError();

        if (err != ERROR_IO_PENDING)
        {
            if (err != ERROR_OPERATION_ABORTED)
                PrintWinError("WriteFile");

            CloseHandle(ov.hEvent);
            return false;
        }

        if (cancelEvent != nullptr)
        {
            HANDLE handles[2] = { ov.hEvent, cancelEvent };
            DWORD wait = WaitForMultipleObjects(2, handles, FALSE, INFINITE);

            if (wait == WAIT_OBJECT_0 + 1)
            {
                CancelIoEx(h, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                return false;
            }

            if (wait == WAIT_FAILED)
            {
                PrintWinError("WaitForMultipleObjects(Write)");
                CancelIoEx(h, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                return false;
            }
        }
        else
        {
            WaitForSingleObject(ov.hEvent, INFINITE);
        }

        ok = GetOverlappedResult(h, &ov, &written, FALSE);
        if (!ok)
        {
            DWORD err2 = GetLastError();
            if (err2 != ERROR_OPERATION_ABORTED)
                PrintWinError("GetOverlappedResult(Write)");

            CloseHandle(ov.hEvent);
            return false;
        }
    }
    else
    {
        ok = GetOverlappedResult(h, &ov, &written, FALSE);
        if (!ok)
        {
            PrintWinError("GetOverlappedResult(WriteSync)");
            CloseHandle(ov.hEvent);
            return false;
        }
    }

    CloseHandle(ov.hEvent);
    return ok && written == size;
}

inline bool ReadBytes(HANDLE h, void* buf, DWORD size, DWORD& transferred, HANDLE cancelEvent)
{
    transferred = 0;

    if (size == 0)
        return false;

    if (buf == nullptr)
        return false;

    if (cancelEvent != nullptr && WaitForSingleObject(cancelEvent, 0) == WAIT_OBJECT_0)
        return false;

    OVERLAPPED ov{};
    ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (ov.hEvent == nullptr)
    {
        PrintWinError("CreateEventW(Read)");
        return false;
    }

    BOOL ok = ReadFile(h, buf, size, nullptr, &ov);

    if (!ok)
    {
        DWORD err = GetLastError();

        if (err != ERROR_IO_PENDING)
        {
            if (err != ERROR_OPERATION_ABORTED)
                PrintWinError("ReadFile");

            CloseHandle(ov.hEvent);
            return false;
        }

        if (cancelEvent != nullptr)
        {
            HANDLE handles[2] = { ov.hEvent, cancelEvent };
            DWORD wait = WaitForMultipleObjects(2, handles, FALSE, INFINITE);

            if (wait == WAIT_OBJECT_0 + 1)
            {
                CancelIoEx(h, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                return false;
            }

            if (wait == WAIT_FAILED)
            {
                PrintWinError("WaitForMultipleObjects(Read)");
                CancelIoEx(h, &ov);
                WaitForSingleObject(ov.hEvent, INFINITE);
                CloseHandle(ov.hEvent);
                return false;
            }
        }
        else
        {
            WaitForSingleObject(ov.hEvent, INFINITE);
        }

        ok = GetOverlappedResult(h, &ov, &transferred, FALSE);
        if (!ok)
        {
            DWORD err2 = GetLastError();
            if (err2 != ERROR_OPERATION_ABORTED)
                PrintWinError("GetOverlappedResult(Read)");

            CloseHandle(ov.hEvent);
            return false;
        }
    }
    else
    {
        ok = GetOverlappedResult(h, &ov, &transferred, FALSE);
        if (!ok)
        {
            PrintWinError("GetOverlappedResult(ReadSync)");
            CloseHandle(ov.hEvent);
            return false;
        }
    }

    CloseHandle(ov.hEvent);

    if (transferred == 0)
        return false;

    return ok;
}

inline bool ReadRaw(HANDLE h, RawMessage& raw, HANDLE cancelEvent)
{
    DWORD read = 0;
    if (!ReadBytes(h, raw.data, MAX_MESSAGE_SIZE, read, cancelEvent))
        return false;

    raw.size = read;
    return true;
}

inline bool WriteRaw(HANDLE h, const RawMessage& raw, HANDLE cancelEvent)
{
    return WriteBytes(h, raw.data, raw.size, cancelEvent);
}