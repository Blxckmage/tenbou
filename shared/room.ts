import { Schema } from "effect";

import { GameSchema, type Game, WindSchema, type Wind } from "./game";

// Seats are now delivered as a full snapshot and every Client may see every
// Seat, so older Clients would reject the new message. They must reload.
export const ROOM_PROTOCOL_VERSION = 3;
export const ROOM_CODE_LENGTH = 6;
// Omits look-alikes: 0/O and 1/I.
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export const ROOM_INITIAL_VERSION = 0;
// Tunable Room timing: #1 calls this a starting value, not a contract.
export const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
// Tunable Pen timing: #1 calls these starting values, not contracts.
export const PEN_TTL_MS = 30_000;
export const PEN_HEARTBEAT_MS = 10_000;

// Re-export Wind for use in client code
export type { Wind } from "./game";

export function isRoomCode(value: string): boolean {
  return (
    value.length === ROOM_CODE_LENGTH &&
    [...value].every((c) => ROOM_CODE_ALPHABET.includes(c))
  );
}

export function generateRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(
    bytes,
    (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length],
  ).join("");
}

export type ClientId = string;

// A Seat is one player position in a Game, with a wind and a score
// (GLOSSARY.md, `Seat`): three seats for sanma ("3"), four for yonma ("4").
// A Client (one phone) owns the Seat it chooses; a Client is not a Seat.
export const SeatAssignmentSchema = Schema.Struct({
  clientId: Schema.String,
  seat: WindSchema,
});
export type SeatAssignment = typeof SeatAssignmentSchema.Type;

export const isSeatAssignment: (value: unknown) => value is SeatAssignment =
  Schema.is(SeatAssignmentSchema);

// A Nickname is a device-remembered label for a Client. It is not an account
// or a Seat, and it never carries a permission. It only labels presence and
// the Pen holder so the table can tell the phones apart.
export type Nickname = string;

export const PresenceEntrySchema = Schema.Struct({
  clientId: Schema.String,
  nickname: Schema.String,
}).pipe(Schema.mutable);
export type PresenceEntry = typeof PresenceEntrySchema.Type;

export const ClientRoomMessageSchema = Schema.Union(
  Schema.Struct({
    t: Schema.Literal("hello"),
    protocol: Schema.Number,
    nickname: Schema.optional(Schema.String),
    seat: Schema.optional(WindSchema),
  }).pipe(Schema.mutable),
  Schema.Struct({ t: Schema.Literal("acquire") }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("mutate"),
    game: GameSchema,
    version: Schema.optional(Schema.Number),
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("one-tap"),
    game: GameSchema,
    version: Schema.optional(Schema.Number),
  }).pipe(Schema.mutable),
  Schema.Struct({ t: Schema.Literal("release") }).pipe(Schema.mutable),
  Schema.Struct({ t: Schema.Literal("heartbeat") }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("takeover"),
    from: Schema.Union(Schema.String, Schema.Null),
  }).pipe(Schema.mutable),
);
export type ClientRoomMessage = typeof ClientRoomMessageSchema.Type;

export const RoomErrorCodeSchema = Schema.Literal(
  "room-not-found",
  "room-expired",
  "invalid-message",
  "protocol-mismatch",
  "seat-taken",
);
export type RoomErrorCode = typeof RoomErrorCodeSchema.Type;

const ClientIdOrNullSchema = Schema.Union(Schema.String, Schema.Null);

export const ServerRoomMessageSchema = Schema.Union(
  Schema.Struct({
    t: Schema.Literal("welcome"),
    clientId: Schema.String,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("presence"),
    clients: Schema.mutable(Schema.Array(PresenceEntrySchema)),
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("state"),
    game: GameSchema,
    pen: ClientIdOrNullSchema,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("version"),
    version: Schema.Number,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("pen"),
    holder: ClientIdOrNullSchema,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("blocked"),
    holder: ClientIdOrNullSchema,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("pen-lost"),
    winner: Schema.String,
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("seats"),
    seats: Schema.mutable(Schema.Array(SeatAssignmentSchema)),
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("error"),
    code: RoomErrorCodeSchema,
  }).pipe(Schema.mutable),
);
export type ServerRoomMessage = typeof ServerRoomMessageSchema.Type;

export const isClientRoomMessage: (
  value: unknown,
) => value is ClientRoomMessage = Schema.is(ClientRoomMessageSchema);

