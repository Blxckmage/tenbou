import { type Game, isGame } from "../shared/game";
import {
  generateRoomCode,
  isRoomCode,
  RoomServer,
  type RoomPersistedState,
  type RoomStore,
} from "../shared/room";

interface Env {
  ROOMS: DurableObjectNamespace;
  RATE_LIMITER: DurableObjectNamespace;
  // Static frontend (dist/) served by this same Worker; see the assets
  // binding in wrangler.jsonc. Everything that is not /rooms is the PWA.
  ASSETS: Fetcher;
}

const ROOM_CREATE_LIMIT = 10;
const ROOM_CREATE_WINDOW_MS = 60 * 60 * 1000;

type RateLimitWindow = { count: number; resetAt: number };

/**
 * Rate limiting: max 10 rooms per IP per hour.
 * Returns true if request should be allowed, false if rate limit exceeded.
 * Each IP maps to one RateLimiter Durable Object, which serializes the
 * read-increment-write so concurrent POST /rooms cannot bypass the cap.
 */
async function checkRateLimit(ip: string, env: Env): Promise<boolean> {
  const stub = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(ip));
  const response = await stub.fetch("https://rate-limit/check", {
    method: "POST",
  });
  return response.ok;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// The deployed frontend (Cloudflare Pages) and this Worker
// (workers.dev) are different origins, so browser calls to POST /rooms
// need CORS. The Room Code is the only credential and no cookies are
// involved, so a wildcard origin is safe here. WebSocket upgrades are
// not subject to CORS and pass through untouched either way.
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith("/rooms")) {
      return env.ASSETS.fetch(request);
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const response = await handleRoomRequest(request, env);
    const wrapped = new Response(response.body, response);
    for (const [name, value] of Object.entries(CORS_HEADERS)) {
      wrapped.headers.set(name, value);
    }
    return wrapped;
  },
};

async function handleRoomRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === "POST" && url.pathname === "/rooms") {
    // Rate limit: extract client IP from CF-Connecting-IP header
    const clientIp = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const allowed = await checkRateLimit(clientIp, env);

    if (!allowed) {
      return new Response(
        JSON.stringify({ error: "Rate limit exceeded. Max 10 rooms per hour." }),
        { status: 429, headers: { "content-type": "application/json" } },
      );
    }

    let game: unknown;
    try {
      game = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }
    if (!isGame(game)) {
      return new Response("Invalid Game", { status: 400 });
    }
    // A generated code can collide with a live Room; regenerate instead of
    // failing the creator, and only report the conflict when every attempt
    // collided (#35).
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const init = await stub.fetch("https://room/init", {
        method: "POST",
        body: JSON.stringify(game),
      });
      if (init.ok) {
        return json({ code });
      }
      if (init.status !== 409) {
        break;
      }
    }
    return new Response("Room conflict", { status: 409 });
  }

  const match = url.pathname.match(/^\/rooms\/([^/]+)(\/ws)?$/);
  if (!match || !isRoomCode(match[1])) {
    return new Response("Not found", { status: 404 });
  }
  return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
}

// One instance per client IP. Durable Object requests run against private
// storage; blockConcurrencyWhile keeps the count atomic across the await
// gap between get and put, matching the previous KV window: 10 creates,
// then a 1-hour TTL refreshed on each allowed create.
export class RateLimiter {
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(_request: Request): Promise<Response> {
    const allowed = await this.state.blockConcurrencyWhile(() =>
      this.consume(),
    );
    return new Response(null, { status: allowed ? 204 : 429 });
  }

  async alarm() {
    await this.state.storage.deleteAll();
  }

  private async consume(): Promise<boolean> {
    const now = Date.now();
    const stored = await this.state.storage.get<RateLimitWindow>("window");
    const count = stored != null && stored.resetAt > now ? stored.count : 0;
    if (count >= ROOM_CREATE_LIMIT) {
      return false;
    }
    const resetAt = now + ROOM_CREATE_WINDOW_MS;
    await this.state.storage.put("window", { count: count + 1, resetAt });
    await this.state.storage.setAlarm(resetAt);
    return true;
  }
}

export class Room {
  private state: DurableObjectState;
  private store: RoomStore;
  private server: RoomServer;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.store = {
      get: () => state.storage.get<Game>("game"),
      set: (game) => state.storage.put("game", game),
    };
    this.server = this.makeServer();
  }

  private makeServer(): RoomServer {
    const state = this.state;
    return new RoomServer(this.store, () => state.getWebSockets(), {
      expiry: {
        get: () => state.storage.get<number>("expiresAt"),
        set: (expiresAt) => state.storage.put("expiresAt", expiresAt),
      },
      state: {
        get: () => state.storage.get<RoomPersistedState>("state"),
        set: (persisted) => state.storage.put("state", persisted),
      },
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/init" && request.method === "POST") {
      if ((await this.store.get()) != null) {
        return new Response("Room exists", { status: 409 });
      }
      let game: unknown;
      try {
        game = await request.json();
      } catch {
        return new Response("Invalid JSON", { status: 400 });
      }
      if (!isGame(game)) {
        return new Response("Invalid Game", { status: 400 });
      }
      await this.store.set(game);
      await this.scheduleAlarm();
      return json({ ok: true });
    }

    if (url.pathname.endsWith("/ws")) {
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      // Mark the socket as accepted with no ClientId yet. Hibernation can
      // wipe the in-memory map before hello; deserializeAttachment() then
      // distinguishes this unbound socket from a pre-#49 socket that has
      // no attachment at all. Identity is written later in connect/receive
      // — not here, and not from webSocketOpen (absent from Cloudflare's
      // Durable Object handler types; open-time frames never arrive).
      pair[1].serializeAttachment({ clientId: null });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (request.method === "GET") {
      await this.server.start();
      if (this.server.isExpired()) {
        return new Response("Room expired", { status: 410 });
      }
      const game = await this.store.get();
      return game ? json(game) : new Response("Not found", { status: 404 });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketOpen(socket: WebSocket) {
    await this.server.start();
    this.server.connect(socket);
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    await this.server.receive(
      socket,
      typeof message === "string" ? message : "",
    );
    await this.scheduleAlarm();
  }

  async alarm() {
    await this.server.expire();
    await this.scheduleAlarm();
    // An expired Room leaves nothing behind: game, deadline and persisted
    // state all go, so the code can be created again (#35). After
    // scheduling, so start() inside scheduleAlarm cannot rewrite defaults.
    // The server is then recreated: its in-memory state is the expired
    // Room's, and a reused instance would persist it into the fresh Room.
    if (this.server.isExpired()) {
      await this.state.storage.deleteAll();
      this.server = this.makeServer();
      // expire() already cleared attachments. Close leftover sockets so a
      // Room recreated on this Durable Object cannot see an old phone-N.
      for (const socket of this.state.getWebSockets()) {
        socket.close();
      }
    }
  }

  private async scheduleAlarm() {
    await this.server.start();
    const at = this.server.alarmAt;
    if (at == null) {
      await this.state.storage.deleteAlarm();
    } else {
      await this.state.storage.setAlarm(at);
    }
  }

  async webSocketClose(socket: WebSocket) {
    await this.server.disconnect(socket);
    await this.scheduleAlarm();
    socket.close();
  }

  async webSocketError(socket: WebSocket) {
    await this.server.disconnect(socket);
    await this.scheduleAlarm();
    socket.close();
  }
}
