import { describe, expect, it } from "vitest";

import { DefaultSettings, type Game } from "./game";
import {
  generateRoomCode,
  isClientRoomMessage,
  isRoomCode,
  isRoomPersistedState,
  isServerRoomMessage,
  nicknameOf,
  ROOM_CODE_ALPHABET,
  ROOM_PROTOCOL_VERSION,
  ROOM_TOKEN_CAP,
  ROOM_TTL_MS,
  type RoomExpiryStore,
  RoomServer,
  type RoomPersistedState,
  type RoomStateStore,
  type RoomSocket,
  type RoomStore,
  type ServerRoomMessage,
  type Wind,
} from "./room";

const game: Game = {
  bottomWind: "2",
  round: 2,
  roundWind: "1",
  repeats: 1,
  scores: [25000, 25000, 25000, 25000],
  riichiSticks: 1,
  riichi: [true, false, false, false],
  settings: DefaultSettings,
};

// The five mutations #3 requires to broadcast, each expressed as the Game a
// Client would send across the seam (no private functions, no storage peeking).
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

function memoryStore(initial?: Game | null): RoomStore {
  let current = initial;
  return {
    get: () => Promise.resolve(current ?? undefined),
    set: (next) => {
      current = next;
      return Promise.resolve();
    },
  };
}

function memoryExpiry(initial?: number): RoomExpiryStore {
  let current = initial;
  return {
    get: () => Promise.resolve(current),
    set: (next) => {
      current = next;
      return Promise.resolve();
    },
  };
}

function memoryState(initial?: RoomPersistedState): RoomStateStore {
  let current = initial;
  return {
    get: () => Promise.resolve(current),
    set: (next) => {
      current = next;
      return Promise.resolve();
    },
  };
}

type FakeSocket = RoomSocket & { received: ServerRoomMessage[] };

function socket(): FakeSocket {
  return {
    received: [],
    send(data) {
      this.received.push(JSON.parse(data) as ServerRoomMessage);
    },
  };
}

function welcomeOf(
  target: FakeSocket,
  clientId?: string,
): Extract<ServerRoomMessage, { t: "welcome" }> | undefined {
  return [...target.received]
    .reverse()
    .find(
      (message): message is Extract<ServerRoomMessage, { t: "welcome" }> =>
        message.t === "welcome" &&
        (clientId == null || message.clientId === clientId),
    );
}

function tokenOf(target: FakeSocket, clientId: string): string {
  const welcome = welcomeOf(target, clientId);
  if (welcome == null) {
    throw new Error(`expected a welcome for ${clientId}`);
  }
  return welcome.token;
}

function welcomedAs(target: FakeSocket, clientId: string): boolean {
  return target.received.some(
    (message) => message.t === "welcome" && message.clientId === clientId,
  );
}

function isHexToken(token: string): boolean {
  return /^[0-9a-f]{32}$/.test(token);
}

function harness(
  initial: Game | null = game,
  now: () => number = Date.now,
  store: RoomStore | undefined = undefined,
  expiry: RoomExpiryStore | undefined = undefined,
  state: RoomStateStore | undefined = undefined,
) {
  const sockets: FakeSocket[] = [];
  const server = new RoomServer(store ?? memoryStore(initial), () => sockets, {
    now,
    expiry,
    state,
  });
  const join = async (nickname?: string, seat?: Wind) => {
    const next = socket();
    sockets.push(next);
    const clientId = server.connect(next);
    // Nickname is now required; default to "Player" for tests if not provided.
    const label = nickname ?? "Player";
    await server.receive(
      next,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: label,
        ...(seat ? { seat } : {}),
      }),
    );
    return { socket: next, clientId };
  };
  return { server, join, sockets };
}

describe("room protocol", () => {
  it("sends the current Game to a joining Client", async () => {
    const { socket: client } = await harness().join();

    expect(client.received).toContainEqual({ t: "state", game, pen: null });
  });

  it("welcomes on hello, not on connect (open-time welcome never arrives live)", async () => {
    const { server } = harness();
    const client = socket();

    server.connect(client);
    expect(client.received).toEqual([]);

    await server.receive(
      client,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Player",
      }),
    );
    expect(client.received[0]).toMatchObject({
      t: "welcome",
      clientId: "phone-1",
    });
    expect(isHexToken(tokenOf(client, "phone-1"))).toBe(true);
  });

  it("names an unknown Room Code instead of hanging", async () => {
    const { socket: client } = await harness(null).join();

    expect(client.received).toContainEqual({
      t: "error",
      code: "room-not-found",
    });
  });

  it("stores a mutation and returns the Game for broadcast", async () => {
    const { server, join } = harness();
    const holder = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );

    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: holder.clientId,
    });
  });

  it("broadcasts a mutation to every connected socket", async () => {
    const { server, join } = harness();
    const first = await join();
    const second = await join();
    await server.receive(first.socket, JSON.stringify({ t: "acquire" }));

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(
      first.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );

    for (const client of [first, second]) {
      expect(client.socket.received).toContainEqual({
        t: "state",
        game: updated,
        pen: first.clientId,
      });
    }
  });

  it.each(mutations)(
    "broadcasts %s to every Client and to a late joiner",
    async (_name, updated) => {
      const { server, join } = harness();
      const holder = await join();
      const viewer = await join();
      await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

      await server.receive(
        holder.socket,
        JSON.stringify({ t: "mutate", game: updated, version: 0 }),
      );

      for (const client of [holder, viewer]) {
        expect(client.socket.received).toContainEqual({
          t: "state",
          game: updated,
          pen: holder.clientId,
        });
      }
      const late = await join();
      expect(late.socket.received).toContainEqual({
        t: "state",
        game: updated,
        pen: holder.clientId,
      });
    },
  );

  it("refuses a malformed Game", () => {
    expect(
      isClientRoomMessage({ t: "mutate", game: { ...game, scores: "oops" } }),
    ).toBe(false);
  });

  it("validates server messages at the Schema boundary", () => {
    const valid: unknown[] = [
      { t: "welcome", clientId: "phone-1", token: "00".repeat(16) },
      { t: "presence", clients: [{ clientId: "phone-1", nickname: "Alice" }] },
      { t: "state", game, pen: null },
      { t: "version", version: 2 },
      { t: "pen", holder: "phone-1" },
      { t: "blocked", holder: null },
      { t: "pen-lost", winner: "phone-2" },
      { t: "seats", seats: [{ clientId: "phone-1", seat: "1" }] },
      { t: "error", code: "seat-taken" },
    ];
    for (const message of valid) {
      expect(isServerRoomMessage(message)).toBe(true);
    }
    const invalid: unknown[] = [
      { t: "welcome", clientId: "phone-1" },
      { t: "state", game: { ...game, round: 1.5 }, pen: null },
      { t: "presence", clients: [{ clientId: "phone-1" }] },
      { t: "seats", seats: [{ clientId: "phone-1", seat: "5" }] },
      { t: "error", code: "nope" },
      { t: "version", version: 1.5 },
      { t: "nope" },
    ];
    for (const message of invalid) {
      expect(isServerRoomMessage(message)).toBe(false);
    }
  });

  it("names an unknown protocol version instead of half-working", async () => {
    const sockets: FakeSocket[] = [];
    const server = new RoomServer(memoryStore(), () => sockets);
    const client = socket();
    sockets.push(client);
    server.connect(client);

    await server.receive(client, JSON.stringify({ t: "hello", protocol: 999 }));

    expect(client.received[0]).toMatchObject({ t: "welcome" });
    expect(client.received).toContainEqual({
      t: "error",
      code: "protocol-mismatch",
    });
  });

  it("refuses protocol 4 now that rebind requires a token", async () => {
    const sockets: FakeSocket[] = [];
    const server = new RoomServer(memoryStore(), () => sockets);
    const client = socket();
    sockets.push(client);
    server.connect(client);

    await server.receive(
      client,
      JSON.stringify({ t: "hello", protocol: 4, nickname: "Player" }),
    );

    expect(ROOM_PROTOCOL_VERSION).toBe(5);
    expect(client.received[0]).toMatchObject({ t: "welcome" });
    expect(client.received).toContainEqual({
      t: "error",
      code: "protocol-mismatch",
    });
  });

  it("names a malformed message and a malformed Game", async () => {
    const sockets: FakeSocket[] = [];
    const server = new RoomServer(memoryStore(), () => sockets);
    const client = socket();
    sockets.push(client);

    await server.receive(client, "{not json");
    await server.receive(
      client,
      JSON.stringify({ t: "mutate", game: { ...game, scores: "oops" } }),
    );

    expect(client.received).toContainEqual({
      t: "error",
      code: "invalid-message",
    });
  });

  it("keeps the Game when the room server restarts over the same store", async () => {
    const store = memoryStore(game);
    const first = harness(game, Date.now, store);
    const holder = await first.join();
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await first.server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    await first.server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );

    const restarted = harness(game, Date.now, store);
    const reloaded = await restarted.join();

    expect(reloaded.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: null,
    });
  });

  it("generates six-character codes without look-alikes", () => {
    const code = generateRoomCode();
    expect(code).toHaveLength(6);
    expect(isRoomCode(code)).toBe(true);
    expect([...code].every((c) => ROOM_CODE_ALPHABET.includes(c))).toBe(true);
  });
});