export const isServerRoomMessage: (
  value: unknown,
) => value is ServerRoomMessage = Schema.is(ServerRoomMessageSchema);

export interface RoomStore {
  get: () => Promise<Game | undefined>;
  set: (game: Game) => Promise<void>;
}

// Epoch milliseconds at which an idle Room expires.
export type RoomDeadline = number;

// The Durable Object persists the idle deadline, so a restart cannot reset it.
export interface RoomExpiryStore {
  get: () => Promise<RoomDeadline | undefined>;
  set: (expiresAt: RoomDeadline) => Promise<void>;
}

export interface PenView {
  holder: ClientId | null;
  clientId: ClientId | null;
  deniedBy: ClientId | null;
}

export type PenResult = { ok: true } | { ok: false; holder: ClientId | null };

export interface PenSession {
  holder: ClientId | null;
  expiresAt: number;
}

export function createPenSession(): PenSession {
  return { holder: null, expiresAt: 0 };
}

export interface VersionState {
  value: number;
}

export function createVersionState(): VersionState {
  return { value: ROOM_INITIAL_VERSION };
}

export interface WriteBarrier {
  current: Promise<void>;
}

export function createWriteBarrier(): WriteBarrier {
  return { current: Promise.resolve() };
}

// A Client without a device Nickname is labelled after the phone number the
// Room assigned it: "Phone N" where N is that Client number. This number is a
// Client identity, not a Seat.
// Labels are looked up by ClientId, never by a Seat. The presence list must
// always have an entry for the holder; if the socket is gone, the holder is null.
export function nicknameOf(
  presence: PresenceEntry[],
  clientId: ClientId | null,
): string | null {
  if (clientId == null) {
    return null;
  }
  return presence.find((entry) => entry.clientId === clientId)?.nickname ?? null;
}

export interface PresenceState {
  // Only Clients with a live socket are present. Maps ClientId -> label.
  members: Map<ClientId, Nickname>;
}

export function createPresenceState(): PresenceState {
  return { members: new Map() };
}

