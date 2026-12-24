import { Effect, Option } from "effect";
import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DefaultSettings, type Game, newGame } from "../../shared/game";
import {
  nicknameOf,
  ROOM_TTL_MS,
  type RoomExpiryStore,
  RoomServer,
  type RoomSocket,
  type RoomStore,
  type Wind,
} from "../../shared/room";
import { NICKNAME_STORAGE_KEY } from "../lib/nickname";
import { repository as localRepository } from "./dexie/db";
import {
  createRoom as createRoomOnServer,
  remoteRepository,
  roomLink,
  type RoomRepository,
} from "./remote";
import {
  acquireRoomRepository,
  releaseRoomRepository,
  resetRoomSession,
  retainRoomRepository,
} from "./roomSession";

const game: Game = {
  bottomWind: "1",
  round: 1,
  roundWind: "1",
  repeats: 0,
  scores: [25000, 25000, 25000, 25000],
  riichiSticks: 0,
  riichi: [false, false, false, false],
  settings: DefaultSettings,
};

// The five mutations #3 requires to broadcast, expressed as the Game a Client
// writes through IRepository.
const mutations: Array<[string, Game]> = [
  ["a win", { ...game, scores: [30000, 24000, 21000, 25000] }],
  ["a draw", { ...game, round: 3, repeats: 1 }],
  [
    "a riichi toggle",
    { ...game, riichi: [false, true, false, false], riichiSticks: 2 },
  ],
  ["a manual score edit", { ...game, scores: [25500, 24500, 25000, 25000] }],
  ["a round advance", { ...game, round: 2, roundWind: "2" }],
];

const servers = new Map<string, RoomServer>();
const peers = new Map<string, RoomSocket[]>();
let now = 0;

function createRoom(
  code: string,
  initial: Game = game,
  expiry?: RoomExpiryStore,
): void {
  let current = initial;
  const store: RoomStore = {
    get: () => Promise.resolve(current),
    set: (next) => {
      current = next;
      return Promise.resolve();
    },
  };
  servers.set(
    code,
    new RoomServer(store, () => peers.get(code) ?? [], {
      now: () => now,
      expiry,
    }),
  );
}

function memoryExpiry(): RoomExpiryStore {
  let current: number | undefined;
  return {
    get: () => Promise.resolve(current),
    set: (next) => {
      current = next;
      return Promise.resolve();
    },
  };
}

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  private code: string;
  private server: RoomServer | undefined;
  private serverSocket: RoomSocket;

  constructor(url: string) {
    this.code = url.split("/")[2];
    connections.push(this);
    this.server = servers.get(this.code);
    this.serverSocket = {
      send: (data) => queueMicrotask(() => this.onmessage?.({ data })),
    };
    const connected = peers.get(this.code) ?? [];
    connected.push(this.serverSocket);
    peers.set(this.code, connected);
    void this.server?.connect(this.serverSocket);
    queueMicrotask(() => {
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.();
    });
  }

  send(data: string) {
    this.sent.push(data);
    const server = this.server;
    queueMicrotask(() => {
      if (server) {
        void server.receive(this.serverSocket, data);
      } else {
        this.onmessage?.({
          data: JSON.stringify({ t: "error", code: "room-not-found" }),
        });
      }
    });
  }

  close() {
    const finish = () => {
      if (this.readyState === FakeWebSocket.CLOSED) {
        return;
      }
      this.readyState = FakeWebSocket.CLOSED;
      const connected = (peers.get(this.code) ?? []).filter(
        (socket) => socket !== this.serverSocket,
      );
      peers.set(this.code, connected);
      void this.server?.disconnect(this.serverSocket);
      this.onclose?.();
    };
    // Browser WebSocket.close() is asynchronous: the socket stays live on
    // the server until the close handshake finishes. Tests that need that
    // race set closeDelayMs; others keep the historical synchronous close.
    if (closeDelayMs > 0) {
      this.readyState = FakeWebSocket.CLOSING;
      setTimeout(finish, closeDelayMs);
      return;
    }
    finish();
  }

  get roomCode(): string {
    return this.code;
  }
}

const connections: FakeWebSocket[] = [];
let closeDelayMs = 0;

// A real drop: the socket closes, the server releases its Pen, and the Client
// gets onclose. No repository method is called, so no retry is forced yet.
function dropConnection(code: string): void {
  connections
    .filter((socket) => socket.roomCode === code)
    .at(-1)
    ?.close();
}

// Advance the Room while a Client cannot see the broadcast, the way a phone
// with a dropped connection falls behind. No storage is read or written here:
// the write goes through the same protocol message any other Client sends.
const silentlyAdvanced = new Map<string, number>();

async function advanceRoomSilently(code: string, game: Game): Promise<void> {
  const server = servers.get(code)!;
  const connected = peers.get(code) ?? [];
  peers.set(code, []);
  // A version-less write is now refused and resynced (#50), so the silent
  // advance must name the Room's current Version like a real Client.
  const version = silentlyAdvanced.get(code) ?? 0;
  silentlyAdvanced.set(code, version + 1);
  try {
    await server.receive(
      { send: () => {} },
      JSON.stringify({ t: "one-tap", game, version }),
    );
  } finally {
    peers.set(code, connected);
  }
}