describe("restart persistence (#35)", () => {
  const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
  const updated2 = { ...game, scores: [31000, 24000, 21000, 24000] };

  it("never decreases Version across RoomServer recreation with a stored Game", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    const holder = await first.join("Alice");
    await first.server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    await first.server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );
    await first.server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated2, version: 1 }),
    );

    // Eviction/restart: a fresh RoomServer over the same stores, started the
    // way the Worker starts it before any socket connects.
    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const bob = await restarted.join("Bob");
    expect(bob.socket.received).toContainEqual({ t: "version", version: 2 });
    expect(bob.socket.received).toContainEqual({
      t: "state",
      game: updated2,
      pen: holder.clientId,
    });

    // A stale write based on the pre-restart Version 1 is refused after Bob
    // takes the Pen over; the stored Game is untouched.
    await restarted.server.receive(
      bob.socket,
      JSON.stringify({ t: "takeover", from: holder.clientId }),
    );
    const stale = { ...game, scores: [1, 2, 3, 4] };
    await restarted.server.receive(
      bob.socket,
      JSON.stringify({ t: "mutate", game: stale, version: 1 }),
    );
    expect(bob.socket.received).toContainEqual({
      t: "state",
      game: updated2,
      pen: bob.clientId,
    });

    const carol = await restarted.join("Carol");
    expect(carol.socket.received).toContainEqual({
      t: "state",
      game: updated2,
      pen: bob.clientId,
    });
    expect(carol.socket.received).not.toContainEqual({
      t: "state",
      game: stale,
      pen: bob.clientId,
    });
  });

  it("restores Pen, presence and seats across recreation and rebinds a presented ClientId", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    const alice = await first.join("Alice", "1");
    await first.join("Bob");
    await first.server.receive(alice.socket, JSON.stringify({ t: "acquire" }));
    await first.server.receive(
      alice.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const aliceBack = socket();
    restarted.sockets.push(aliceBack);
    const freshId = restarted.server.connect(aliceBack);
    expect(freshId).toBe("phone-3");
    await restarted.server.receive(
      aliceBack,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    // Rebind: a second welcome names the rebound identity, presence and the
    // Seat snapshot carry it (no seat-taken for its own Seat), and the Pen
    // it held before the restart is its again.
    expect(aliceBack.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(aliceBack.received).not.toContainEqual({
      t: "error",
      code: "seat-taken",
    });
    expect(aliceBack.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: alice.clientId, seat: "1" }],
    });
    expect(aliceBack.received).toContainEqual({
      t: "state",
      game: updated,
      pen: alice.clientId,
    });

    await restarted.server.receive(
      aliceBack,
      JSON.stringify({ t: "mutate", game: updated2, version: 1 }),
    );
    expect(aliceBack.received).toContainEqual({ t: "version", version: 2 });

    // The persisted counter never reissues a phone number after recreation.
    const carol = await restarted.join("Carol");
    expect(carol.clientId).toBe("phone-4");
  });

  it("refuses a hello rebind presentation for a ClientId that is still connected", async () => {
    const { server, join, sockets } = harness(game, Date.now, undefined, undefined, memoryState());
    const alice = await join("Alice");

    const intruder = socket();
    sockets.push(intruder);
    const intruderId = server.connect(intruder);
    await server.receive(
      intruder,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    expect(welcomedAs(intruder, intruderId)).toBe(true);
    expect(intruder.received).not.toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(intruder.received).toContainEqual({
      t: "presence",
      clients: [
        { clientId: alice.clientId, nickname: "Alice" },
        { clientId: intruderId, nickname: "Mallory" },
      ],
    });
  });

  it("rebinds a returning ClientId after a clean disconnect, replacing its entry instead of adding one (#46)", async () => {
    const { server, join, sockets } = harness(game, Date.now, undefined, undefined, memoryState());
    const alice = await join("Alice", "1");
    await server.receive(alice.socket, JSON.stringify({ t: "acquire" }));

    // A clean leave: disconnect deletes presence, Seat and Pen, and the
    // closed transport leaves the live-socket list (as the Worker's
    // hibernated sockets do when a page reload drops them).
    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const back = socket();
    sockets.push(back);
    const freshId = server.connect(back);
    expect(freshId).not.toBe(alice.clientId);
    await server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    // Rebound to the previous identity: one presence entry under it (the
    // fresh registration is gone), its re-proposed Seat is its again, and
    // the Pen its disconnect released stays released — never held by a
    // stale duplicate.
    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(back.received).toContainEqual({
      t: "presence",
      clients: [{ clientId: alice.clientId, nickname: "Alice" }],
    });
    expect(back.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: alice.clientId, seat: "1" }],
    });
    expect(back.received).toContainEqual({ t: "state", game, pen: null });

    // An id this Room never issued cannot be claimed by presenting it.
    const stranger = socket();
    sockets.push(stranger);
    const strangerId = server.connect(stranger);
    await server.receive(
      stranger,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: "phone-99",
      }),
    );
    expect(welcomedAs(stranger, strangerId)).toBe(true);
    expect(welcomedAs(stranger, "phone-99")).toBe(false);
  });

  it("initialises a legacy Room with only a stored Game at Version 0 and persists from there", async () => {
    const store = memoryStore(updated);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    await first.server.start();
    const alice = await first.join("Alice");
    expect(alice.socket.received).toContainEqual({ t: "version", version: 0 });

    await first.server.receive(alice.socket, JSON.stringify({ t: "acquire" }));
    await first.server.receive(
      alice.socket,
      JSON.stringify({ t: "mutate", game: updated2, version: 0 }),
    );

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const bob = await restarted.join("Bob");
    expect(bob.socket.received).toContainEqual({ t: "version", version: 1 });
    expect(bob.socket.received).toContainEqual({
      t: "state",
      game: updated2,
      pen: alice.clientId,
    });
  });

  it("persists a departure so presence does not resurrect it after recreation", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    const alice = await first.join("Alice");
    const bob = await first.join("Bob");
    await first.server.disconnect(bob.socket);

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const carol = await restarted.join("Carol");
    expect(carol.socket.received).toContainEqual({
      t: "presence",
      clients: [
        { clientId: alice.clientId, nickname: "Alice" },
        { clientId: carol.clientId, nickname: "Carol" },
      ],
    });
  });
});

