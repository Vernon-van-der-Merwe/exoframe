var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// room.ts
var SIZE = 8;
var REFUSED = 4e3;
var SILENCE = 7e3;
var RETURN = 4e3;
var PING = 3e3;
var ALONE = 2 * 36e5;
var LONGEST = 12 * 36e5;
var LONGEST_MESSAGE = 32768;
var MESSAGES = { rate: 60, most: 240 };
var BYTES = { rate: 15e4, most: 5e5 };
var Room = class {
  static {
    __name(this, "Room");
  }
  people = /* @__PURE__ */ new Map();
  host = "";
  now;
  since;
  /** when there last were two people */
  shared;
  pinged = 0;
  constructor(now = Date.now) {
    this.now = now;
    this.since = this.shared = now();
  }
  /** Lets someone in, or back in after being cut off. `fresh` asks for a room nobody is in. Gives back what to call from then on. */
  enter(wire, id, key, fresh = false, ice) {
    const refuse2 = /* @__PURE__ */ __name((why) => void wire.close(REFUSED, why), "refuse");
    let p = this.people.get(id);
    if (!/^\w{8,40}$/.test(id) || !/^\w{8,40}$/.test(key) || p && p.key !== key) return refuse2("denied");
    if (!p && fresh && this.people.size) return refuse2("taken");
    if (!p && this.people.size >= SIZE) {
      const cut = [...this.people.values()].find((q) => !q.wire);
      if (!cut) return refuse2("full");
      this.remove(cut);
    }
    const now = this.now();
    p?.wire?.close(1e3, "replaced");
    p ??= { id, key, heard: now, counted: now, messages: MESSAGES.most, bytes: BYTES.most };
    Object.assign(p, { wire, heard: now });
    this.people.set(id, p);
    this.host ||= id;
    if (this.people.size > 1) this.shared = now;
    this.tell(p, { hi: id, host: this.host, people: [...this.people.keys()], ice });
    this.others(p, { in: id });
    const person = p;
    return {
      hear: /* @__PURE__ */ __name((text) => void (person.wire === wire && this.hear(person, text)), "hear"),
      /** The connection is gone: `left` when they closed it themselves. */
      lost: /* @__PURE__ */ __name((left) => {
        if (person.wire !== wire) return;
        person.wire = void 0;
        if (left) this.remove(person);
        else person.heard = Math.min(person.heard, this.now() - SILENCE + RETURN);
      }, "lost")
    };
  }
  /** To be called about once a second. */
  tick() {
    const now = this.now();
    for (const p of [...this.people.values()]) if (now - p.heard > SILENCE) this.remove(p);
    if (this.people.size > 1) this.shared = now;
    if (now - this.shared > ALONE || now - this.since > LONGEST) for (const p of [...this.people.values()]) this.remove(p, "idle");
    if (now - this.pinged < PING) return;
    this.pinged = now;
    for (const p of this.people.values()) this.tell(p, {});
  }
  hear(p, text) {
    const now = this.now();
    const since = (now - p.counted) / 1e3;
    p.counted = p.heard = now;
    p.messages = Math.min(MESSAGES.most, p.messages + since * MESSAGES.rate) - 1;
    p.bytes = Math.min(BYTES.most, p.bytes + since * BYTES.rate) - text.length;
    if (p.messages < 0 || p.bytes < 0 || text.length > LONGEST_MESSAGE) return this.remove(p, "flood");
    const mail = /* @__PURE__ */ new Map();
    try {
      for (const [ids, item] of JSON.parse(text).say ?? []) {
        for (const id of new Set(ids)) if (id !== p.id && this.people.has(id)) mail.set(id, [...mail.get(id) ?? [], item]);
      }
    } catch {
      return this.remove(p, "denied");
    }
    for (const [id, say] of mail) this.tell(this.people.get(id), { from: p.id, say });
  }
  remove(p, why) {
    this.people.delete(p.id);
    if (why) p.wire?.close(REFUSED, why);
    else p.wire?.close(1011, "silent");
    p.wire = void 0;
    if (this.host === p.id) this.host = ([...this.people.values()].find((q) => q.wire) ?? this.people.values().next().value)?.id ?? "";
    this.others(p, { out: p.id, host: this.host });
  }
  tell(p, message) {
    try {
      p.wire?.send(JSON.stringify(message));
    } catch {
    }
  }
  others(p, message) {
    for (const q of [...this.people.values()]) if (q !== p) this.tell(q, message);
  }
};

// worker.ts
function refuse(why) {
  const [theirs, ours] = Object.values(new WebSocketPair());
  ours.accept();
  ours.close(why === "error" ? 1011 : REFUSED, why);
  return new Response(null, { status: 101, webSocket: theirs });
}
__name(refuse, "refuse");
var worker_default = {
  async fetch(request, env) {
    const code = /^\/room\/([A-Z0-9]{4})$/.exec(new URL(request.url).pathname)?.[1];
    if (!code || request.headers.get("Upgrade") !== "websocket") return new Response("Exoframe rooms", { status: code ? 426 : 404 });
    const from = request.headers.get("Origin") ?? "";
    if (from !== env.SITE && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(from)) return new Response("Not from here", { status: 403 });
    const { success } = await env.KNOCKS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "" });
    if (!success) return refuse("flood");
    try {
      return await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    } catch (e) {
      return refuse(/free tier/i.test(String(e)) ? "spent" : "error");
    }
  }
};
var RoomObject = class {
  static {
    __name(this, "RoomObject");
  }
  room = new Room();
  timer;
  ice;
  env;
  constructor(_, env) {
    this.env = env;
  }
  async fetch(request) {
    const ask = new URL(request.url).searchParams;
    const ice = await this.relays();
    if (!this.room.people.size) this.room = new Room();
    const [theirs, ours] = Object.values(new WebSocketPair());
    ours.accept();
    const visit = this.room.enter(ours, ask.get("id") ?? "", ask.get("key") ?? "", ask.has("new"), ice);
    if (visit) {
      ours.addEventListener("message", (e) => visit.hear(typeof e.data === "string" ? e.data : ""));
      ours.addEventListener("close", (e) => (visit.lost(e.code === 1e3 || e.code === 1001), this.rest()));
      ours.addEventListener("error", () => (visit.lost(false), this.rest()));
      this.timer ??= setInterval(() => (this.room.tick(), this.rest()), 1e3);
    }
    return new Response(null, { status: 101, webSocket: theirs });
  }
  /** With nobody left, the timer stops and Cloudflare clears the room away. */
  rest() {
    if (this.room.people.size) return;
    clearInterval(this.timer);
    this.timer = void 0;
  }
  /** Addresses and a short-lived password for Cloudflare's relay, when the owner has set one up. */
  async relays() {
    const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: token } = this.env;
    if (!id || !token) return;
    if (this.ice && Date.now() < this.ice.until) return this.ice.servers;
    try {
      const answer = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: '{"ttl":86400}',
        signal: AbortSignal.timeout(2e3)
      });
      const { iceServers } = await answer.json();
      if (iceServers) this.ice = { servers: iceServers, until: Date.now() + 11 * 36e5 };
      return iceServers;
    } catch {
    }
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-akSs83/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-akSs83/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  RoomObject,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