const originalWebSocket = globalThis.WebSocket;
const opened: RoomRepository[] = [];

// A Nickname belongs to a device, so each Client in a test needs its own
// localStorage value before its socket opens and sends hello.
function rememberNickname(nickname: string | undefined): void {
  // One stubbed profile per persona: switching persona is switching device,
  // so the whole store resets; within a persona every key (Nickname and any
  // per-Room ClientId alike) survives repository recreation, like a reload.
  const stored = new Map<string, string>();
  if (nickname !== undefined) {
    stored.set(NICKNAME_STORAGE_KEY, nickname);
  }
  vi.stubGlobal(
    "localStorage",
    nickname === undefined
      ? undefined
      : {
          getItem: (key: string) => stored.get(key) ?? null,
          setItem: (key: string, value: string) => {
            stored.set(key, value);
          },
          removeItem: (key: string) => {
            stored.delete(key);
          },
        },
  );
}

function connect(code: string, proposedSeat?: string): RoomRepository {
  // Type guard: validate proposedSeat is a valid Wind ("1" | "2" | "3" | "4")
  const validSeat = proposedSeat && ["1", "2", "3", "4"].includes(proposedSeat)
    ? (proposedSeat as Wind)
    : undefined;
  const repository = remoteRepository(code, validSeat);
  opened.push(repository);
  return repository;
}

function expireRoom(code: string): void {
  now += 30_000;
  void servers.get(code)?.expire();
}

beforeEach(() => {
  now = 0;
  closeDelayMs = 0;
  servers.clear();
  silentlyAdvanced.clear();
  peers.clear();
  connections.length = 0;
  // Default to a nickname for tests unless explicitly overridden
  rememberNickname("TestPlayer");
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
});

afterEach(() => {
  closeDelayMs = 0;
  resetRoomSession();
  for (const repository of opened) {
    repository.close();
  }
  opened.length = 0;
  vi.unstubAllGlobals();
  globalThis.WebSocket = originalWebSocket;
});

describe("remote repository against an in-memory room server", () => {
  it("joins a Room and sees its current Compass", async () => {
    createRoom("ABCDEF");

    expect(await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"))).toEqual(Option.some(game));
  });

  it("broadcasts a score change to a second Client", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(game));

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await Effect.runPromise(first.setGame("ABCDEF", updated));

    await vi.waitFor(async () => {
      expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(updated));
    });
  });

  it.each(mutations)(
    "broadcasts %s to another phone",
    async (_name, updated) => {
      createRoom("ABCDEF");
      const first = connect("ABCDEF");
      const second = connect("ABCDEF");
      expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
      expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(game));

      await Effect.runPromise(first.setGame("ABCDEF", updated));

      await vi.waitFor(async () => {
        expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(updated));
      });
    },
  );

  it("broadcasts a house-rules change to another phone", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    const settings = { ...DefaultSettings, kiriageMangan: true };

    await Effect.runPromise(first.setSettings("ABCDEF", settings));

    await vi.waitFor(async () => {
      const current = await Effect.runPromise(second.getGame("ABCDEF"));
      expect(Option.map(current, (g) => g.settings)).toEqual(Option.some(settings));
    });
  });

  it("restores the current Compass after a phone reload", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await Effect.runPromise(first.setGame("ABCDEF", updated));
    first.close();

    const reloaded = connect("ABCDEF");
    expect(await Effect.runPromise(reloaded.getGame("ABCDEF"))).toEqual(Option.some(updated));
  });

  it("rebinds to its previous Client after a full page reload, without accumulating presence entries", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF", "1");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    const firstId = first.getPen().clientId;
    expect(firstId).not.toBe(null);
    expect(first.getPresence()).toEqual([
      { clientId: firstId, nickname: "TestPlayer" },
    ]);
    expect(first.getSeats()).toEqual([{ clientId: firstId, seat: "1" }]);

    // A browser reload: the page and its repository are gone, the device
    // storage (Nickname, and whatever identity it remembered) is not.
    first.close();

    const reloaded = connect("ABCDEF", "1");
    expect(await Effect.runPromise(reloaded.getGame("ABCDEF"))).toEqual(Option.some(game));
    // The returning device is its previous Client again: same ClientId, so
    // exactly one presence entry and its Seat, not a fresh stranger.
    expect(reloaded.getPen().clientId).toBe(firstId);
    expect(reloaded.getPresence()).toEqual([
      { clientId: firstId, nickname: "TestPlayer" },
    ]);
    expect(reloaded.getSeats()).toEqual([{ clientId: firstId, seat: "1" }]);
    reloaded.close();

    // Repeated reloads still converge on the one entry — never one extra
    // copy per reload.
    const again = connect("ABCDEF", "1");
    expect(await Effect.runPromise(again.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(again.getPen().clientId).toBe(firstId);
    expect(again.getPresence()).toEqual([
      { clientId: firstId, nickname: "TestPlayer" },
    ]);
    expect(again.getSeats()).toEqual([{ clientId: firstId, seat: "1" }]);
  });

  it("leaves the local Compass data intact after leaving a Room", async () => {
    await Effect.runPromise(localRepository.setGame("$tools", game));
    createRoom("ABCDEF");
    const room = connect("ABCDEF");
    expect(await Effect.runPromise(room.getGame("ABCDEF"))).toEqual(Option.some(game));
    room.close();

    expect(await Effect.runPromise(localRepository.getGame("$tools"))).toEqual(Option.some(game));
  });

  it("reports an unknown Room Code as absent", async () => {
    expect(await Effect.runPromise(connect("ZZZZZZ").getGame("ZZZZZZ"))).toEqual(Option.none());
  });

  it("names an expired Room Code as expired, not missing", async () => {
    createRoom("ABCDEF", game, memoryExpiry());
    const client = connect("ABCDEF");
    expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.some(game));

    now = ROOM_TTL_MS;
    await servers.get("ABCDEF")!.expire();

    await vi.waitFor(() =>
      expect(client.getStatus()).toEqual({ t: "expired" }),
    );
    expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.none());
  });
});