describe("rebind tokens (#55)", () => {
  it("mints a 128-bit token on the first hello and keeps it off broadcasts and attachments", async () => {
    const sockets: FakeSocket[] = [];
    const server = new RoomServer(memoryStore(game), () => sockets, {
      state: memoryState(),
    });
    const alice = socket();
    sockets.push(alice);
    server.connect(alice);
    await server.receive(
      alice,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
      }),
    );

    const welcome = welcomeOf(alice, "phone-1");
    expect(welcome).toBeDefined();
    expect(isHexToken(welcome!.token)).toBe(true);

    const bob = socket();
    sockets.push(bob);
    server.connect(bob);
    await server.receive(
      bob,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Bob",
      }),
    );

    for (const message of [...alice.received, ...bob.received]) {
      if (message.t === "welcome") {
        continue;
      }
      expect(JSON.stringify(message)).not.toContain(welcome!.token);
    }
  });

  it("does not put the token on a hibernation attachment", async () => {
    type AttachedSocket = FakeSocket & {
      serializeAttachment: (attachment: unknown) => void;
      deserializeAttachment: () => unknown;
    };
    let attachment: unknown = { clientId: null };
    const alice: AttachedSocket = {
      received: [],
      send(data) {
        this.received.push(JSON.parse(data) as ServerRoomMessage);
      },
      serializeAttachment(value) {
        attachment = value;
      },
      deserializeAttachment() {
        return attachment;
      },
    };
    const sockets: FakeSocket[] = [alice];
    const server = new RoomServer(memoryStore(game), () => sockets, {
      state: memoryState(),
    });
    server.connect(alice);
    await server.receive(
      alice,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
      }),
    );
    expect(alice.deserializeAttachment()).toEqual({ clientId: "phone-1" });
    expect(JSON.stringify(alice.deserializeAttachment())).not.toContain(
      tokenOf(alice, "phone-1"),
    );
  });

  it("rebinds with a matching token and does not rotate it", async () => {
    const { server, join, sockets } = harness(
      game,
      Date.now,
      undefined,
      undefined,
      memoryState(),
    );
    const alice = await join("Alice", "1");
    const original = tokenOf(alice.socket, alice.clientId);
    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const back = socket();
    sockets.push(back);
    server.connect(back);
    await server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
        clientId: alice.clientId,
        token: original,
      }),
    );

    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: original,
    });
  });

  it("refuses a missing or wrong token and welcomes a fresh identity with a new token", async () => {
    const { server, join, sockets } = harness(
      game,
      Date.now,
      undefined,
      undefined,
      memoryState(),
    );
    const alice = await join("Alice");
    const original = tokenOf(alice.socket, alice.clientId);
    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const missing = socket();
    sockets.push(missing);
    const missingId = server.connect(missing);
    await server.receive(
      missing,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: alice.clientId,
      }),
    );
    expect(welcomedAs(missing, alice.clientId)).toBe(false);
    expect(welcomedAs(missing, missingId)).toBe(true);
    expect(tokenOf(missing, missingId)).not.toBe(original);
    await server.disconnect(missing);
    sockets.splice(sockets.indexOf(missing), 1);

    const wrong = socket();
    sockets.push(wrong);
    const wrongId = server.connect(wrong);
    await server.receive(
      wrong,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: alice.clientId,
        token: "ff".repeat(16),
      }),
    );
    expect(welcomedAs(wrong, alice.clientId)).toBe(false);
    expect(welcomedAs(wrong, wrongId)).toBe(true);
    expect(isHexToken(tokenOf(wrong, wrongId))).toBe(true);
  });

  it("rejects a non-canonical phone-01 presentation in wasIssued", async () => {
    const { server, join, sockets } = harness(
      game,
      Date.now,
      undefined,
      undefined,
      memoryState(),
    );
    const alice = await join("Alice");
    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const alias = socket();
    sockets.push(alias);
    const aliasId = server.connect(alias);
    await server.receive(
      alias,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: "phone-01",
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );
    expect(welcomedAs(alias, "phone-01")).toBe(false);
    expect(welcomedAs(alias, alice.clientId)).toBe(false);
    expect(welcomedAs(alias, aliasId)).toBe(true);
  });

  it("refuses a protocol mismatch before rebind while still welcoming first", async () => {
    const { server, join, sockets } = harness(
      game,
      Date.now,
      undefined,
      undefined,
      memoryState(),
    );
    const alice = await join("Alice");
    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const back = socket();
    sockets.push(back);
    const freshId = server.connect(back);
    await server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: 4,
        nickname: "Alice",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    expect(back.received[0]).toMatchObject({
      t: "welcome",
      clientId: freshId,
    });
    expect(welcomedAs(back, alice.clientId)).toBe(false);
    expect(back.received).toContainEqual({
      t: "error",
      code: "protocol-mismatch",
    });
  });

  it("loads legacy persisted state without tokens and keeps Version", async () => {
    const stored: RoomPersistedState = {
      version: 7,
      pen: { holder: null, expiresAt: 0 },
      presence: [],
      seats: [],
      nextClient: 4,
    };
    expect(isRoomPersistedState(stored)).toBe(true);
    const { server, join } = harness(
      game,
      Date.now,
      memoryStore(game),
      undefined,
      memoryState(stored),
    );
    await server.start();
    const alice = await join("Alice");
    expect(alice.clientId).toBe("phone-4");
    expect(alice.socket.received).toContainEqual({ t: "version", version: 7 });
  });

  it("preserves tokens across RoomServer recreation", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    const alice = await first.join("Alice");
    const original = tokenOf(alice.socket, alice.clientId);
    await first.server.disconnect(alice.socket);

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const back = socket();
    restarted.sockets.push(back);
    restarted.server.connect(back);
    await restarted.server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        clientId: alice.clientId,
        token: original,
      }),
    );
    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: original,
    });
  });

  it("evicts the oldest departed token first and keeps live Clients", async () => {
    const store = memoryStore(game);
    let persisted: RoomPersistedState | undefined;
    const state: RoomStateStore = {
      get: () => Promise.resolve(persisted),
      set: (next) => {
        persisted = next;
        return Promise.resolve();
      },
    };
    const first = harness(game, Date.now, store, undefined, state);
    const joined: Array<{ socket: FakeSocket; clientId: string; token: string }> =
      [];
    for (let i = 0; i < ROOM_TOKEN_CAP; i++) {
      const client = await first.join(`P${i}`);
      joined.push({
        socket: client.socket,
        clientId: client.clientId,
        token: tokenOf(client.socket, client.clientId),
      });
    }

    const oldest = joined[0];
    await first.server.disconnect(oldest.socket);
    first.sockets.splice(first.sockets.indexOf(oldest.socket), 1);

    const extra = await first.join("Extra");
    expect(persisted?.tokens?.some((entry) => entry.clientId === oldest.clientId)).toBe(
      false,
    );
    for (const live of joined.slice(1)) {
      expect(
        persisted?.tokens?.some((entry) => entry.clientId === live.clientId),
      ).toBe(true);
    }
    expect(
      persisted?.tokens?.some((entry) => entry.clientId === extra.clientId),
    ).toBe(true);

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    const back = socket();
    restarted.sockets.push(back);
    const freshId = restarted.server.connect(back);
    await restarted.server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "P0",
        clientId: oldest.clientId,
        token: oldest.token,
      }),
    );
    expect(welcomedAs(back, oldest.clientId)).toBe(false);
    expect(welcomedAs(back, freshId)).toBe(true);

    const liveBack = socket();
    restarted.sockets.push(liveBack);
    restarted.server.connect(liveBack);
    await restarted.server.receive(
      liveBack,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "P1",
        clientId: joined[1].clientId,
        token: joined[1].token,
      }),
    );
    // joined[1] is still connected on the first server, so this restart
    // rebind is refused by the live-socket guard only if that socket is
    // still listed. After recreation the old sockets are gone, so the
    // preserved token must rebind.
    expect(liveBack.received).toContainEqual({
      t: "welcome",
      clientId: joined[1].clientId,
      token: joined[1].token,
    });
  });
});

