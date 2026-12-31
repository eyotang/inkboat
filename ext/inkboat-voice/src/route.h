/* Optional Inkboat output adapter contract. Not an ALSA or PipeWire API.
 * A cooperating sink gets the endpoint from the peer of its sink pad
 * (gain.src) with g_object_get_data(..., INKBOAT_ROUTE_KEY). Hold that
 * pad reference through report(), never replace its data or cache a raw
 * endpoint across graphs. Report on the control thread, not the RT path.
 * The stock autoaudiosink/alsasink combination provides no such reports. */
#pragma once
#include <stdint.h>
#define INKBOAT_ROUTE_KEY "inkboat-output-route-v1"

typedef struct {
    uint32_t id;
    uint32_t targets; /* active links to live, validated input endpoints */
    uint64_t serial;
} InkboatOutputPort;

enum {
    IB_UNAVAILABLE = 0, /* invalidate on reconnect, observation gap, incomplete view */
    IB_SNAPSHOT = 1,    /* complete view, also rebinds after loss of observability */
    IB_MOVING = 2,      /* not final, including empty intermediate views */
    IB_COMMITTED = 3,   /* reserved; no route snapshot proves termination */
    IB_TERMINATED = 4   /* explicit, involuntary terminal event for this stream */
};
typedef struct {
    uint32_t token, phase;
    uint64_t sequence; /* ordered from 1 per endpoint, including across reconnects */
    uint64_t service;  /* non-reused service connection epoch */
    uint64_t stream;   /* actual stream serial from the owned backend handle */
    uint32_t node, count;
    /* Entire output set for that stream, validated against the service epoch.
     * Supply the last bound set on TERMINATED. No other applications' data.
     * Report UNAVAILABLE on overflow or any ambiguity. Zero active targets
     * alone, timer expiry, registry roundtrips and EOS are NOT terminal. */
    InkboatOutputPort ports[32];
} InkboatRouteView;
typedef struct InkboatRouteEndpoint {
    uint32_t token;
    void (*report)(const struct InkboatRouteEndpoint *, const InkboatRouteView *);
} InkboatRouteEndpoint;