describe("starting a new Game from inside a Room", () => {
  it("creates a new Room with the same settings and leaves the old Room reachable", async () => {
    const codes = ["AAAAA2", "AAAAA3"];
    let next = 0;
    vi.stubGlobal("window", {
      location: { origin: "https://example.test", pathname: "/" },
    });
    vi.stubGlobal("fetch", (_url: string, init: { body: string }) => {
      const code = codes[next++];
      createRoom(code, JSON.parse(init.body) as Game);
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ code }),
      });
    });

    const current = {
      ...game,
      round: 2,
      scores: [30000, 24000, 21000, 25000],
    };
    const oldCode = await Effect.runPromise(createRoomOnServer(current));
    const fresh = newGame(current.settings);
    const newCode = await Effect.runPromise(createRoomOnServer(fresh));

    expect(newCode).not.toBe(oldCode);
    expect(roomLink(newCode)).toContain(newCode);
    expect(roomLink(newCode)).not.toBe(roomLink(oldCode));
    expect(await Effect.runPromise(connect(oldCode).getGame(oldCode))).toEqual(Option.some(current));
    expect(await Effect.runPromise(connect(newCode).getGame(newCode))).toEqual(Option.some(fresh));
    expect(fresh.settings).toEqual(current.settings);
  });
});

describe("the Pen at the repository seam", () => {
  it("gives the Pen to one Client and tells a second who holds it", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(game));

    expect(await Effect.runPromise(first.acquirePen())).toEqual({ ok: true });
    const denied = await Effect.runPromise(second.acquirePen());
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.holder).toBe(first.getPen().clientId);
      expect(second.getPen().deniedBy).toBe(denied.holder);
    }
  });

  it("releases the Pen so another Client may take it", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");

    await Effect.runPromise(first.acquirePen());
    await Effect.runPromise(first.releasePen());

    expect(await Effect.runPromise(second.acquirePen())).toEqual({ ok: true });
  });

  it("keeps showing the holder after a Viewer cancels an action", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(viewer.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());
    await vi.waitFor(() =>
      expect(viewer.getPen().holder).toBe(holder.getPen().clientId),
    );

    expect((await Effect.runPromise(viewer.acquirePen())).ok).toBe(false);
    await Effect.runPromise(viewer.releasePen());

    expect(viewer.getPen().holder).toBe(holder.getPen().clientId);
  });

  it("does not leave the Pen held if an action is cancelled before its grant lands", async () => {
    createRoom("ABCDEF");
    const client = connect("ABCDEF");
    await Effect.runPromise(client.getGame("ABCDEF"));

    const [acquired] = await Promise.all([
      Effect.runPromise(client.acquirePen()),
      Effect.runPromise(client.releasePen()),
    ]);

    expect(acquired.ok).toBe(true);
    await vi.waitFor(() => expect(client.getPen().holder).toBe(null));
  });

  it("refuses a one-tap action while another Client holds the Pen", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(viewer.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };

    await Effect.runPromise(viewer.setGame("ABCDEF", updated));

    expect(viewer.getPen().deniedBy).toBe(holder.getPen().clientId);
    expect(await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"))).toEqual(Option.some(game));
  });

  it("drops a silent holder and lets a Viewer acquire after 30 seconds", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(holder.acquirePen());

    expireRoom("ABCDEF");

    await vi.waitFor(() => expect(viewer.getPen().holder).toBe(null));
    expect(await Effect.runPromise(viewer.acquirePen())).toEqual({ ok: true });
  });

  it("takes over the Pen and tells the previous holder who won", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(viewer.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());

    expect(await Effect.runPromise(viewer.takeOverPen())).toEqual({ ok: true });

    await vi.waitFor(() =>
      expect(holder.getPen().deniedBy).toBe(viewer.getPen().clientId),
    );
  });

  it("marks the Pen as lost for its previous holder and clears the mark on the next grant", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(viewer.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());

    expect(await Effect.runPromise(viewer.takeOverPen())).toEqual({ ok: true });

    await vi.waitFor(() =>
      expect(holder.getPen().lostPenTo).toBe(viewer.getPen().clientId),
    );
    expect(holder.getPen().holder).toBe(viewer.getPen().clientId);

    await Effect.runPromise(viewer.releasePen());
    expect(await Effect.runPromise(holder.acquirePen())).toEqual({ ok: true });
    await vi.waitFor(() =>
      expect(holder.getPen().lostPenTo).toBe(null),
    );
  });

  it("resolves a superseded acquire as superseded, not blocked by the holder", async () => {
    createRoom("ABCDEF");
    const client = connect("ABCDEF");
    await Effect.runPromise(client.getGame("ABCDEF"));

    const first = Effect.runPromise(client.acquirePen());
    const second = Effect.runPromise(client.acquirePen());
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(firstResult).toEqual({ ok: false, holder: null, superseded: true });
    expect(secondResult).toEqual({ ok: true });
  });

  it("resolves two simultaneous Take overs to exactly one winner", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(first.getGame("ABCDEF"));
    await Effect.runPromise(second.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());
    await vi.waitFor(() =>
      expect(first.getPen().holder).toBe(holder.getPen().clientId),
    );
    await vi.waitFor(() =>
      expect(second.getPen().holder).toBe(holder.getPen().clientId),
    );

    const [firstResult, secondResult] = await Promise.all([
      Effect.runPromise(first.takeOverPen()),
      Effect.runPromise(second.takeOverPen()),
    ]);

    expect([firstResult.ok, secondResult.ok]).toEqual([true, false]);
    if (!secondResult.ok) {
      expect(secondResult.holder).toBe(first.getPen().clientId);
    }
  });
});