describe("restart persistence failures (#35 review)", () => {
  it("does not overwrite persisted state when loading it fails once", async () => {
    let stored: RoomPersistedState | undefined = {
      version: 7,
      pen: { holder: null, expiresAt: 0 },
      presence: [],
      seats: [],
      nextClient: 4,
    };
    let failNextGet = true;
    const flaky: RoomStateStore = {
      get: () => {
        if (failNextGet) {
          failNextGet = false;
          return Promise.reject(new Error("transient storage failure"));
        }
        return Promise.resolve(stored);
      },
      set: (next) => {
        stored = next;
        return Promise.resolve();
      },
    };
    const { server, join } = harness(
      game,
      Date.now,
      memoryStore(game),
      undefined,
      flaky,
    );

    await expect(server.start()).rejects.toThrow("transient storage failure");
    // The good blob was not overwritten with Version 0 defaults.
    expect(stored?.version).toBe(7);

    // The next attempt retries the load and sees the real state.
    await server.start();
    const alice = await join("Alice");
    expect(alice.clientId).toBe("phone-4");
    expect(alice.socket.received).toContainEqual({ t: "version", version: 7 });
  });

  it("refuses a rebind while another live socket is not yet identified", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const first = harness(game, Date.now, store, undefined, state);
    const alice = await first.join("Alice");

    const restarted = harness(game, Date.now, store, undefined, state);
    await restarted.server.start();
    // A live socket accepted before attachments existed: no attachment, so
    // after a wake the map cannot say whose it is. Rebind stays refused
    // until that socket identifies itself (rolling-deploy guard, #49).
    const silent = socket();
    restarted.sockets.push(silent);
    const back = socket();
    restarted.sockets.push(back);
    restarted.server.connect(back);
    const hello = JSON.stringify({
      t: "hello",
      protocol: ROOM_PROTOCOL_VERSION,
      nickname: "Alice",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    await restarted.server.receive(back, hello);
    expect(back.received).not.toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });

    // Once the silent socket identifies itself, the same presentation is
    // honoured and the fresh registration it made earlier is cleaned up.
    await restarted.server.receive(
      silent,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Bob",
      }),
    );
    await restarted.server.receive(back, hello);
    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(back.received).toContainEqual({
      t: "presence",
      clients: [
        { clientId: alice.clientId, nickname: "Alice" },
        { clientId: "phone-3", nickname: "Bob" },
      ],
    });
  });
});

