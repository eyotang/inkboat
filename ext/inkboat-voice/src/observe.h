// Included by owned.c. Observe only our stream and its immediate outgoing
// links. Never retain names, client lists, targets chosen by policy or PIDs.
// A second, short-lived registry corroborates the serials at the latest
// ordered fence, including endpoints which predate our stream.
static uint64_t number(const struct spa_dict *p, const char *key) {
    const char *s = p ? spa_dict_lookup(p, key) : NULL;
    return s ? strtoull(s, NULL, 10) : UINT64_MAX;
}
static bool serial_ok(uint64_t n) { return n && n != UINT64_MAX; }
static uint32_t mask(unsigned count) { return count == 32 ? UINT32_MAX : (1u << count) - 1; }

static void emit(Output *o, unsigned phase) {
    if (!o->endpoint || o->terminated)
        return;
    InkboatRouteView view = phase == IB_TERMINATED ? o->bound : o->now;
    view.sequence = ++o->now.sequence;
    view.phase = phase;
    if (phase == IB_TERMINATED) {
        for (unsigned i = 0; i < view.count; i++)
            view.ports[i].targets = 0;
        o->terminated = true;
    }
    o->endpoint->report(o->endpoint, &view);
}
// The clock only schedules a fresh registry audit and expires stale
// evidence. It never establishes a target, termination or release.
static uint64_t now_ms(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t) < 0)
        return 0;
    return (uint64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}
static void invalidate(Output *o) {
    o->empty_at = 0;
    o->verified = false;
    o->bound.count = 0;
    o->end_fence = -1;
    o->fence = -1;
    emit(o, IB_UNAVAILABLE);
}
static void changed(Output *o) {
    if (o->closing || o->draining)
        return;
    o->empty_at = 0;
    o->verified = false;
    o->dirty = true;
    o->fence = -1;
    // Withdraw "no output" immediately, even before the next barrier.
    emit(o, IB_MOVING);
}
static void gap(Output *o) {
    invalidate(o);
    o->rescan = true;
}
// A completed fence with an incomplete audit cannot restore trust.
// Retry the independent view at low frequency, not on every worker tick.
static void retry_audit(Output *o) {
    invalidate(o);
    o->retry_at = now_ms() + 250;
}
static void expire_empty(Output *o) {
    if (o->empty_at && now_ms() - o->empty_at >= 350)
        gap(o);
}
static void check_end(Output *o) {
    expire_empty(o);
    if (!o->bound.count || !o->unconnected || !o->removed ||
        o->removed_ports != mask(o->bound.count) || o->dead || o->failed || o->closing ||
        o->draining || o->stopped(o->flag) || o->rescan)
        return;
    for (unsigned i = 0; i < LIMIT; i++)
        if (o->links[i].proxy)
            return;
    emit(o, IB_TERMINATED);
}

static void on_info(void *data, const struct pw_core_info *info) {
    Output *o = data;
    if (o->cookie_known && o->cookie != info->cookie) {
        o->dead = true;
        invalidate(o);
        return;
    }
    o->cookie = info->cookie;
    o->cookie_known = true;
}
static void on_error(void *data, uint32_t id, int seq, int res, const char *text) {
    Output *o = data;
    if (o->closing || o->terminated)
        return;
    if (res == -EPIPE || res == -ECONNRESET)
        o->dead = true;
    // ENOENT can refer to a retired proxy, even on a live core.
    gap(o);
}
static void client_info(void *data, const struct pw_client_info *info) {
    Output *o = data;
    if (!(info->change_mask & PW_CLIENT_CHANGE_MASK_PROPS))
        return;
#ifdef PW_KEY_ACCESS
    const char *access = info->props ? spa_dict_lookup(info->props, PW_KEY_ACCESS) : NULL;
#else
    const char *access = info->props ? spa_dict_lookup(info->props, "pipewire.access") : NULL;
#endif
    o->unrestricted = access && !strcmp(access, "unrestricted");
    if (!o->unrestricted)
        gap(o);
}
static const struct pw_client_events client_events = {PW_VERSION_CLIENT_EVENTS, .info = client_info};