describe("stale writes at the repository seam", () => {
  it("refuses a stale write and replaces the Client's Game with the current one", async () => {
    createRoom("ABCDEF");
    const stale = connect("ABCDEF");
    expect(await Effect.runPromise(stale.getGame("ABCDEF"))).toEqual(Option.some(game));

    const current = { ...game, scores: [30000, 24000, 21000, 25000] };
    await advanceRoomSilently("ABCDEF", current);

    // This Client still writes from its old view, at the Version it knows.
    await Effect.runPromise(stale.setGame("ABCDEF", { ...game, scores: [1, 2, 3, 4] }));

    expect(await Effect.runPromise(stale.getGame("ABCDEF"))).toEqual(Option.some(current));
    expect(await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"))).toEqual(Option.some(current));
  });

  it("does not replay a refused write to the rest of the Room", async () => {
    createRoom("ABCDEF");
    const stale = connect("ABCDEF");
    expect(await Effect.runPromise(stale.getGame("ABCDEF"))).toEqual(Option.some(game));

    const current = { ...game, round: 3, repeats: 1 };
    await advanceRoomSilently("ABCDEF", current);
    const viewer = connect("ABCDEF");
    expect(await Effect.runPromise(viewer.getGame("ABCDEF"))).toEqual(Option.some(current));

    await Effect.runPromise(stale.setGame("ABCDEF", { ...game, scores: [1, 2, 3, 4] }));

    expect(await Effect.runPromise(viewer.getGame("ABCDEF"))).toEqual(Option.some(current));
    expect(await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"))).toEqual(Option.some(current));
  });
});

describe("reconnecting at the repository seam", () => {
  it("shows a reconnecting state, drops the Pen and blocks input", async () => {
    createRoom("ABCDEF");
    const client = connect("ABCDEF");
    expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(await Effect.runPromise(client.acquirePen())).toEqual({ ok: true });

    dropConnection("ABCDEF");

    expect(client.getStatus()).toEqual({ t: "reconnecting" });
    expect(client.getPen().holder).toBe(null);

    // No getGame first: that would open a fresh socket. A write attempted
    // while disconnected must be refused, never queued for later replay.
    await Effect.runPromise(client.setGame("ABCDEF", { ...game, scores: [1, 2, 3, 4] }));

    expect(await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"))).toEqual(Option.some(game));
  });

  it("resyncs to the current state on reconnect", async () => {
    createRoom("ABCDEF");
    const returning = connect("ABCDEF");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(game));

    dropConnection("ABCDEF");
    const other = connect("ABCDEF");
    expect(await Effect.runPromise(other.getGame("ABCDEF"))).toEqual(Option.some(game));
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await Effect.runPromise(other.setGame("ABCDEF", updated));

    // A repository call reconnects the dropped Client; the server sends its
    // current Game and Version, so it resyncs without rejoining the Room.
    await vi.waitFor(async () => {
      expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(updated));
      expect(returning.getStatus()).toEqual({ t: "connected" });
    });
  });

  it("resyncs, never not-found, when the Pen holder drops during a score update (#47)", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF", "1");
    expect(await Effect.runPromise(holder.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(await Effect.runPromise(holder.acquirePen())).toEqual({ ok: true });

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    // Score update in flight, then the holder's socket drops before its
    // reply lands: the write is cancelled locally, never replayed.
    const update = Effect.runPromise(holder.setGame("ABCDEF", updated));
    dropConnection("ABCDEF");
    await update;

    expect(holder.getStatus()).toEqual({ t: "reconnecting" });

    holder.getPresence(); // reconnect the way a repository call does
    await vi.waitFor(() =>
      expect(holder.getStatus()).toEqual({ t: "connected" }),
    );

    // Resynced from the reconnect hello: the Game matches the Room's
    // authoritative one (scores intact, whether or not the dropped write
    // landed), and the Room was never reported missing.
    const authoritative = await Effect.runPromise(connect("ABCDEF").getGame("ABCDEF"));
    expect(await Effect.runPromise(holder.getGame("ABCDEF"))).toEqual(authoritative);
    expect(holder.getStatus()).not.toEqual({ t: "not-found" });
  });

  it("presents its previous ClientId in hello when it reconnects", async () => {
    createRoom("ABCDEF");
    const returning = connect("ABCDEF");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(game));
    const previousId = returning.getPen().clientId;
    expect(previousId).not.toBe(null);
    const stored = JSON.parse(
      globalThis.localStorage?.getItem("tenbou.room-client:ABCDEF") ?? "null",
    ) as { clientId: string; token: string };

    dropConnection("ABCDEF");
    // getPresence forces the reconnect the way a repository call does.
    returning.getPresence();

    await vi.waitFor(() => {
      const reopened = connections.at(-1)!;
      const hello = reopened.sent
        .map(
          (data) =>
            JSON.parse(data) as { t: string; clientId?: string; token?: string },
        )
        .find((message) => message.t === "hello");
      expect(hello?.clientId).toBe(previousId);
      expect(hello?.token).toBe(stored.token);
    });
  });

  it("stores the welcomed ClientId and token together", async () => {
    createRoom("ABCDEF");
    const client = connect("ABCDEF");
    expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.some(game));
    const stored = JSON.parse(
      globalThis.localStorage?.getItem("tenbou.room-client:ABCDEF") ?? "null",
    ) as { clientId: string; token: string };
    expect(stored.clientId).toBe(client.getPen().clientId);
    expect(stored.token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("rebinds after a socket drop so reconnect leaves a single presence entry and Seat", async () => {
    createRoom("ABCDEF");
    const returning = connect("ABCDEF", "2");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(game));
    const previousId = returning.getPen().clientId;
    expect(previousId).not.toBe(null);

    dropConnection("ABCDEF");
    returning.getPresence(); // forces the reconnect the way a repository call does

    await vi.waitFor(() => {
      expect(returning.getPen().clientId).toBe(previousId);
      expect(returning.getPresence()).toEqual([
        { clientId: previousId, nickname: "TestPlayer" },
      ]);
      expect(returning.getSeats()).toEqual([
        { clientId: previousId, seat: "2" },
      ]);
    });
  });

  it("never sends a superseded queued request after reconnecting", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const client = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(client.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());
    const holderId = holder.getPen().clientId;

    dropConnection("ABCDEF");
    // Issued back to back while disconnected: the takeover queues, then
    // the acquire supersedes it before the socket reopens.
    const takeover = Effect.runPromise(client.takeOverPen());
    const acquire = Effect.runPromise(client.acquirePen());
    const [takeoverResult, acquireResult] = await Promise.all([
      takeover,
      acquire,
    ]);

    expect(takeoverResult).toEqual({
      ok: false,
      holder: null,
      superseded: true,
    });
    // Only the acquire was ever sent, and the holder kept the Pen.
    expect(acquireResult).toEqual({ ok: false, holder: holderId });
    expect(holder.getPen().lostPenTo).toBe(null);
    expect(holder.getPen().holder).toBe(holderId);
  });

  it("never sends a queued request cancelled by a socket drop", async () => {
    createRoom("ABCDEF");
    const holder = connect("ABCDEF");
    const client = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    await Effect.runPromise(client.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());
    const holderId = holder.getPen().clientId;

    dropConnection("ABCDEF");
    // Queue a takeover on the reconnecting socket, then drop that socket
    // too: the queued takeover is cancelled by the drop and must not be
    // flushed when the Client next connects.
    const takeover = Effect.runPromise(client.takeOverPen());
    dropConnection("ABCDEF");
    const takeoverResult = await takeover;
    expect(takeoverResult).toEqual({ ok: false, holder: null });

    client.getPresence(); // reconnect
    await vi.waitFor(() =>
      expect(client.getStatus()).toEqual({ t: "connected" }),
    );
    expect(holder.getPen().holder).toBe(holderId);
    expect(holder.getPen().lostPenTo).toBe(null);
  });
});

describe("Presence and Nickname at the repository seam", () => {
  it("broadcasts every Client's chosen Nickname in the presence list", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(game));

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await Effect.runPromise(first.setGame("ABCDEF", updated));

    await vi.waitFor(async () => {
      expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(updated));
    });
  });

  it("shows the Pen holder's Nickname on the badge label", async () => {
    createRoom("ABCDEF");
    rememberNickname("Alice");
    const holder = connect("ABCDEF");
    await Effect.runPromise(holder.getGame("ABCDEF"));
    rememberNickname("Bob");
    const viewer = connect("ABCDEF");
    await Effect.runPromise(viewer.getGame("ABCDEF"));
    await Effect.runPromise(holder.acquirePen());

    await vi.waitFor(() =>
      expect(viewer.getPen().deniedBy).toBe(holder.getPen().clientId),
    );
    expect(nicknameOf(viewer.getPresence(), viewer.getPen().deniedBy)).toBe(
      "Alice",
    );
  });

  it("keeps a Nickname a label: it grants no Pen and selects no Seat", async () => {
    createRoom("ABCDEF");
    rememberNickname("Same Name");
    const first = connect("ABCDEF");
    await Effect.runPromise(first.getGame("ABCDEF"));
    const second = connect("ABCDEF");
    await Effect.runPromise(second.getGame("ABCDEF"));

    expect(await Effect.runPromise(first.acquirePen())).toEqual({ ok: true });
    expect((await Effect.runPromise(second.acquirePen())).ok).toBe(false);
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(first.getPresence()).toEqual([
      { clientId: first.getPen().clientId, nickname: "Same Name" },
      { clientId: second.getPen().clientId, nickname: "Same Name" },
    ]);
  });
});