describe("hibernated socket attachments (#49)", () => {
  type AttachedSocket = FakeSocket & {
    serializeAttachment: (attachment: unknown) => void;
    deserializeAttachment: () => unknown;
  };

  function attachedSocket(initial: unknown = { clientId: null }): AttachedSocket {
    let attachment: unknown = initial;
    return {
      received: [],
      send(data) {
        this.received.push(JSON.parse(data) as ServerRoomMessage);
      },
      serializeAttachment(value) {
        attachment = value;
      },
      deserializeAttachment() {
        return attachment;
      },
    };
  }

  async function joinAttached(
    server: RoomServer,
    sockets: FakeSocket[],
    nickname: string,
    seat?: Wind,
  ) {
    const next = attachedSocket();
    sockets.push(next);
    const clientId = server.connect(next);
    await server.receive(
      next,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname,
        ...(seat ? { seat } : {}),
      }),
    );
    return { socket: next, clientId };
  }

  function restartedOver(
    store: RoomStore,
    state: RoomStateStore,
    sockets: FakeSocket[],
    expiry?: RoomExpiryStore,
    now: () => number = Date.now,
  ) {
    const server = new RoomServer(store, () => sockets, {
      now,
      expiry,
      state,
    });
    return server;
  }

  it("writes the ClientId onto the socket attachment at connect and rebind", async () => {
    const sockets: FakeSocket[] = [];
    const server = new RoomServer(memoryStore(game), () => sockets, {
      state: memoryState(),
    });
    const alice = await joinAttached(server, sockets, "Alice");
    expect(alice.socket.deserializeAttachment()).toEqual({
      clientId: alice.clientId,
    });

    await server.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const back = attachedSocket();
    sockets.push(back);
    server.connect(back);
    await server.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );
    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(back.deserializeAttachment()).toEqual({ clientId: alice.clientId });
  });

  it("preserves a rebound ClientId on the attachment across a later wake", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice", "1");
    await first.disconnect(alice.socket);
    sockets.splice(sockets.indexOf(alice.socket), 1);

    const back = attachedSocket();
    sockets.push(back);
    first.connect(back);
    await first.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );
    expect(back.deserializeAttachment()).toEqual({ clientId: alice.clientId });

    const live: FakeSocket[] = [back];
    const woken = restartedOver(store, state, live);
    await woken.start();
    await woken.disconnect(back);

    const bob = attachedSocket();
    live.push(bob);
    woken.connect(bob);
    await woken.receive(
      bob,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Bob",
      }),
    );
    expect(bob.received).toContainEqual({
      t: "presence",
      clients: [{ clientId: "phone-3", nickname: "Bob" }],
    });
    expect(bob.received).toContainEqual({ t: "seats", seats: [] });
  });

  it("rebinds a returning Client while another hibernated socket has not sent since the wake", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice", "1");
    const bob = await joinAttached(first, sockets, "Bob", "2");
    await first.receive(alice.socket, JSON.stringify({ t: "acquire" }));

    // Durable Object wake: empty in-memory map. Alice's old socket is
    // already gone (reload); Bob stays live and silent with his attachment.
    const live: FakeSocket[] = [bob.socket];
    const woken = restartedOver(store, state, live);
    await woken.start();

    const back = attachedSocket();
    live.push(back);
    woken.connect(back);
    await woken.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    expect(back.received).toContainEqual({
      t: "presence",
      clients: [
        { clientId: alice.clientId, nickname: "Alice" },
        { clientId: bob.clientId, nickname: "Bob" },
      ],
    });
    expect(back.received).toContainEqual({
      t: "seats",
      seats: [
        { clientId: alice.clientId, seat: "1" },
        { clientId: bob.clientId, seat: "2" },
      ],
    });
    expect(back.received).toContainEqual({
      t: "state",
      game,
      pen: alice.clientId,
    });
  });

  it("cleans presence, Seat and Pen when a hibernation-restored socket closes before sending", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice", "1");
    const bob = await joinAttached(first, sockets, "Bob");
    await first.receive(alice.socket, JSON.stringify({ t: "acquire" }));

    const live: FakeSocket[] = [alice.socket, bob.socket];
    const woken = restartedOver(store, state, live);
    await woken.start();
    await woken.disconnect(alice.socket);

    expect(bob.socket.received).toContainEqual({
      t: "presence",
      clients: [{ clientId: bob.clientId, nickname: "Bob" }],
    });
    expect(bob.socket.received).toContainEqual({ t: "seats", seats: [] });
    expect(bob.socket.received).toContainEqual({ t: "pen", holder: null });
  });

  it("refuses a rebind of a ClientId still held by a hibernation-restored attachment", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice");

    const live: FakeSocket[] = [alice.socket];
    const woken = restartedOver(store, state, live);
    await woken.start();

    const mallory = attachedSocket();
    live.push(mallory);
    const malloryId = woken.connect(mallory);
    await woken.receive(
      mallory,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Mallory",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    expect(welcomedAs(mallory, malloryId)).toBe(true);
    expect(mallory.received).not.toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
  });

  it("lets a returning Client rebind while another live socket is accepted but still unbound", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice");
    await first.disconnect(alice.socket);

    const live: FakeSocket[] = [];
    const woken = restartedOver(store, state, live);
    await woken.start();
    const waiting = attachedSocket({ clientId: null });
    live.push(waiting);

    const back = attachedSocket();
    live.push(back);
    woken.connect(back);
    await woken.receive(
      back,
      JSON.stringify({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        clientId: alice.clientId,
        token: tokenOf(alice.socket, alice.clientId),
      }),
    );

    expect(back.received).toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
  });

  it("refuses a rebind while a live socket has a malformed or absent attachment", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice");
    await first.disconnect(alice.socket);

    const live: FakeSocket[] = [];
    const woken = restartedOver(store, state, live);
    await woken.start();

    const malformed = attachedSocket({ nope: true });
    live.push(malformed);
    const back = attachedSocket();
    live.push(back);
    woken.connect(back);
    const hello = JSON.stringify({
      t: "hello",
      protocol: ROOM_PROTOCOL_VERSION,
      nickname: "Alice",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
    await woken.receive(back, hello);
    expect(back.received).not.toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });

    live.splice(live.indexOf(malformed), 1);
    const absent = attachedSocket(null);
    live.push(absent);
    await woken.receive(back, hello);
    expect(back.received).not.toContainEqual({
      t: "welcome",
      clientId: alice.clientId,
      token: tokenOf(alice.socket, alice.clientId),
    });
  });

  it("keeps a restored socket on its attached ClientId when it sends after the wake", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice");
    await first.receive(alice.socket, JSON.stringify({ t: "acquire" }));

    const live: FakeSocket[] = [alice.socket];
    const woken = restartedOver(store, state, live);
    await woken.start();
    await woken.receive(alice.socket, JSON.stringify({ t: "heartbeat" }));

    const bob = await joinAttached(woken, live, "Bob");
    expect(bob.clientId).toBe("phone-2");
    expect(bob.socket.received).toContainEqual({
      t: "state",
      game,
      pen: alice.clientId,
    });
  });

  it("delivers a targeted Pen loss to a hibernation-restored holder that has not sent", async () => {
    const store = memoryStore(game);
    const state = memoryState();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, { state });
    const alice = await joinAttached(first, sockets, "Alice");
    const bob = await joinAttached(first, sockets, "Bob");
    await first.receive(alice.socket, JSON.stringify({ t: "acquire" }));

    const live: FakeSocket[] = [alice.socket, bob.socket];
    const woken = restartedOver(store, state, live);
    await woken.start();
    await woken.receive(
      bob.socket,
      JSON.stringify({ t: "takeover", from: alice.clientId }),
    );

    expect(alice.socket.received).toContainEqual({
      t: "pen-lost",
      winner: bob.clientId,
    });
  });

  it("clears socket attachments when the Room expires so a recreated Room cannot see an old ClientId", async () => {
    let now = 0;
    const store = memoryStore(game);
    const state = memoryState();
    const expiry = memoryExpiry();
    const sockets: FakeSocket[] = [];
    const first = new RoomServer(store, () => sockets, {
      now: () => now,
      expiry,
      state,
    });
    await first.start();
    const alice = await joinAttached(first, sockets, "Alice");
    expect(alice.socket.deserializeAttachment()).toEqual({
      clientId: alice.clientId,
    });

    now = ROOM_TTL_MS;
    await first.expire();
    expect(alice.socket.deserializeAttachment()).toBe(null);
  });
});

