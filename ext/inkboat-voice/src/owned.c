// Optional Linux destination for the encoded playback worker. All callbacks,
// including process (no RT_PROCESS flag), run on that worker's private loop.
// The sole consumer of decoded samples is this stream. No monitoring stream.
#define API(F)                                                                                       \
    F(init)                                                                                          \
    F(main_loop_new) F(main_loop_get_loop) F(main_loop_destroy) F(context_new) F(context_connect)    \
        F(context_destroy) F(core_disconnect) F(proxy_destroy) F(properties_new) F(properties_get)   \
            F(stream_new) F(stream_add_listener) F(stream_connect) F(stream_get_state)               \
                F(stream_get_node_id) F(stream_get_properties) F(stream_dequeue_buffer)              \
                    F(stream_queue_buffer) F(stream_flush) F(stream_disconnect) F(stream_destroy)

#ifdef INKBOAT_CHECK_API
// Require actual exported names, not header-only or inline helpers.
#define DECLARE(x) extern void pw_##x(void);
#define REF(x) pw_##x,
API(DECLARE)
DECLARE(core_get_client)
static void (*volatile required[])(void) = {API(REF) REF(core_get_client)};
int main(void) {
    for (unsigned i = 0; i < sizeof(required) / sizeof(required[0]); i++)
        if (!required[i])
            return 1;
    return 0;
}
#else
#include <time.h>
#include <pipewire/pipewire.h>
#include <spa/param/audio/format-utils.h>
#include <dlfcn.h>
#include <errno.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "route.h"