describe("joining a Room without a device Nickname (#35)", () => {
  it("asks for a Nickname in-flow instead of dying on invalid-message", async () => {
    rememberNickname(undefined);
    createRoom("ABCDEF");
    const client = connect("ABCDEF");
    client.getPresence(); // forces the lazy connection, like a hook would

    await vi.waitFor(() =>
      expect(client.getStatus()).toEqual({ t: "nickname-required" }),
    );

    // No hello was sent, so this Client is not in presence yet.
    rememberNickname("Alice");
    const other = connect("ABCDEF");
    expect(await Effect.runPromise(other.getGame("ABCDEF"))).toEqual(Option.some(game));
    await vi.waitFor(() =>
      expect(other.getPresence().map((entry) => entry.nickname)).toEqual([
        "Alice",
      ]),
    );

    client.setNickname("Bob");

    await vi.waitFor(() =>
      expect(client.getStatus()).toEqual({ t: "connected" }),
    );
    await vi.waitFor(() =>
      expect(
        client
          .getPresence()
          .map((entry) => entry.nickname)
          .sort(),
      ).toEqual(["Alice", "Bob"]),
    );
    expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.some(game));
  });

  it("reports a protocol mismatch distinctly so the Room page can ask for a reload", async () => {
    const rejecting = {
      connect: (socket: RoomSocket) => {
        socket.send(
          JSON.stringify({
            t: "welcome",
            clientId: "phone-1",
            token: "00".repeat(16),
          }),
        );
        return "phone-1";
      },
      receive: async (socket: RoomSocket) => {
        socket.send(JSON.stringify({ t: "error", code: "protocol-mismatch" }));
      },
      disconnect: async () => {},
    };
    servers.set("ABCDEF", rejecting as unknown as RoomServer);

    const client = connect("ABCDEF");
    client.getPresence(); // forces the lazy connection, like a hook would

    await vi.waitFor(() =>
      expect(client.getStatus()).toEqual({ t: "protocol-mismatch" }),
    );
  });
});