describe("Presence and Nickname", () => {
  it("rejects a blank Nickname with an error", async () => {
    const socket = new (class {
      received: ServerRoomMessage[] = [];
      send(data: string) {
        this.received.push(JSON.parse(data) as ServerRoomMessage);
      }
    })();
    const server = new RoomServer(memoryStore(game), () => [socket]);
    server.connect(socket);

    // Send hello with blank nickname (should fail)
    await server.receive(socket, JSON.stringify({
      t: "hello",
      protocol: ROOM_PROTOCOL_VERSION,
      nickname: "   ",
    }));

    // Should get an error message, not state + presence
    expect(socket.received.some(m => m.t === "error")).toBe(true);
  });

  it("broadcasts every Client's chosen Nickname in the presence list", async () => {
    const { join } = harness();
    const first = await join("Alice");
    const second = await join("Bob");

    for (const client of [first, second]) {
      expect(client.socket.received).toContainEqual({
        t: "presence",
        clients: [
          { clientId: first.clientId, nickname: "Alice" },
          { clientId: second.clientId, nickname: "Bob" },
        ],
      });
    }
  });

  it("updates the presence list for everyone when a phone leaves", async () => {
    const { server, join } = harness();
    const first = await join("Alice");
    const second = await join("Bob");

    await server.disconnect(second.socket);

    expect(first.socket.received).toContainEqual({
      t: "presence",
      clients: [{ clientId: first.clientId, nickname: "Alice" }],
    });
  });

  it("resolves the Pen badge label by ClientId, returning null if not in presence", () => {
    expect(
      nicknameOf([{ clientId: "phone-2", nickname: "Bob" }], "phone-2"),
    ).toBe("Bob");
    expect(nicknameOf([], "phone-3")).toBe(null);
    expect(nicknameOf([{ clientId: "phone-1", nickname: "Alice" }], null)).toBe(
      null,
    );
  });

  it("never reads a Nickname for Pen decisions or ties it to a Seat", async () => {
    const { server, join } = harness();
    const first = await join("Same Name");
    const second = await join("Same Name");
    await server.receive(first.socket, JSON.stringify({ t: "acquire" }));
    await server.receive(second.socket, JSON.stringify({ t: "acquire" }));

    // The Pen is named by ClientId, not by the shared label, and the Game is
    // untouched: presence entries carry no Seat.
    expect(second.socket.received).toContainEqual({
      t: "blocked",
      holder: first.clientId,
    });
    const late = await join("Same Name");
    expect(late.socket.received).toContainEqual({
      t: "state",
      game,
      pen: first.clientId,
    });
    expect(second.socket.received).toContainEqual({
      t: "presence",
      clients: [
        { clientId: first.clientId, nickname: "Same Name" },
        { clientId: second.clientId, nickname: "Same Name" },
        { clientId: late.clientId, nickname: "Same Name" },
      ],
    });
  });
});

describe("the Pen", () => {
  it("grants the Pen to one Client and tells a second who holds it", async () => {
    const { server, join } = harness();
    const first = await join();
    const second = await join();

    await server.receive(first.socket, JSON.stringify({ t: "acquire" }));
    await server.receive(second.socket, JSON.stringify({ t: "acquire" }));

    expect(first.socket.received).toContainEqual({
      t: "pen",
      holder: first.clientId,
    });
    expect(second.socket.received).toContainEqual({
      t: "blocked",
      holder: first.clientId,
    });
  });

  it("releases the Pen on completion or cancellation so the table can continue", async () => {
    const { server, join } = harness();
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    await server.receive(holder.socket, JSON.stringify({ t: "release" }));

    expect(viewer.socket.received).toContainEqual({ t: "pen", holder: null });
    await server.receive(viewer.socket, JSON.stringify({ t: "acquire" }));
    expect(viewer.socket.received).toContainEqual({
      t: "pen",
      holder: viewer.clientId,
    });
  });

  it("applies a one-tap action atomically and releases the Pen", async () => {
    const { server, join } = harness();
    const client = await join();
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };

    await server.receive(
      client.socket,
      JSON.stringify({ t: "one-tap", game: updated, version: 0 }),
    );

    expect(client.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: null,
    });
    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: null,
    });
  });

  it("serialises two one-tap actions arriving together", async () => {
    let current = game;
    const store: RoomStore = {
      get: () => Promise.resolve(current),
      set: async (next) => {
        await Promise.resolve();
        current = next;
      },
    };
    const { server, join } = harness(game, Date.now, store);
    const first = await join();
    const second = await join();
    const firstGame = { ...game, scores: [1, 2, 3, 4] };
    const secondGame = { ...game, scores: [5, 6, 7, 8] };

    await Promise.all([
      server.receive(
        first.socket,
        JSON.stringify({ t: "one-tap", game: firstGame, version: 0 }),
      ),
      server.receive(
        second.socket,
        JSON.stringify({ t: "one-tap", game: secondGame, version: 0 }),
      ),
    ]);

    expect([firstGame, secondGame]).toContainEqual(current);
    expect(
      [first.socket, second.socket].some((s) =>
        s.received.some((m) => m.t === "blocked"),
      ),
    ).toBe(true);
  });

  it("refuses a Viewer's mutation and names the holder", async () => {
    const { server, join } = harness();
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    await server.receive(
      viewer.socket,
      JSON.stringify({ t: "mutate", game: { ...game, scores: [1, 2, 3, 4] }, version: 0 }),
    );

    expect(viewer.socket.received).toContainEqual({
      t: "blocked",
      holder: holder.clientId,
    });
    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "state",
      game,
      pen: holder.clientId,
    });
  });

  it("refuses a one-tap action while another Client holds the Pen", async () => {
    const { server, join } = harness();
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };

    await server.receive(
      viewer.socket,
      JSON.stringify({ t: "one-tap", game: updated, version: 0 }),
    );

    expect(viewer.socket.received).toContainEqual({
      t: "blocked",
      holder: holder.clientId,
    });
    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "state",
      game,
      pen: holder.clientId,
    });
  });

  it("keeps a held Pen alive while its holder heartbeats", async () => {
    let now = 0;
    const { server, join } = harness(game, () => now);
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    now = 20_000;
    await server.receive(holder.socket, JSON.stringify({ t: "heartbeat" }));
    now = 40_000;
    await server.expire();

    expect(viewer.socket.received).not.toContainEqual({
      t: "pen",
      holder: null,
    });
    await server.receive(viewer.socket, JSON.stringify({ t: "acquire" }));
    expect(viewer.socket.received).toContainEqual({
      t: "blocked",
      holder: holder.clientId,
    });
  });

  it("drops a silent holder's Pen after 30 seconds so the table continues", async () => {
    let now = 0;
    const { server, join } = harness(game, () => now);
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    expect(server.alarmAt).toBe(30_000);

    now = 30_000;
    await server.expire();

    expect(viewer.socket.received).toContainEqual({ t: "pen", holder: null });
    expect(server.alarmAt).toBe(null);
    await server.receive(viewer.socket, JSON.stringify({ t: "acquire" }));
    expect(viewer.socket.received).toContainEqual({
      t: "pen",
      holder: viewer.clientId,
    });
  });

  it("lets a Viewer Take over after expiry even with a stale view", async () => {
    let now = 0;
    const { server, join } = harness(game, () => now);
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    now = 30_000;

    await server.receive(
      viewer.socket,
      JSON.stringify({ t: "takeover", from: holder.clientId }),
    );

    expect(viewer.socket.received).toContainEqual({
      t: "state",
      game,
      pen: viewer.clientId,
    });
  });

  it("transfers the Pen on Take over and tells the previous holder", async () => {
    const { server, join } = harness();
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    await server.receive(
      viewer.socket,
      JSON.stringify({ t: "takeover", from: holder.clientId }),
    );

    expect(viewer.socket.received).toContainEqual({
      t: "state",
      game,
      pen: viewer.clientId,
    });
    expect(holder.socket.received).toContainEqual({
      t: "pen-lost",
      winner: viewer.clientId,
    });
  });

  it("resolves two simultaneous Take overs to exactly one winner", async () => {
    const { server, join } = harness();
    const holder = await join();
    const first = await join();
    const second = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    await Promise.all([
      server.receive(
        first.socket,
        JSON.stringify({ t: "takeover", from: holder.clientId }),
      ),
      server.receive(
        second.socket,
        JSON.stringify({ t: "takeover", from: holder.clientId }),
      ),
    ]);

    const won = (client: typeof first) =>
      client.socket.received.some(
        (m) => m.t === "state" && m.pen === client.clientId,
      );
    const winners = [first, second].filter(won);
    expect(winners).toHaveLength(1);
    const loser = [first, second].find((c) => !won(c))!;
    expect(loser.socket.received).toContainEqual({
      t: "blocked",
      holder: winners[0].clientId,
    });
  });
});