static bool identity(Output *o) {
    const struct pw_properties *p = pw.stream_get_properties(o->stream);
    const char *s = p ? pw.properties_get(p, PW_KEY_OBJECT_SERIAL) : NULL;
    return pw.stream_get_node_id(o->stream) == o->now.node && s &&
           strtoull(s, NULL, 10) == o->now.stream;
}
static void node_info(void *data, const struct pw_node_info *info) {
    Output *o = data;
    if (info->id != o->now.node) {
        gap(o);
        return;
    }
    if (o->expected && o->expected == info->n_output_ports) {
        // Metadata-only change, refresh the fence without inventing a move.
        o->dirty = true;
        o->fence = -1;
        return;
    }
    if (o->expected)
        invalidate(o);
    o->expected = info->n_output_ports;
    changed(o);
}
static const struct pw_node_events node_events = {PW_VERSION_NODE_EVENTS, .info = node_info};

static void link_info(void *data, const struct pw_link_info *info) {
    Link *l = data;
    if (!l->proxy)
        return;
    Output *o = l->owner;
    if (info->id != l->id || info->output_node_id != o->now.node || info->output_port_id != l->out ||
        info->input_node_id != l->node || info->input_port_id != l->port) {
        gap(o);
        return;
    }
    l->active = info->state == PW_LINK_STATE_ACTIVE;
    changed(o);
}
static const struct pw_link_events link_events = {PW_VERSION_LINK_EVENTS, .info = link_info};
static void drop_proxy(void *obj, struct spa_hook *hook) {
    if (!obj)
        return;
    if (hook->link.next)
        spa_hook_remove(hook);
    pw.proxy_destroy((struct pw_proxy *)obj);
    memset(hook, 0, sizeof(*hook));
}
static void clear_audit(Output *o) {
    drop_proxy(o->audit, &o->audit_hook);
    o->audit = NULL;
}
static void clear_link(Link *l) {
    drop_proxy(l->proxy, &l->hook);
    memset(l, 0, sizeof(*l));
}
static void clear_observers(Output *o) {
    clear_audit(o);
    for (unsigned i = 0; i < LIMIT; i++)
        clear_link(&o->links[i]);
    drop_proxy(o->node, &o->node_hook);
    drop_proxy(o->registry, &o->registry_hook);
    o->node = NULL;
    o->registry = NULL;
    o->now.count = o->expected = o->removed_ports = 0;
    o->retry_at = 0;
    o->removed = o->rescan = o->dirty = o->invalid = false;
}

static void added(void *data, uint32_t id, uint32_t perm, const char *type, uint32_t version,
                  const struct spa_dict *p) {
    Output *o = data;
    if (o->closing || o->draining || !o->unrestricted)
        return;
    if ((!strcmp(type, PW_TYPE_INTERFACE_Link) && number(p, PW_KEY_LINK_OUTPUT_NODE) == UINT64_MAX) ||
        (!strcmp(type, PW_TYPE_INTERFACE_Port) && number(p, PW_KEY_NODE_ID) == UINT64_MAX)) {
        o->invalid = true;
        invalidate(o);
        return;
    }
    uint32_t node = o->now.node;
    if (id == node) {
        if (o->node || strcmp(type, PW_TYPE_INTERFACE_Node) ||
            number(p, PW_KEY_OBJECT_SERIAL) != o->now.stream) {
            gap(o);
            return;
        }
        o->node = pw_registry_bind(o->registry, id, type, SPA_MIN(version, PW_VERSION_NODE), 0);
        if (!o->node || pw_node_add_listener(o->node, &o->node_hook, &node_events, o) < 0)
            o->invalid = true;
    } else if (!strcmp(type, PW_TYPE_INTERFACE_Port) && number(p, PW_KEY_NODE_ID) == node) {
        if (o->removed_ports) {
            gap(o);
            return;
        }
        const char *dir = spa_dict_lookup(p, PW_KEY_PORT_DIRECTION);
        if (!dir || strcmp(dir, "out") || o->now.count == LIMIT) {
            o->invalid = true;
        } else {
            if (o->bound.count)
                invalidate(o);
            o->now.ports[o->now.count++] =
                (InkboatOutputPort){id, 0, number(p, PW_KEY_OBJECT_SERIAL)};
        }
    } else if (!strcmp(type, PW_TYPE_INTERFACE_Link) && number(p, PW_KEY_LINK_OUTPUT_NODE) == node) {
        unsigned i = 0;
        while (i < LIMIT && o->links[i].proxy)
            i++;
        if (i == LIMIT) {
            o->invalid = true;
            invalidate(o);
            return;
        }
        Link *l = &o->links[i];
        *l = (Link){.owner = o,
                    .id = id,
                    .out = number(p, PW_KEY_LINK_OUTPUT_PORT),
                    .node = number(p, PW_KEY_LINK_INPUT_NODE),
                    .port = number(p, PW_KEY_LINK_INPUT_PORT),
                    .serial = number(p, PW_KEY_OBJECT_SERIAL)};
        l->proxy = pw_registry_bind(o->registry, id, type, SPA_MIN(version, PW_VERSION_LINK), 0);
        if (!l->proxy || pw_link_add_listener(l->proxy, &l->hook, &link_events, l) < 0)
            o->invalid = true;
    } else
        return;
    if (o->invalid)
        invalidate(o);
    else
        changed(o);
}
static void removed(void *data, uint32_t id) {
    Output *o = data;
    if (o->closing || o->draining)
        return;
    bool relevant = false;
    if (id == o->now.node)
        relevant = o->removed = true;
    for (unsigned i = 0; i < o->now.count; i++)
        if (id == o->now.ports[i].id) {
            o->removed_ports |= 1u << i;
            relevant = true;
        }
    for (unsigned i = 0; i < LIMIT; i++) {
        Link *l = &o->links[i];
        if (!l->proxy)
            continue;
        if (id == l->id) {
            clear_link(l);
            relevant = true;
        } else if (id == l->node || id == l->port) {
            gap(o);
            return;
        }
    }
    if (relevant) {
        changed(o);
        check_end(o);
    }
}
static const struct pw_registry_events reg_events = {PW_VERSION_REGISTRY_EVENTS, .global = added,
                                                     .global_remove = removed};