function clientNumber(clientId: ClientId): number {
  const value = Number(clientId.replace(/^phone-/, ""));
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

export function presenceList(state: PresenceState): PresenceEntry[] {
  return [...state.members.entries()]
    .sort(([a], [b]) => clientNumber(a) - clientNumber(b))
    .map(([clientId, nickname]) => ({ clientId, nickname }));
}

export function presenceDelivery(state: PresenceState): RoomDelivery[] {
  return [
    { target: null, message: { t: "presence", clients: presenceList(state) } },
  ];
}

// An absent or blank Nickname is invalid; the label is required and only ever
// stored and broadcast; it is never read by a Pen or Game decision.
function labelFor(nickname: Nickname | undefined, _clientId: ClientId): Nickname {
  const trimmed = nickname?.trim();
  if (!trimmed) {
    throw new Error("Nickname is required");
  }
  return trimmed;
}

export interface RoomContext {
  store: RoomStore;
  penState: PenSession;
  version: VersionState;
  writeBarrier: WriteBarrier;
  presence: PresenceState;
  seats: Map<ClientId, Wind>;
  now: () => number;
  // Absent when the caller does not own a Room lifetime, such as a protocol
  // test that only exercises the Pen and Version.
  expiry?: { expiresAt: RoomDeadline; extend: () => Promise<void> };
}

export interface RoomDelivery {
  // null broadcasts to every connected Client.
  target: ClientId | null;
  message: ServerRoomMessage;
}

function expirePen(ctx: RoomContext): RoomDelivery[] {
  const { penState, now } = ctx;
  if (penState.holder == null || now() < penState.expiresAt) {
    return [];
  }
  penState.holder = null;
  penState.expiresAt = 0;
  return [{ target: null, message: { t: "pen", holder: null } }];
}

function hasExpired(expiresAt: RoomDeadline, now: number): boolean {
  return expiresAt !== 0 && now >= expiresAt;
}

function isRoomExpired(ctx: RoomContext): boolean {
  return ctx.expiry != null && hasExpired(ctx.expiry.expiresAt, ctx.now());
}

// The one place that builds the named expiry error. A late Client message and
// an alarm both answer through here, so the wording cannot drift apart.
function roomExpiredError(target: ClientId | null): RoomDelivery {
  return { target, message: { t: "error", code: "room-expired" } };
}

// Any Client activity postpones the idle deadline. An expired Room is checked
// before this runs, so a late message cannot revive it.
async function touchRoom(ctx: RoomContext): Promise<void> {
  await ctx.expiry?.extend();
}

function blocked(client: ClientId, holder: ClientId | null): RoomDelivery[] {
  return [{ target: client, message: { t: "blocked", holder } }];
}

function seatList(seats: Map<ClientId, Wind>): SeatAssignment[] {
  return [...seats.entries()]
    .sort(([a], [b]) => clientNumber(a) - clientNumber(b))
    .map(([clientId, seat]) => ({ clientId, seat }));
}

// Seats are public: every Client needs the same picture to render the Seat
// Lobby, and a Seat is a position in the Game, not a secret. The snapshot
// replaces the previous list so a Client that left also frees its Seat.
function seatsDelivery(seats: Map<ClientId, Wind>): RoomDelivery[] {
  return [{ target: null, message: { t: "seats", seats: seatList(seats) } }];
}

// A read must not observe a Game from before a write that has already
// advanced the Version, or it would pair that Game with the wrong Version.
async function currentGame(ctx: RoomContext): Promise<Game | undefined> {
  await ctx.writeBarrier.current;
  return ctx.store.get();
}

// Advance the Version in the same synchronous step as the check that
// authorised the write, then hold reads until the Game write has landed.
async function commitWrite(ctx: RoomContext, game: Game): Promise<void> {
  ctx.version.value += 1;
  const write = ctx.store.set(game);
  ctx.writeBarrier.current = write;
  await write;
}

// The Version travels just before its state so a Client acting on that state
// already knows which Version the write must be based on.
function stateWithVersion(
  target: ClientId | null,
  game: Game,
  pen: ClientId | null,
  version: number,
): RoomDelivery[] {
  return [
    { target, message: { t: "version", version } },
    { target, message: { t: "state", game, pen } },
  ];
}

export async function handleRoomMessage(
  ctx: RoomContext,
  message: ClientRoomMessage,
  client: ClientId,
): Promise<RoomDelivery[]> {
  if (isRoomExpired(ctx)) {
    return [roomExpiredError(client)];
  }
  const expired = expirePen(ctx);
  if (message.t === "hello") {
    if (message.protocol !== ROOM_PROTOCOL_VERSION) {
      return [
        { target: client, message: { t: "error", code: "protocol-mismatch" } },
      ];
    }
    // The Nickname is required and rides in hello purely as a label. Nothing
    // below decides Pen, Version or Game access from it.
    try {
      ctx.presence.members.set(client, labelFor(message.nickname, client));
    } catch {
      return [
        {
          target: client,
          message: { t: "error", code: "invalid-message" },
        },
      ];
    }

    const game = await currentGame(ctx);
    if (!game) {
      return [
        {
          target: client,
          message: { t: "error", code: "room-not-found" },
        },
      ];
    }

    // Validate and assign seat if proposed. A Client without a Seat is a
    // Viewer; nothing is auto-assigned, so every Seat is an explicit choice.
    // A Seat must also exist in this Game: a sanma Game has three Seats, so
    // Seat "4" is refused exactly like an occupied Seat — the Lobby only
    // shows Seats the Game actually has, and a stray Client cannot claim a
    // phantom fourth Seat.
    if (message.seat !== undefined) {
      const isOccupied = Array.from(ctx.seats.values()).includes(message.seat);
      const seatInGame = Number(message.seat) - 1 < game.scores.length;
      if (isOccupied || !seatInGame) {
        return [
          ...seatsDelivery(ctx.seats),
          { target: client, message: { t: "error", code: "seat-taken" } },
        ];
      }
      ctx.seats.set(client, message.seat);
    }

    await touchRoom(ctx);

    return [
      ...expired,
      ...presenceDelivery(ctx.presence),
      ...seatsDelivery(ctx.seats),
      ...stateWithVersion(client, game, ctx.penState.holder, ctx.version.value),
    ];
  }
  await touchRoom(ctx);
  if (message.t === "acquire") {
    if (ctx.penState.holder != null && ctx.penState.holder !== client) {
      return [...expired, ...blocked(client, ctx.penState.holder)];
    }
    ctx.penState.holder = client;
    ctx.penState.expiresAt = ctx.now() + PEN_TTL_MS;
    const game = await currentGame(ctx);
    if (!game) {
      return [
        { target: client, message: { t: "error", code: "room-not-found" } },
      ];
    }

    return [
      ...expired,
      ...stateWithVersion(client, game, client, ctx.version.value),
      { target: null, message: { t: "pen", holder: client } },
    ];
  }
  if (message.t === "heartbeat") {
    if (ctx.penState.holder === client) {
      ctx.penState.expiresAt = ctx.now() + PEN_TTL_MS;
    }
    return expired;
  }
  if (message.t === "takeover") {
    const previous = ctx.penState.holder;
    // A stale claim is fine once the previous holder has gone silent.
    if (previous != null && previous !== message.from && expired.length === 0) {
      return [...expired, ...blocked(client, previous)];
    }
    ctx.penState.holder = client;
    ctx.penState.expiresAt = ctx.now() + PEN_TTL_MS;
    const game = (await currentGame(ctx))!;
    const replies: RoomDelivery[] = [
      ...expired,
      ...stateWithVersion(client, game, client, ctx.version.value),
    ];
    if (previous != null && previous !== client) {
      replies.push({
        target: previous,
        message: { t: "pen-lost", winner: client },
      });
    }
    replies.push({ target: null, message: { t: "pen", holder: client } });
    return replies;
  }
  if (message.t === "release") {
    if (ctx.penState.holder !== client) {
      return expired;
    }
    ctx.penState.holder = null;
    ctx.penState.expiresAt = 0;
    return [...expired, { target: null, message: { t: "pen", holder: null } }];
  }
  // From here the message is a mutation. A one-tap from a Viewer is told who
  // holds the Pen before any Version check, so a simultaneous tap is denied
  // by name rather than answered with a silent state resync.
  if (
    message.t === "one-tap" &&
    ctx.penState.holder != null &&
    ctx.penState.holder !== client
  ) {
    return [...expired, ...blocked(client, ctx.penState.holder)];
  }
  // A write based on an older Version is refused before anything is stored,
  // and answers with the current Game so the Client replaces its view.
  if (message.version !== undefined && message.version !== ctx.version.value) {
    const current = await currentGame(ctx);
    return current
      ? [
          ...expired,
          ...stateWithVersion(
            client,
            current,
            ctx.penState.holder,
            ctx.version.value,
          ),
        ]
      : [
          ...expired,
          { target: client, message: { t: "error", code: "room-not-found" } },
        ];
  }
  if (message.t === "one-tap") {
    // Reserve before the async write: two one-taps must not both apply.
    ctx.penState.holder = client;
    ctx.penState.expiresAt = ctx.now() + PEN_TTL_MS;
    await commitWrite(ctx, message.game);
    if (ctx.penState.holder === client) {
      ctx.penState.holder = null;
      ctx.penState.expiresAt = 0;
    }
    return [
      ...expired,
      ...stateWithVersion(null, message.game, null, ctx.version.value),
    ];
  }
  if (ctx.penState.holder !== client) {
    return [...expired, ...blocked(client, ctx.penState.holder)];
  }
  await commitWrite(ctx, message.game);
  ctx.penState.expiresAt = ctx.now() + PEN_TTL_MS;
  return [
    ...expired,
    ...stateWithVersion(null, message.game, client, ctx.version.value),
  ];
}

export interface RoomSocket {
  send: (data: string) => void;
}

export class RoomServer {
  private store: RoomStore;
  private sockets: () => RoomSocket[];
  private clients = new Map<RoomSocket, ClientId>();
  private penState = createPenSession();
  private versionState = createVersionState();
  private presenceState = createPresenceState();
  private seats = new Map<ClientId, Wind>();
  private now: () => number;
  private nextClient = 1;
  private writeBarrier = createWriteBarrier();
  private expiryStore: RoomExpiryStore | undefined;
  private expiresAt: RoomDeadline = 0;
  private expiryReady: Promise<void> | null = null;

  constructor(
    store: RoomStore,
    sockets: () => RoomSocket[],
    options: { now?: () => number; expiry?: RoomExpiryStore } = {},
  ) {
    this.store = store;
    this.sockets = sockets;
    this.now = options.now ?? Date.now;
    this.expiryStore = options.expiry;
  }

  private context(): RoomContext {
    return {
      store: this.store,
      penState: this.penState,
      version: this.versionState,
      writeBarrier: this.writeBarrier,
      presence: this.presenceState,
      seats: this.seats,
      now: this.now,
      expiry: this.expiryStore
        ? {
            expiresAt: this.expiresAt,
            extend: async () => {
              // A Room Code that was never created has no lifetime to extend.
              if (this.expiresAt === 0) {
                return;
              }
              this.expiresAt = this.now() + ROOM_TTL_MS;
              await this.expiryStore!.set(this.expiresAt);
            },
          }
        : undefined,
    };
  }

  private register(socket: RoomSocket): ClientId {
    const existing = this.clients.get(socket);
    if (existing) {
      return existing;
    }
    const client = `phone-${this.nextClient++}`;
    this.clients.set(socket, client);
    return client;
  }

  private deliver(deliveries: RoomDelivery[]): void {
    for (const { target, message } of deliveries) {
      const data = JSON.stringify(message);
      if (target === null) {
        for (const socket of this.sockets()) {
          socket.send(data);
        }
      } else {
        for (const [socket, client] of this.clients) {
          if (client === target) {
            socket.send(data);
          }
        }
      }
    }
  }

  get alarmAt(): number | null {
    const pen = this.penState.holder == null ? null : this.penState.expiresAt;
    const room =
      this.expiresAt === 0 || this.isExpired() ? null : this.expiresAt;
    if (pen == null) {
      return room;
    }
    return room == null ? pen : Math.min(pen, room);
  }

  isExpired(now: number = this.now()): boolean {
    return this.expiryStore != null && hasExpired(this.expiresAt, now);
  }

  // The Worker calls this once when a Room is created so an abandoned Room
  // still gets an alarm even if no Client ever connects.
  start(): Promise<void> {
    return this.ensureExpiry();
  }

  private ensureExpiry(): Promise<void> {
    const store = this.expiryStore;
    if (store == null) {
      return Promise.resolve();
    }
    const pending = this.expiryReady;
    if (pending != null) {
      return pending;
    }
    // Coalesce concurrent reads, but never cache a finished one: a Client may
    // look up a Room before that Room is created, and creation must still
    // give it a lifetime.
    const ready = (async () => {
      const stored = await store.get();
      if (stored != null) {
        this.expiresAt = stored;
        return;
      }
      // A Room Code that was never created has no lifetime.
      if ((await this.store.get()) == null) {
        return;
      }
      this.expiresAt = this.now() + ROOM_TTL_MS;
      await store.set(this.expiresAt);
    })();
    this.expiryReady = ready;
    const forget = () => {
      if (this.expiryReady === ready) {
        this.expiryReady = null;
      }
    };
    void ready.then(forget, forget);
    return ready;
  }

  async expire(now: number = this.now()): Promise<void> {
    await this.ensureExpiry();
    const expiredRoom = this.isExpired(now);
    if (expiredRoom) {
      this.penState.holder = null;
      this.penState.expiresAt = 0;
    }
    const deliveries = expirePen({ ...this.context(), now: () => now });
    if (expiredRoom) {
      deliveries.push(roomExpiredError(null));
    }
    this.deliver(deliveries);
  }

  disconnect(socket: RoomSocket): void {
    const client = this.clients.get(socket);
    this.clients.delete(socket);
    if (client == null) {
      return;
    }
    // A phone leaving is a presence change for everyone still connected, and
    // it drops its Pen too. Neither depends on the phone's Nickname.
    this.presenceState.members.delete(client);
    this.seats.delete(client);
    const deliveries: RoomDelivery[] = [
      ...presenceDelivery(this.presenceState),
      ...seatsDelivery(this.seats),
    ];
    if (this.penState.holder === client) {
      this.penState.holder = null;
      this.penState.expiresAt = 0;
      deliveries.push({ target: null, message: { t: "pen", holder: null } });
    }
    this.deliver(deliveries);
  }

  connect(socket: RoomSocket): ClientId {
    const client = this.register(socket);
    if (this.isExpired()) {
      this.deliver([roomExpiredError(client)]);
      return client;
    }
    // The phone does not appear in presence until hello arrives with its
    // required Nickname. sendWelcome only tells the Client its ID; presence
    // updates come after hello is processed.
    socket.send(JSON.stringify({ t: "welcome", clientId: client }));
    return client;
  }

  async receive(socket: RoomSocket, raw: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (!isClientRoomMessage(parsed)) {
      socket.send(JSON.stringify({ t: "error", code: "invalid-message" }));
      return;
    }
    await this.ensureExpiry();
    const client = this.register(socket);
    this.deliver(await handleRoomMessage(this.context(), parsed, client));
  }
}