#define FIELD(x) __typeof__(&pw_##x) x;
static struct {
    API(FIELD)
    struct pw_client *(*self)(struct pw_core *);
} pw;
// Only one encoded worker can hold the output lease, even across JS owners.
static bool load_client(void) {
    static int loaded;
    if (loaded)
        return loaded > 0;
    loaded = -1;
    void *so = dlopen("libpipewire-0.3.so.0", RTLD_NOW | RTLD_LOCAL);
    if (!so)
        return false;
#define LOAD(x)                                                                                      \
    if (!(pw.x = dlsym(so, "pw_" #x)))                                                               \
        return false;
    API(LOAD)
    pw.self = dlsym(so, "pw_core_get_client");
    pw.init(NULL, NULL);
    loaded = 1;
    return true;
}

typedef struct Output Output;
enum { CAPACITY = 8192, STRIDE = 4, LIMIT = 32 };
typedef struct {
    Output *owner;
    uint32_t id, out, node, port;
    uint64_t serial, target_node, target_port;
    struct pw_link *proxy;
    struct spa_hook hook;
    bool active, seen;
} Link;

struct Output {
    struct pw_main_loop *main;
    struct pw_loop *loop;
    struct pw_context *context;
    struct pw_core *core;
    struct pw_stream *stream;
    struct spa_hook core_hook, stream_hook, client_hook;
    const InkboatRouteEndpoint *endpoint;
    bool (*stopped)(const void *);
    const void *flag;
    bool closing, draining, drained, failed, unconnected, terminated, dead;
    uint8_t pcm[CAPACITY * STRIDE];
    unsigned head, size;
    // A fresh connection per playback. Never reuse a registry binding.
    struct pw_registry *registry, *audit;
    struct pw_node *node;
    struct spa_hook registry_hook, audit_hook, node_hook;
    InkboatRouteView now, bound;
    Link links[LIMIT];
    uint32_t cookie, expected, removed_ports;
    int fence, end_fence;
    bool cookie_known, unrestricted, dirty, rescan, invalid, removed, seen_node;
    uint32_t seen_ports, seen_links;
    uint64_t empty_at, retry_at;
    bool strict, verified, unchecked_drain, submitted, verified_before_drain;
};

#include "observe.h"

static void process(void *data) {
    Output *o = data;
    if (o->closing || o->draining || o->failed || o->unconnected || !o->size || o->stopped(o->flag))
        return;
    struct pw_buffer *b = pw.stream_dequeue_buffer(o->stream);
    if (!b)
        return;
    struct spa_buffer *buf = b->buffer;
    struct spa_data *d = buf && buf->n_datas == 1 ? buf->datas : NULL;
    if (!d || !d->chunk || !d->data || d->maxsize < STRIDE) {
        o->failed = true;
        return;
    }
    unsigned n = SPA_MIN(o->size, d->maxsize / STRIDE);
    if (b->requested && b->requested < n)
        n = b->requested;
    unsigned first = SPA_MIN(n, CAPACITY - o->head);
    memcpy(d->data, o->pcm + o->head * STRIDE, first * STRIDE);
    memcpy((uint8_t *)d->data + first * STRIDE, o->pcm, (n - first) * STRIDE);
    if (o->stopped(o->flag))
        n = 0;
    d->chunk->offset = 0;
    d->chunk->stride = STRIDE;
    d->chunk->size = n * STRIDE;
    b->size = n;
    if (pw.stream_queue_buffer(o->stream, b) < 0)
        o->failed = true;
    else if (n)
        o->submitted = true;
    o->head = (o->head + n) % CAPACITY;
    o->size -= n;
}

static void drained(void *data) {
    Output *o = data;
    if (o->draining)
        o->drained = true;
}

static void state(void *data, enum pw_stream_state old, enum pw_stream_state next,
                  const char *error) {
    Output *o = data;
    if (o->closing)
        return;
    if (next == PW_STREAM_STATE_ERROR)
        o->failed = true;
    if (next == PW_STREAM_STATE_UNCONNECTED && old != next) {
        o->unconnected = true;
        changed(o);
        check_end(o);
        // Let already-ordered withdrawals arrive when UNCONNECTED comes
        // first. A sync alone never establishes a terminal route event.
        if (o->bound.count && !o->terminated && !o->draining && !o->dead)
            o->end_fence = pw_core_sync(o->core, PW_ID_CORE, 0);
    }
}

static const struct pw_stream_events events = {PW_VERSION_STREAM_EVENTS, .state_changed = state,
                                               .process = process, .drained = drained};

int ib_pw_close(Output *o) {
    // 2 adds evidence for late recovery. A connection request alone is not
    // playback. Capture these facts before invalidate clears the binding.
    bool bound = o->draining ? o->verified_before_drain && o->drained : o->verified;
    bool played = o->stream && o->submitted && bound && !o->unconnected && !o->dead &&
                  !o->failed && !o->terminated && !o->unchecked_drain && identity(o) &&
                  pw.stream_get_state(o->stream, NULL) == PW_STREAM_STATE_STREAMING;
    o->closing = true;
    invalidate(o);
    o->endpoint = NULL;
    int ok = 1;
    if (o->stream) {
        if (!o->drained && !o->unconnected && pw.stream_flush(o->stream, false) < 0)
            ok = 0;
        int result = pw.stream_disconnect(o->stream);
        if (pw.stream_get_state(o->stream, NULL) != PW_STREAM_STATE_UNCONNECTED)
            return -1;
        if (result < 0)
            ok = 0;
        // The owner destroys only its own stream, on the same non-RT loop.
        // A failed disconnect may not be reported as successful release.
        pw.stream_destroy(o->stream);
    }
    clear_observers(o);
    if (o->core && pw.core_disconnect(o->core) < 0)
        ok = 0;
    if (o->context)
        pw.context_destroy(o->context);
    pw_loop_leave(o->loop);
    pw.main_loop_destroy(o->main);
    free(o);
    return ok && played ? 2 : ok;
}

// Only the original worker pumps a refused disconnect. Do not retry a
// destructive operation until the stream has actually detached.
int ib_pw_retire(Output *o) {
    pw_loop_iterate(o->loop, 0);
    if (pw.stream_get_state(o->stream, NULL) != PW_STREAM_STATE_UNCONNECTED)
        return 0;
    pw.stream_destroy(o->stream);
    o->stream = NULL;
    ib_pw_close(o);
    return 1;
}

Output *ib_pw_open(void) {
    static uint64_t epoch;
    if (!load_client() || epoch == UINT64_MAX)
        return NULL;
    Output *o = calloc(1, sizeof(*o));
    if (!o)
        return NULL;
    o->main = pw.main_loop_new(NULL);
    if (!o->main) {
        free(o);
        return NULL;
    }
    o->loop = pw.main_loop_get_loop(o->main);
    pw_loop_enter(o->loop);
    o->context = pw.context_new(o->loop, NULL, 0);
    if (o->context)
        o->core = pw.context_connect(o->context, NULL, 0);
    if (!o->core) {
        ib_pw_close(o);
        return NULL;
    }
    o->now.service = ++epoch;
    o->fence = o->end_fence = -1;
    return o;
}

int ib_pw_start(Output *o, const InkboatRouteEndpoint *ep, const void *flag,
                bool (*stopped)(const void *), bool strict) {
    o->strict = strict;
    o->endpoint = ep;
    o->now.token = ep->token;
    o->flag = flag;
    o->stopped = stopped;
    if (pw_core_add_listener(o->core, &o->core_hook, &core_events, o) < 0)
        return 0;
    struct pw_client *client = pw.self ? pw.self(o->core) : NULL;
    if ((!client || pw_client_add_listener(client, &o->client_hook, &client_events, o) < 0) &&
        strict)
        return -1;
    struct pw_properties *props = pw.properties_new(PW_KEY_MEDIA_TYPE, "Audio", PW_KEY_MEDIA_CATEGORY,
                                                    "Playback", PW_KEY_MEDIA_ROLE, "Music", NULL);
    if (!props)
        return 0;
    o->stream = pw.stream_new(o->core, "Inkboat", props);
    if (!o->stream)
        return 0;
    pw.stream_add_listener(o->stream, &o->stream_hook, &events, o);
    uint8_t space[1024];
    struct spa_pod_builder b = SPA_POD_BUILDER_INIT(space, sizeof(space));
    const struct spa_pod *fmt = spa_format_audio_raw_build(
        &b, SPA_PARAM_EnumFormat,
        &SPA_AUDIO_INFO_RAW_INIT(.format = SPA_AUDIO_FORMAT_S16_LE, .rate = 48000, .channels = 2,
                                 .position = {SPA_AUDIO_CHANNEL_FL, SPA_AUDIO_CHANNEL_FR}));
    return fmt && pw.stream_connect(o->stream, PW_DIRECTION_OUTPUT, PW_ID_ANY,
                                    PW_STREAM_FLAG_MAP_BUFFERS | PW_STREAM_FLAG_AUTOCONNECT |
                                        PW_STREAM_FLAG_DONT_RECONNECT,
                                    &fmt, 1) >= 0;
}

// Pull at most the available room, preserving partial GstBuffer offsets.
unsigned ib_pw_space(Output *o) { return (CAPACITY - o->size) * STRIDE; }
void ib_pw_push(Output *o, const uint8_t *bytes, unsigned n) {
    if (n > ib_pw_space(o) || n % STRIDE) {
        o->failed = true;
        return;
    }
    unsigned at = (o->head + o->size) % CAPACITY, first = SPA_MIN(n, (CAPACITY - at) * STRIDE);
    memcpy(o->pcm + at * STRIDE, bytes, first);
    memcpy(o->pcm, bytes + first, n - first);
    o->size += n / STRIDE;
}

int ib_pw_pump(Output *o, bool eos) {
    expire_empty(o);
    int rc = pw_loop_iterate(o->loop, 0);
    if (rc < 0 && rc != -EINTR)
        o->failed = true;
    if (o->terminated)
        return -2;
    if (o->failed || o->dead)
        return -1;
    if (o->drained)
        return o->unchecked_drain ? -3 : 1;
    if (o->unconnected)
        return o->end_fence >= 0 ? 0 : -1;
    if (o->stopped(o->flag))
        return 0;
    if (eos && !o->size && !o->draining) {
        // An orderly drain is not a receipt for route observation.
        // Drain deliberately invalidates the UI observer. Preserve only a
        // verified prior binding for teardown and still recheck live identity.
        o->verified_before_drain = o->verified && identity(o);
        o->unchecked_drain = o->strict && !o->verified;
        o->draining = true;
        invalidate(o);
        if (pw.stream_flush(o->stream, true) < 0)
            return -1;
    }
    if (!o->draining)
        observe(o);
    return o->drained ? (o->unchecked_drain ? -3 : 1) : 0;
}
#endif
