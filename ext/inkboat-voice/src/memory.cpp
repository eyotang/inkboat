#include <atomic>
#include <chrono>
#include <cstring>
#include <memory>
#include <thread>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Media.Core.h>
#include <winrt/Windows.Media.Playback.h>
#include <winrt/Windows.Storage.Streams.h>

// Decode on the system player from an in-memory stream. No filename,
// local server or additional media capability is involved.
using namespace winrt;
using namespace Windows::Media::Playback;
using namespace Windows::Media::Core;
using namespace Windows::Storage::Streams;

static int play_clip(const uint8_t* bytes, size_t size, uint32_t speed, uint32_t gain,
                     const void* ctx, bool (*advance)(const void*, uint32_t)) {
    MediaPlayer player{nullptr};
    try {
        InMemoryRandomAccessStream stream;
        DataWriter writer(stream.GetOutputStreamAt(0));
        writer.WriteBytes(array_view<uint8_t const>(bytes, bytes + size));
        if (writer.StoreAsync().get() != size) return -3;
        writer.DetachStream();
        stream.Seek(0);
        auto mime = size >= 4 && memcmp(bytes, "RIFF", 4) == 0 ? L"audio/wav" : L"audio/mpeg";
        auto source = MediaSource::CreateFromStream(stream, mime);
        if (!advance(ctx, 0)) return -2;

        // Callbacks can outlive Close. Never retain the worker pointer or bytes.
        auto outcome = std::make_shared<std::atomic<int>>(0);
        player = MediaPlayer();
        player.AutoPlay(false);
        player.MediaEnded([outcome](auto const&, auto const&) { outcome->store(-1); });
        player.MediaFailed([outcome](auto const&, auto const&) { outcome->store(-3); });
        player.Source(source);
        player.Volume(gain / 1000.0);
        auto session = player.PlaybackSession();
        session.PlaybackRate(speed / 1000.0);
        if (advance(ctx, 0)) player.Play();
        int result = -2;
        while (advance(ctx, static_cast<uint32_t>(session.Position().count() / 10000))) {
            result = outcome->load();
            if (result != 0) break;
            std::this_thread::sleep_for(std::chrono::milliseconds(15));
        }
        try { player.Close(); } catch (...) { return -5; }
        return result == 0 ? -2 : result;
    } catch (...) {
        if (player) {
            try { player.Close(); } catch (...) { return -5; }
        }
        return -3;
    }
}

extern "C" int inkboat_memory_play(const uint8_t* bytes, size_t size, uint32_t speed,
                                    uint32_t gain, const void* ctx,
                                    bool (*advance)(const void*, uint32_t)) noexcept {
    try {
        init_apartment(apartment_type::multi_threaded);
        int result = play_clip(bytes, size, speed, gain, ctx, advance);
        uninit_apartment();
        return result;
    } catch (...) {
        return -5;
    }
}