describe("Seats at the repository seam", () => {
  it("returns the seat each Client owns, keyed by ClientId", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF", "1");
    await Effect.runPromise(first.getGame("ABCDEF"));
    expect(first.getSeats()).toEqual([{ clientId: "phone-1", seat: "1" }]);

    const second = connect("ABCDEF", "2");
    await Effect.runPromise(second.getGame("ABCDEF"));

    expect(second.getSeats()).toEqual([
      { clientId: "phone-1", seat: "1" },
      { clientId: "phone-2", seat: "2" },
    ]);
  });

  it("shows every Seat to every Client, not only the Pen holder", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF", "1");
    const second = connect("ABCDEF", "2");
    await Effect.runPromise(first.getGame("ABCDEF"));
    await Effect.runPromise(second.getGame("ABCDEF"));

    const all = [
      { clientId: "phone-1", seat: "1" },
      { clientId: "phone-2", seat: "2" },
    ];
    
    // Wait for both clients to receive complete seat snapshot
    await vi.waitFor(() => {
      expect(first.getSeats()).toEqual(all);
      expect(second.getSeats()).toEqual(all);
    });
  });

  it("reports a rejected Seat proposal without failing the Room", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF", "1");
    await Effect.runPromise(first.getGame("ABCDEF"));

    const second = connect("ABCDEF", "1");
    // The Room lives, so the rejected Client still resyncs its Game (#47);
    // only the seat-taken status marks the refused proposal.
    expect(await Effect.runPromise(second.getGame("ABCDEF"))).toEqual(Option.some(game));

    await vi.waitFor(() =>
      expect(second.getStatus()).toEqual({ t: "seat-taken" }),
    );
  });

  it("resyncs a returning device whose seat is still ghost-held by its dropped socket (#47)", async () => {
    createRoom("ABCDEF");
    const seated: RoomRepository[] = [];
    for (const seat of ["1", "2", "3", "4"] as const) {
      const client = connect("ABCDEF", seat);
      expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(Option.some(game));
      seated.push(client);
    }
    const returning = seated[3];
    const ghostId = returning.getPen().clientId;
    expect(ghostId).not.toBe(null);

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await Effect.runPromise(seated[0].setGame("ABCDEF", updated));
    await vi.waitFor(async () =>
      expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(updated)),
    );

    // Reload/reopen while the old socket is still open (the ghost): a fresh
    // repository for the same device storage re-proposes seat "4". The
    // rebind is refused while the ghost socket lives, so the seat is taken —
    // but the living Room must still resync the current Game.
    const reloaded = connect("ABCDEF", "4");
    expect(await Effect.runPromise(reloaded.getGame("ABCDEF"))).toEqual(Option.some(updated));
    await vi.waitFor(() =>
      expect(reloaded.getStatus()).toEqual({ t: "seat-taken" }),
    );
    expect(reloaded.getSeats()).toHaveLength(4);
    expect(reloaded.getSeats()).toContainEqual({ clientId: ghostId, seat: "4" });
    // Never the terminal none that Compass renders as "does not exist".
    expect(await Effect.runPromise(reloaded.getGame("ABCDEF"))).toEqual(Option.some(updated));
  });

  it("keeps its stored ClientId when rebind is refused by a live ghost socket, then rebinds once the ghost goes (#46)", async () => {
    createRoom("ABCDEF");
    // Socket A: this device, seated, still open (the ghost).
    const ghost = connect("ABCDEF", "1");
    expect(await Effect.runPromise(ghost.getGame("ABCDEF"))).toEqual(Option.some(game));
    const originalId = ghost.getPen().clientId;
    expect(originalId).not.toBe(null);
    // Key mirrors clientIdStorageKey in remote.ts.
    const storedPair = () =>
      JSON.parse(
        globalThis.localStorage?.getItem("tenbou.room-client:ABCDEF") ?? "null",
      ) as { clientId: string; token: string };
    const originalPair = storedPair();
    expect(originalPair.clientId).toBe(originalId);

    // Same device storage, fresh repository (a reload) while A is still
    // live: it presents the stored id, the rebind is refused, and its Seat
    // proposal is taken — but the living Room still resyncs its Game (#47).
    const returning = connect("ABCDEF", "1");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(game));
    await vi.waitFor(() =>
      expect(returning.getStatus()).toEqual({ t: "seat-taken" }),
    );
    // The stranger welcome must not overwrite the stored identity, and
    // must not mix the original ClientId with the stranger's token.
    expect(returning.getPen().clientId).not.toBe(originalId);
    expect(storedPair()).toEqual(originalPair);

    // The ghost goes away; the returning device reconnects and presents the
    // original id again, so it rebinds to its own Client and Seat.
    ghost.close();
    dropConnection("ABCDEF");
    returning.getPresence(); // forces the reconnect the way a repository call does

    await vi.waitFor(() => {
      expect(returning.getStatus()).toEqual({ t: "connected" });
      expect(returning.getPen().clientId).toBe(originalId);
    });
    expect(returning.getPresence()).toEqual([
      { clientId: originalId, nickname: "TestPlayer" },
    ]);
    expect(returning.getSeats()).toEqual([{ clientId: originalId, seat: "1" }]);
    expect(storedPair()).toEqual(originalPair);
    returning.close();
  });

  it("refuses a legacy stored ClientId once, then stores the newly welcomed pair", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    expect(await Effect.runPromise(first.getGame("ABCDEF"))).toEqual(Option.some(game));
    const originalId = first.getPen().clientId;
    expect(originalId).not.toBe(null);
    first.close();

    // Pre-#55 storage: ClientId only, no token.
    globalThis.localStorage?.setItem("tenbou.room-client:ABCDEF", originalId!);

    const returning = connect("ABCDEF");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(Option.some(game));
    // Missing token refuses the rebind, so this device is welcomed as a
    // fresh Client and the new pair replaces the id-only entry.
    expect(returning.getPen().clientId).not.toBe(originalId);
    const stored = JSON.parse(
      globalThis.localStorage?.getItem("tenbou.room-client:ABCDEF") ?? "null",
    ) as { clientId: string; token: string };
    expect(stored.clientId).toBe(returning.getPen().clientId);
    expect(stored.token).toMatch(/^[0-9a-f]{32}$/);

    returning.close();
    const again = connect("ABCDEF");
    expect(await Effect.runPromise(again.getGame("ABCDEF"))).toEqual(Option.some(game));
    expect(again.getPen().clientId).toBe(stored.clientId);
  });

  it("does not seat a Client that proposes no Seat", async () => {
    createRoom("ABCDEF");
    const first = connect("ABCDEF");
    const second = connect("ABCDEF");
    await Effect.runPromise(first.getGame("ABCDEF"));
    await Effect.runPromise(second.getGame("ABCDEF"));

    expect(first.getSeats()).toEqual([]);
    expect(second.getSeats()).toEqual([]);
  });

  it("proposes a seat when passed to connect", async () => {
    createRoom("ABCDEF");
    const client = connect("ABCDEF", "1");
    await Effect.runPromise(client.getGame("ABCDEF"));

    // After connecting with proposedSeat, the server should assign the seat
    await vi.waitFor(() =>
      expect(client.getSeats()).toEqual([{ clientId: "phone-1", seat: "1" }]),
    );
  });

  it("drops the scorer with seat-taken when Calculator opens a second socket that is still closing (#74)", async () => {
    createRoom("ABCDEF");
    const seated: RoomRepository[] = [];
    for (const seat of ["1", "2", "3", "4"] as const) {
      const client = connect("ABCDEF", seat);
      expect(await Effect.runPromise(client.getGame("ABCDEF"))).toEqual(
        Option.some(game),
      );
      seated.push(client);
    }
    const room = seated[0];
    const originalId = room.getPen().clientId;
    expect(originalId).not.toBe(null);

    // Real browser sockets stay live until the close handshake finishes.
    closeDelayMs = 150;

    // The pre-fix page lifecycle: Compass closes, Calculator opens a new
    // repository, then Room remounts with a third while that close is live.
    room.close();
    const calculator = connect("ABCDEF");
    expect(await Effect.runPromise(calculator.getGame("ABCDEF"))).toEqual(
      Option.some(game),
    );
    calculator.close();
    const returning = connect("ABCDEF", "1");
    expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(
      Option.some(game),
    );
    await vi.waitFor(() =>
      expect(returning.getStatus()).toEqual({ t: "seat-taken" }),
    );
    expect(returning.getPen().clientId).not.toBe(originalId);
  });

  it.each([
    {
      name: "4p",
      initial: game,
      otherSeats: ["2", "3", "4"] as const,
      scored: { ...game, scores: [30000, 24000, 21000, 25000] },
    },
    {
      name: "3p loss",
      initial: {
        ...game,
        scores: [35000, 35000, 35000],
        riichi: [false, false, false],
        settings: { ...DefaultSettings, sanma: "loss" as const },
      },
      otherSeats: ["2", "3"] as const,
      scored: {
        ...game,
        scores: [40000, 33000, 32000],
        riichi: [false, false, false],
        settings: { ...DefaultSettings, sanma: "loss" as const },
      },
    },
    {
      name: "3p bisection",
      initial: {
        ...game,
        scores: [35000, 35000, 35000],
        riichi: [false, false, false],
        settings: { ...DefaultSettings, sanma: "bisection" as const },
      },
      otherSeats: ["2", "3"] as const,
      scored: {
        ...game,
        scores: [40000, 33000, 32000],
        riichi: [false, false, false],
        settings: { ...DefaultSettings, sanma: "bisection" as const },
      },
    },
  ])(
    "keeps the scoring Client seated after Calculator return on $name (#74)",
    async ({ initial, otherSeats, scored }) => {
      createRoom("ABCDEF", initial);
      const room = acquireRoomRepository("ABCDEF", "1");
      opened.push(room);
      retainRoomRepository(room);
      expect(await Effect.runPromise(room.getGame("ABCDEF"))).toEqual(
        Option.some(initial),
      );
      const originalId = room.getPen().clientId;
      expect(originalId).not.toBe(null);
      await vi.waitFor(() =>
        expect(room.getSeats()).toContainEqual({
          clientId: originalId,
          seat: "1",
        }),
      );

      for (const seat of otherSeats) {
        const other = connect("ABCDEF", seat);
        expect(await Effect.runPromise(other.getGame("ABCDEF"))).toEqual(
          Option.some(initial),
        );
      }
      const socketsAfterJoin = connections.length;

      // Browser close is asynchronous; a second socket opened in that
      // window is the seat-taken failure above. Sharing must keep this one.
      closeDelayMs = 150;

      // Compass unmounts, Calculator mounts: React renders the next route
      // before the previous cleanup, then retains the shared repository.
      const calculator = acquireRoomRepository("ABCDEF");
      releaseRoomRepository(room);
      retainRoomRepository(calculator);
      await Promise.resolve();
      expect(calculator).toBe(room);
      expect(connections.length).toBe(socketsAfterJoin);
      await Effect.runPromise(calculator.setGame("ABCDEF", scored));
      await vi.waitFor(async () =>
        expect(await Effect.runPromise(calculator.getGame("ABCDEF"))).toEqual(
          Option.some(scored),
        ),
      );

      // Calculator unmounts, Compass remounts with the saved Seat.
      const returning = acquireRoomRepository("ABCDEF", "1");
      releaseRoomRepository(calculator);
      retainRoomRepository(returning);
      await Promise.resolve();
      expect(returning).toBe(room);
      expect(connections.length).toBe(socketsAfterJoin);
      expect(returning.getStatus()).toEqual({ t: "connected" });
      expect(returning.getPen().clientId).toBe(originalId);
      expect(returning.getSeats()).toContainEqual({
        clientId: originalId,
        seat: "1",
      });
      expect(await Effect.runPromise(returning.getGame("ABCDEF"))).toEqual(
        Option.some(scored),
      );
    },
  );
});