describe("the Version", () => {
  it("returns the current Game and Version before a Client may act", async () => {
    const { server, join } = harness();
    const holder = await join();
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    await server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );
    await server.receive(holder.socket, JSON.stringify({ t: "release" }));

    const next = await join();
    await server.receive(next.socket, JSON.stringify({ t: "acquire" }));

    expect(next.socket.received).toContainEqual({ t: "version", version: 1 });
    expect(next.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: next.clientId,
    });
  });

  it.each(["mutate", "one-tap"] as const)(
    "refuses a stale %s and leaves the Room unchanged",
    async (kind) => {
      const { server, join } = harness();
      const client = await join();
      const current = { ...game, scores: [30000, 24000, 21000, 25000] };
      if (kind === "mutate") {
        await server.receive(client.socket, JSON.stringify({ t: "acquire" }));
      }
      await server.receive(
        client.socket,
        JSON.stringify({ t: kind, game: current, version: 0 }),
      );

      const stale = { ...game, scores: [1, 2, 3, 4] };
      await server.receive(
        client.socket,
        JSON.stringify({ t: kind, game: stale, version: 0 }),
      );

      const pen = kind === "mutate" ? client.clientId : null;
      // The refused Client is handed the current Game, with no reload.
      expect(client.socket.received).toContainEqual({
        t: "state",
        game: current,
        pen,
      });
      expect(client.socket.received).toContainEqual({
        t: "version",
        version: 1,
      });
      // A late joiner proves the stale write never reached the Room.
      const late = await join();
      expect(late.socket.received).toContainEqual({
        t: "state",
        game: current,
        pen,
      });
      expect(late.socket.received).toContainEqual({
        t: "version",
        version: 1,
      });
      expect(late.socket.received).not.toContainEqual({
        t: "state",
        game: stale,
        pen,
      });
    },
  );

  it("bumps the Version once per accepted mutation and broadcasts it", async () => {
    const { server, join } = harness();
    const holder = await join();
    const viewer = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));
    const first = { ...game, scores: [30000, 24000, 21000, 25000] };
    const second = { ...game, scores: [25500, 24500, 25000, 25000] };

    await server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: first, version: 0 }),
    );
    await server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: second, version: 1 }),
    );

    for (const client of [holder, viewer]) {
      expect(client.socket.received).toContainEqual({
        t: "version",
        version: 1,
      });
      expect(client.socket.received).toContainEqual({
        t: "version",
        version: 2,
      });
    }
  });

  it("refuses a mutation without a Version and resyncs the current Game", async () => {
    const { server, join } = harness();
    const holder = await join();
    await server.receive(holder.socket, JSON.stringify({ t: "acquire" }));

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(
      holder.socket,
      JSON.stringify({ t: "mutate", game: updated }),
    );

    // Resynced with the pre-write Game and Version, never the new Game.
    expect(holder.socket.received).toContainEqual({
      t: "state",
      game,
      pen: holder.clientId,
    });
    const late = await join();
    expect(late.socket.received).toContainEqual({ t: "state", game, pen: holder.clientId });
    expect(late.socket.received).not.toContainEqual({
      t: "state",
      game: updated,
      pen: holder.clientId,
    });
  });

  it("refuses a one-tap without a Version", async () => {
    const { server, join } = harness();
    const tapper = await join();

    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(
      tapper.socket,
      JSON.stringify({ t: "one-tap", game: updated }),
    );

    // The tapper is resynced on top of its hello snapshot (same Game, pen null).
    expect(
      tapper.socket.received.filter((m) => m.t === "state"),
    ).toHaveLength(2);
    const late = await join();
    expect(late.socket.received).toContainEqual({ t: "state", game, pen: null });
    expect(late.socket.received).not.toContainEqual({
      t: "state",
      game: updated,
      pen: null,
    });
  });

  it("names a non-numeric Version in a mutation as invalid", () => {
    expect(isClientRoomMessage({ t: "mutate", game, version: "new" })).toBe(
      false,
    );
  });
});

describe("Room expiry", () => {
  // alarmAt is the public value the Worker uses to set the Durable Object
  // alarm. Behaviour tests below assert Client replies, not this scheduler.
  it("schedules the alarm for the idle deadline", async () => {
    const { server } = harness(game, () => 0, undefined, memoryExpiry());
    await server.start();

    expect(server.alarmAt).toBe(ROOM_TTL_MS);
  });

  it("names an expired Room Code after 12 hours idle", async () => {
    let now = 0;
    const expiry = memoryExpiry();
    const { server, join } = harness(game, () => now, undefined, expiry);
    const client = await join();

    now = ROOM_TTL_MS - 1;
    await server.expire();
    expect(client.socket.received).not.toContainEqual({
      t: "error",
      code: "room-expired",
    });

    now = ROOM_TTL_MS;
    await server.expire();
    expect(client.socket.received).toContainEqual({
      t: "error",
      code: "room-expired",
    });

    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "error",
      code: "room-expired",
    });
    expect(late.socket.received).not.toContainEqual({
      t: "error",
      code: "room-not-found",
    });
  });

  it("keeps an active Room alive past 12 hours", async () => {
    let now = 0;
    const expiry = memoryExpiry();
    const { server, join } = harness(game, () => now, undefined, expiry);
    const client = await join();

    now = ROOM_TTL_MS - 1;
    await server.receive(client.socket, JSON.stringify({ t: "heartbeat" }));

    now = ROOM_TTL_MS;
    await server.expire();
    expect(client.socket.received).not.toContainEqual({
      t: "error",
      code: "room-expired",
    });

    now = ROOM_TTL_MS * 2 - 1;
    await server.expire();
    expect(client.socket.received).toContainEqual({
      t: "error",
      code: "room-expired",
    });
  });

  it("keeps an idle Room's expiry across a server restart", async () => {
    let now = 0;
    const store = memoryStore(game);
    const expiry = memoryExpiry();
    const first = harness(game, () => now, store, expiry);
    await first.join();

    now = ROOM_TTL_MS;
    const restarted = harness(game, () => now, store, expiry);
    const late = await restarted.join();

    expect(late.socket.received).toContainEqual({
      t: "error",
      code: "room-expired",
    });
  });

  it("does not give an unknown Room Code a lifetime", async () => {
    let now = 0;
    const { join } = harness(null, () => now, undefined, memoryExpiry());
    const first = await join();
    expect(first.socket.received).toContainEqual({
      t: "error",
      code: "room-not-found",
    });

    now = ROOM_TTL_MS;
    const late = await join();
    expect(late.socket.received).toContainEqual({
      t: "error",
      code: "room-not-found",
    });
  });

  it("starts a lifetime when the Room is created after a lookup", async () => {
    let now = 0;
    const store = memoryStore(null);
    const expiry = memoryExpiry();
    const { server, join } = harness(null, () => now, store, expiry);

    await server.start();
    await store.set(game);

    const client = await join();
    expect(client.socket.received).toContainEqual({
      t: "state",
      game,
      pen: null,
    });

    now = ROOM_TTL_MS;
    await server.expire();
    expect(client.socket.received).toContainEqual({
      t: "error",
      code: "room-expired",
    });
  });
});