static void verify(void *data, uint32_t id, uint32_t perm, const char *type, uint32_t version,
                   const struct spa_dict *p) {
    Output *o = data;
    if (o->dirty || o->rescan)
        return;
    if (!strcmp(type, PW_TYPE_INTERFACE_Link) && number(p, PW_KEY_LINK_OUTPUT_NODE) == UINT64_MAX) {
        invalidate(o);
        return;
    }
    uint32_t node = o->now.node;
    if (id == node)
        o->seen_node =
            !strcmp(type, PW_TYPE_INTERFACE_Node) && number(p, PW_KEY_OBJECT_SERIAL) == o->now.stream;
    bool port = !strcmp(type, PW_TYPE_INTERFACE_Port);
    if (port && number(p, PW_KEY_NODE_ID) == node) {
        unsigned j = 0;
        while (j < o->now.count && o->now.ports[j].id != id)
            j++;
        if (j == o->now.count || number(p, PW_KEY_OBJECT_SERIAL) != o->now.ports[j].serial) {
            gap(o);
            return;
        }
        o->seen_ports |= 1u << j;
    }
    bool outgoing =
        !strcmp(type, PW_TYPE_INTERFACE_Link) && number(p, PW_KEY_LINK_OUTPUT_NODE) == node;
    for (unsigned i = 0; i < LIMIT; i++) {
        Link *l = &o->links[i];
        if (!l->proxy)
            continue;
        if (id == l->node && !strcmp(type, PW_TYPE_INTERFACE_Node))
            l->target_node = number(p, PW_KEY_OBJECT_SERIAL);
        if (id == l->port && port && number(p, PW_KEY_NODE_ID) == l->node) {
            const char *dir = spa_dict_lookup(p, PW_KEY_PORT_DIRECTION);
            if (dir && !strcmp(dir, "in"))
                l->target_port = number(p, PW_KEY_OBJECT_SERIAL);
        }
        if (outgoing && id == l->id && number(p, PW_KEY_OBJECT_SERIAL) == l->serial &&
            number(p, PW_KEY_LINK_OUTPUT_PORT) == l->out &&
            number(p, PW_KEY_LINK_INPUT_NODE) == l->node &&
            number(p, PW_KEY_LINK_INPUT_PORT) == l->port) {
            o->seen_links |= 1u << i;
            return;
        }
    }
    if (outgoing)
        gap(o);
}
static const struct pw_registry_events audit_events = {PW_VERSION_REGISTRY_EVENTS, .global = verify};
static void on_done(void *data, uint32_t id, int seq) {
    Output *o = data;
    expire_empty(o);
    if (id == PW_ID_CORE && seq == o->end_fence)
        o->end_fence = -1;
    if (id != PW_ID_CORE || seq < 0 || seq != o->fence || o->closing || o->draining || o->dirty ||
        o->rescan || o->terminated || o->stopped(o->flag))
        return;
    o->fence = -1;
    if (!o->node || !o->seen_node || !o->unrestricted || !identity(o) || o->invalid || !o->expected ||
        o->expected != o->now.count || o->seen_ports != mask(o->now.count)) {
        retry_audit(o);
        return;
    }
    for (unsigned i = 0; i < o->now.count; i++) {
        if (!serial_ok(o->now.ports[i].serial)) {
            invalidate(o);
            return;
        }
        o->now.ports[i].targets = 0;
    }
    bool any = false;
    for (unsigned i = 0; i < LIMIT; i++) {
        Link *l = &o->links[i];
        if (!l->proxy)
            continue;
        if (!(o->seen_links & (1u << i)) || !serial_ok(l->serial) || !serial_ok(l->target_port) ||
            !serial_ok(l->target_node)) {
            retry_audit(o);
            return;
        }
        if (!l->active)
            return; // still moving, no complete observation
        unsigned j = 0;
        while (j < o->now.count && l->out != o->now.ports[j].id)
            j++;
        if (j == o->now.count) {
            invalidate(o);
            return;
        }
        o->now.ports[j].targets++;
        any = true;
    }
    if (any)
        o->bound = o->now;
    o->verified = o->bound.count != 0;
    o->empty_at = !any && o->verified ? now_ms() : 0;
    if (!any && o->verified && !o->empty_at) {
        invalidate(o);
        return;
    }
    emit(o, IB_SNAPSHOT);
}
static const struct pw_core_events core_events = {PW_VERSION_CORE_EVENTS, .info = on_info,
                                                  .done = on_done, .error = on_error};

static void observe(Output *o) {
    if (!o->cookie_known || !o->unrestricted || o->dead || o->terminated)
        return;
    if (o->rescan)
        clear_observers(o);
    if (o->invalid)
        return;
    if (o->removed || o->removed_ports)
        return; // retain last binding only for confirmed destruction
    if (!o->registry) {
        const struct pw_properties *p = pw.stream_get_properties(o->stream);
        const char *s = p ? pw.properties_get(p, PW_KEY_OBJECT_SERIAL) : NULL;
        o->now.node = pw.stream_get_node_id(o->stream);
        o->now.stream = s ? strtoull(s, NULL, 10) : 0;
        if (o->now.node == PW_ID_ANY || !serial_ok(o->now.stream))
            return;
        o->registry = pw_core_get_registry(o->core, PW_VERSION_REGISTRY, 0);
        if (!o->registry ||
            pw_registry_add_listener(o->registry, &o->registry_hook, &reg_events, o) < 0) {
            o->invalid = true;
            invalidate(o);
        }
        return;
    }
    if (!identity(o)) {
        gap(o);
        return;
    }
    if (o->fence < 0)
        clear_audit(o);
    // A missing link-added event would otherwise leave an empty view
    // forever. Reuse the serial-checked audit, one outstanding fence only.
    // A previously unseen outgoing link causes gap() and a fresh binding.
    bool renew = o->fence < 0 && ((o->empty_at && now_ms() - o->empty_at >= 120) ||
                                  (o->retry_at && now_ms() >= o->retry_at));
    if ((!o->dirty && !renew) || o->invalid || !o->expected)
        return;
    o->dirty = false;
    o->retry_at = 0;
    o->seen_node = false;
    o->seen_ports = o->seen_links = 0;
    for (unsigned i = 0; i < LIMIT; i++)
        o->links[i].target_node = o->links[i].target_port = 0;
    o->audit = pw_core_get_registry(o->core, PW_VERSION_REGISTRY, 0);
    if (!o->audit || pw_registry_add_listener(o->audit, &o->audit_hook, &audit_events, o) < 0) {
        invalidate(o);
        return;
    }
    if (o->rescan || o->dirty)
        return;
    o->fence = pw_core_sync(o->core, PW_ID_CORE, 0);
    if (o->fence < 0)
        retry_audit(o);
}