describe("Seat selection (#21)", () => {
  it("accepts a seat proposal in hello and broadcasts the Seat list", async () => {
    const { join } = harness();
    const first = await join("Alice", "1");

    expect(first.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: first.clientId, seat: "1" }],
    });

    const second = await join("Bob");
    expect(second.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: first.clientId, seat: "1" }],
    });
    // The first Client also learns that Bob joined, and still sees Alice's Seat.
    expect(first.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: first.clientId, seat: "1" }],
    });
  });

  it("rejects a second client's seat proposal if the seat is taken", async () => {
    const { join } = harness();
    const first = await join("Alice", "1");
    const second = await join("Bob", "1");

    expect(second.socket.received).toContainEqual({
      t: "error",
      code: "seat-taken",
    });
    // The rejection carries the current Seat list so the Lobby can refresh.
    expect(second.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: first.clientId, seat: "1" }],
    });
    // A living Room also resyncs the Game (#47): a fresh Client that only
    // gets seats + seat-taken would end with no snapshot at all.
    expect(second.socket.received).toContainEqual({ t: "version", version: 0 });
    expect(second.socket.received).toContainEqual({
      t: "state",
      game,
      pen: null,
    });
  });

  it("delivers version and state before seat-taken for a returning Client proposing a ghost-held seat (#47)", async () => {
    const { server, join } = harness();
    const first = await join("Alice", "1");
    await server.receive(first.socket, JSON.stringify({ t: "acquire" }));
    const updated = { ...game, scores: [30000, 24000, 21000, 25000] };
    await server.receive(
      first.socket,
      JSON.stringify({ t: "mutate", game: updated, version: 0 }),
    );

    // The returning device's hello proposes the seat its dropped socket's
    // ghost registration still holds.
    const returning = await join("Alice", "1");

    expect(returning.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: first.clientId, seat: "1" }],
    });
    expect(returning.socket.received).toContainEqual({
      t: "version",
      version: 1,
    });
    expect(returning.socket.received).toContainEqual({
      t: "state",
      game: updated,
      pen: first.clientId,
    });
    expect(returning.socket.received).toContainEqual({
      t: "error",
      code: "seat-taken",
    });
    // State must land before the error, so the Client keeps both the Game
    // snapshot and the seat-taken status for the Lobby message.
    const versionAt = returning.socket.received.findIndex(
      (message) => message.t === "version",
    );
    const stateAt = returning.socket.received.findIndex(
      (message) => message.t === "state",
    );
    const errorAt = returning.socket.received.findIndex(
      (message) => message.t === "error" && message.code === "seat-taken",
    );
    expect(versionAt).toBeGreaterThanOrEqual(0);
    expect(stateAt).toBeGreaterThan(versionAt);
    expect(errorAt).toBeGreaterThan(stateAt);
  });

  it("refuses the fourth Seat in a sanma Game, which has only three Seats", async () => {
    const sanmaGame: Game = {
      ...game,
      scores: [25000, 25000, 25000],
      riichi: [false, false, false],
      settings: { ...DefaultSettings, sanma: "loss" },
    };
    const { join } = harness(sanmaGame);
    const fourth = await join("Alice", "4");

    expect(fourth.socket.received).toContainEqual({
      t: "error",
      code: "seat-taken",
    });
    expect(fourth.socket.received).toContainEqual({ t: "seats", seats: [] });
    // The phantom-seat refusal is still a living Room: resync its Game too.
    expect(fourth.socket.received).toContainEqual({ t: "version", version: 0 });
    expect(fourth.socket.received).toContainEqual({
      t: "state",
      game: sanmaGame,
      pen: null,
    });

    const third = await join("Bob", "3");
    expect(third.socket.received).toContainEqual({
      t: "seats",
      seats: [{ clientId: third.clientId, seat: "3" }],
    });
  });

  it("does not assign Seats without an explicit proposal", async () => {
    const { join, server } = harness();
    const first = await join("Alice");
    const second = await join("Bob");

    expect(second.socket.received).toContainEqual({ t: "seats", seats: [] });
    // Acquiring the Pen must not silently seat anyone either.
    first.socket.received.length = 0;
    await server.receive(first.socket, JSON.stringify({ t: "acquire" }));
    expect(first.socket.received).not.toContainEqual({ t: "seats", seats: [] });
    expect(first.socket.received.some((message) => message.t === "seats")).toBe(
      false,
    );
  });

  it("frees a Seat when its Client disconnects", async () => {
    const { join, server } = harness();
    const first = await join("Alice", "1");
    const second = await join("Bob", "2");

    await server.disconnect(first.socket);

    expect(second.socket.received).toContainEqual({ t: "seats", seats: [{ clientId: second.clientId, seat: "2" }] });
  });

  it("validates seat proposal matches Wind type", () => {
    expect(
      isClientRoomMessage({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "1",
      }),
    ).toBe(true);
    expect(
      isClientRoomMessage({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "2",
      }),
    ).toBe(true);
    expect(
      isClientRoomMessage({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "3",
      }),
    ).toBe(true);
    expect(
      isClientRoomMessage({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "4",
      }),
    ).toBe(true);
    expect(
      isClientRoomMessage({
        t: "hello",
        protocol: ROOM_PROTOCOL_VERSION,
        nickname: "Alice",
        seat: "5",
      }),
    ).toBe(false);
  });

  it("allows hello without seat proposal", async () => {
    const { join } = harness();
    const { socket: client } = await join("Alice");

    expect(client.received).toContainEqual({ t: "state", game, pen: null });
  });
});
