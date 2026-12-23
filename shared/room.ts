import { Schema } from "effect";

import { GameSchema, type Game, WindSchema, type Wind } from "./game";

// Seats are now delivered as a full snapshot and every Client may see every
// Seat, so older Clients would reject the new message. They must reload.
// Version 4 adds the optional hello clientId used to rebind a returning
// Client to its persisted identity after a server restart (#35).
// Version 5 requires a per-Client rebind token alongside that ClientId:
// sequential phone-N ids are guessable once the owner is offline (#55).
export const ROOM_PROTOCOL_VERSION = 5;
// 128-bit rebind tokens, hex-encoded. Minted with crypto.getRandomValues.
export const CLIENT_TOKEN_BYTES = 16;
// Bound on persisted rebind tokens. Oldest departed entries are evicted
// first; a live Client's token is never dropped to make room.
export const ROOM_TOKEN_CAP = 32;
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
    protocol: Schema.Int,
    nickname: Schema.optional(Schema.String),
    seat: Schema.optional(WindSchema),
    // The ClientId from the welcome of a previous connection, presented
    // again so the server can rebind this socket to its persisted identity
    // after a restart. Absent for a first join.
    clientId: Schema.optional(Schema.String),
    // The rebind token welcomed with that ClientId. Both must match; a
    // missing or wrong token refuses the rebind (#55).
    token: Schema.optional(Schema.String),
  }).pipe(Schema.mutable),
  Schema.Struct({ t: Schema.Literal("acquire") }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("mutate"),
    game: GameSchema,
    version: Schema.optional(Schema.Int),
  }).pipe(Schema.mutable),
  Schema.Struct({
    t: Schema.Literal("one-tap"),
    game: GameSchema,
    version: Schema.optional(Schema.Int),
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
    token: Schema.String,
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
    version: Schema.Int,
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

// The rest of a Room's server-side state lives only in memory today, so a
// Durable Object eviction resets the Version under the persisted Game and
// drops the Pen, presence, seats and the Client counter (#35). One blob
// persisted through this seam survives the restart; the socket map cannot
// be persisted and is rebuilt as Clients rebind (see hello's clientId).
export const ClientTokenSchema = Schema.Struct({
  clientId: Schema.String,
  token: Schema.String,
}).pipe(Schema.mutable);
export type ClientToken = typeof ClientTokenSchema.Type;

export const RoomPersistedStateSchema = Schema.Struct({
  version: Schema.Int.pipe(Schema.nonNegative()),
  pen: Schema.Struct({
    holder: ClientIdOrNullSchema,
    expiresAt: Schema.Number.pipe(Schema.nonNegative()),
  }),
  presence: Schema.mutable(Schema.Array(PresenceEntrySchema)),
  seats: Schema.mutable(Schema.Array(SeatAssignmentSchema)),
  nextClient: Schema.Int.pipe(Schema.greaterThanOrEqualTo(1)),
  // Optional so Durable Object blobs written before #55 still validate.
  // A missing field must never fail the load and reset Version to 0.
  tokens: Schema.optional(
    Schema.mutable(Schema.Array(ClientTokenSchema)),
  ),
});
export type RoomPersistedState = typeof RoomPersistedStateSchema.Type;

export const isRoomPersistedState: (
  value: unknown,
) => value is RoomPersistedState = Schema.is(RoomPersistedStateSchema);

export interface RoomStateStore {
  get: () => Promise<RoomPersistedState | undefined>;
  set: (state: RoomPersistedState) => Promise<void>;
}

export interface PenView {
  holder: ClientId | null;
  clientId: ClientId | null;
  deniedBy: ClientId | null;
  // Set when this Client held the Pen and lost it to a takeover, so the UI
  // can say so instead of showing the generic held-by banner. Cleared when
  // this Client next holds the Pen.
  lostPenTo: ClientId | null;
}

export type PenResult =
  | { ok: true }
  | { ok: false; holder: ClientId | null; superseded?: boolean };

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

// The one phone-number parser: the N in a canonical `phone-N` ClientId
// (`phone-1`, never `phone-01` or `phone-0`), or null for anything else.
// Sorting falls back to MAX_SAFE_INTEGER for the null case; the rebind
// check additionally requires 1 <= N < nextClient.
function phoneNumber(clientId: ClientId): number | null {
  const match = /^phone-([1-9]\d*)$/.exec(clientId);
  if (!match) {
    return null;
  }
  const number = Number(match[1]);
  return Number.isSafeInteger(number) ? number : null;
}

export function mintClientToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CLIENT_TOKEN_BYTES));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Length-independent equality would leak the token through timing; compare
// every character even after the first mismatch. Different lengths fail
// without walking the presented value against the stored one.
export function tokensEqual(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function clientNumber(clientId: ClientId): number {
  return phoneNumber(clientId) ?? Number.MAX_SAFE_INTEGER;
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
  // Persists the persisted state (Version included) before a Game write lands,
  // so a crash cannot pair a new Game with an old Version. Absent in tests
  // that construct a context by hand.
  persistState?: () => Promise<void>;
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
// The persisted state (with the new Version) is written before the Game:
// a crash in between leaves the advanced Version over the old Game, so a
// stale write is refused and its writer resyncs, never the reverse (#35).
async function commitWrite(ctx: RoomContext, game: Game): Promise<void> {
  ctx.version.value += 1;
  const write = (async () => {
    await ctx.persistState?.();
    await ctx.store.set(game);
  })();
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
      // Occupied by another Client: a returning Client rebound to its
      // persisted identity re-proposes its own Seat and must keep it (#35).
      const isOccupied = [...ctx.seats.entries()].some(
        ([owner, seat]) => owner !== client && seat === message.seat,
      );
      const seatInGame = Number(message.seat) - 1 < game.scores.length;
      if (isOccupied || !seatInGame) {
        // The Room lives (a Game was loaded above), so resync it before the
        // error: otherwise a fresh Client keeps only seats + seat-taken, its
        // snapshot stays empty, and a full room renders as "does not exist"
        // (#47). State first lets the Client keep the Game and the status.
        return [
          ...seatsDelivery(ctx.seats),
          ...stateWithVersion(client, game, ctx.penState.holder, ctx.version.value),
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
  // and answers with the current Game so the Client replaces its view. An
  // absent Version never matches: it skips no check, so a Client that has not
  // yet received a snapshot resyncs instead of overwriting blindly (#50).
  if (message.version !== ctx.version.value) {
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
  // Cloudflare hibernation attachments (`serializeAttachment` /
  // `deserializeAttachment`). Optional so unit-test fakes stay valid.
  // Only the ClientId is stored — never a secret or token (#49, #55).
  serializeAttachment?: (attachment: unknown) => void;
  deserializeAttachment?: () => unknown;
}

// Written on accept before a ClientId exists, so a socket waiting to say
// hello is distinct from a pre-#49 socket that has no attachment at all.
const UNBOUND_ATTACHMENT = { clientId: null };

type SocketIdentity =
  | { kind: "legacy" }
  | { kind: "unbound" }
  | { kind: "bound"; clientId: ClientId }
  | { kind: "malformed" };

function readAttachment(socket: RoomSocket): SocketIdentity {
  if (typeof socket.deserializeAttachment !== "function") {
    return { kind: "legacy" };
  }
  const raw = socket.deserializeAttachment();
  // Cloudflare returns null when serializeAttachment was never called.
  if (raw == null) {
    return { kind: "legacy" };
  }
  if (typeof raw !== "object" || !("clientId" in raw)) {
    return { kind: "malformed" };
  }
  const clientId = (raw as { clientId: unknown }).clientId;
  if (clientId === null) {
    return { kind: "unbound" };
  }
  if (typeof clientId === "string" && clientId.length > 0) {
    return { kind: "bound", clientId };
  }
  return { kind: "malformed" };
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
  // Issuance order: oldest first, so eviction can drop departed entries
  // from the front without scanning a separate timestamp.
  private tokens: ClientToken[] = [];
  private writeBarrier = createWriteBarrier();
  private expiryStore: RoomExpiryStore | undefined;
  private expiresAt: RoomDeadline = 0;
  private expiryReady: Promise<void> | null = null;
  private stateStore: RoomStateStore | undefined;
  private stateReady: Promise<void> | null = null;
  private stateLoaded = false;

  constructor(
    store: RoomStore,
    sockets: () => RoomSocket[],
    options: {
      now?: () => number;
      expiry?: RoomExpiryStore;
      state?: RoomStateStore;
    } = {},
  ) {
    this.store = store;
    this.sockets = sockets;
    this.now = options.now ?? Date.now;
    this.expiryStore = options.expiry;
    this.stateStore = options.state;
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
      persistState: () => this.persistState(),
    };
  }

  private stateSnapshot(): RoomPersistedState {
    return {
      version: this.versionState.value,
      pen: {
        holder: this.penState.holder,
        expiresAt: this.penState.expiresAt,
      },
      presence: presenceList(this.presenceState),
      seats: seatList(this.seats),
      nextClient: this.nextClient,
      tokens: this.tokens.map((entry) => ({ ...entry })),
    };
  }

  private async persistState(): Promise<void> {
    if (this.stateStore == null) {
      return;
    }
    await this.stateStore.set(this.stateSnapshot());
  }

  // Load the persisted state once per instance: after a successful load
  // this instance's memory is authoritative and every mutation persists
  // through it. A missing blob (a Room created before #35) or an invalid
  // one starts from defaults and persists them, so the next restart loads
  // a Version instead of resetting it again. A store *error* is different:
  // it propagates and the load is retried next time, so a transient failure
  // can never overwrite a good blob with Version 0 defaults.
  private ensureState(): Promise<void> {
    const store = this.stateStore;
    if (store == null || this.stateLoaded) {
      return Promise.resolve();
    }
    if (this.stateReady != null) {
      return this.stateReady;
    }
    const ready = (async () => {
      const stored: unknown = await store.get();
      if (isRoomPersistedState(stored)) {
        this.versionState.value = stored.version;
        this.penState.holder = stored.pen.holder;
        this.penState.expiresAt = stored.pen.expiresAt;
        this.presenceState.members = new Map(
          stored.presence.map((entry) => [entry.clientId, entry.nickname]),
        );
        this.seats.clear();
        for (const { clientId, seat } of stored.seats) {
          this.seats.set(clientId, seat);
        }
        this.nextClient = stored.nextClient;
        this.tokens = stored.tokens
          ? stored.tokens.map((entry) => ({ ...entry }))
          : [];
      } else {
        await this.persistState();
      }
      this.stateLoaded = true;
    })();
    this.stateReady = ready;
    // Coalesce concurrent loads, but forget the settled promise like the
    // expiry lookup: a failed load must be retryable by the next caller.
    const forget = () => {
      if (this.stateReady === ready) {
        this.stateReady = null;
      }
    };
    void ready.then(forget, forget);
    return ready;
  }

  // A returning Client presents the ClientId from its previous welcome.
  // The rebind is honoured only for an identity this Room issued and that
  // no live socket currently holds. Hibernation attachments restore that
  // hold after a Durable Object wake, so a silent restored socket still
  // blocks a steal (#49). A live socket with no attachment (accepted
  // before this change) is unidentified and still refuses every rebind.
  // A newly accepted socket whose attachment says "no ClientId yet" does
  // not block: it is waiting to hello, not holding a silent identity.
  // "Issued" is wider than present/seated/holding: a clean disconnect
  // deletes those, yet the device may be returning from a reload rather
  // than gone for good, and the persisted counter still proves the Room
  // issued its ClientId (#46). The live-socket guards below are what
  // forbid stealing an identity a connected Client is using.
  private wasIssued(clientId: ClientId): boolean {
    const number = phoneNumber(clientId);
    return number != null && number >= 1 && number < this.nextClient;
  }

  private tokenOf(clientId: ClientId): string | undefined {
    return this.tokens.find((entry) => entry.clientId === clientId)?.token;
  }

  private tokenMatches(clientId: ClientId, presented: string | undefined): boolean {
    if (presented == null || presented === "") {
      return false;
    }
    const stored = this.tokenOf(clientId);
    return stored != null && tokensEqual(stored, presented);
  }

  private isLiveClient(clientId: ClientId): boolean {
    if (this.presenceState.members.has(clientId)) {
      return true;
    }
    this.restoreAll();
    for (const id of this.clients.values()) {
      if (id === clientId) {
        return true;
      }
    }
    return false;
  }

  // Drop oldest departed tokens until the list is within the cap. Live
  // Clients keep theirs even if that leaves the list temporarily over cap.
  private evictTokens(): void {
    while (this.tokens.length > ROOM_TOKEN_CAP) {
      const index = this.tokens.findIndex(
        (entry) => !this.isLiveClient(entry.clientId),
      );
      if (index < 0) {
        return;
      }
      this.tokens.splice(index, 1);
    }
  }

  // Mint once per Client identity. A later hello or a successful rebind
  // reuses the stored token so a dropped welcome cannot lock the owner out.
  private ensureToken(clientId: ClientId): string {
    const existing = this.tokenOf(clientId);
    if (existing != null) {
      return existing;
    }
    const token = mintClientToken();
    this.tokens.push({ clientId, token });
    this.evictTokens();
    return token;
  }

  private writeAttachment(socket: RoomSocket, clientId: ClientId | null): void {
    socket.serializeAttachment?.(
      clientId == null ? UNBOUND_ATTACHMENT : { clientId },
    );
  }

  // Rebuild socket -> ClientId from the hibernation attachment when the
  // in-memory map was wiped by a Durable Object wake.
  private restore(socket: RoomSocket): ClientId | undefined {
    const mapped = this.clients.get(socket);
    if (mapped != null) {
      return mapped;
    }
    const identity = readAttachment(socket);
    if (identity.kind !== "bound") {
      return undefined;
    }
    this.clients.set(socket, identity.clientId);
    return identity.clientId;
  }

  private restoreAll(): void {
    for (const socket of this.sockets()) {
      this.restore(socket);
    }
  }

  private bind(socket: RoomSocket, client: ClientId): void {
    this.clients.set(socket, client);
    this.writeAttachment(socket, client);
  }

  private rebindable(rebindId: ClientId, socket: RoomSocket): boolean {
    const known =
      this.wasIssued(rebindId) ||
      this.presenceState.members.has(rebindId) ||
      this.seats.has(rebindId) ||
      this.penState.holder === rebindId;
    if (!known) {
      return false;
    }
    this.restoreAll();
    for (const [other, id] of this.clients) {
      if (id === rebindId && other !== socket) {
        return false;
      }
    }
    for (const live of this.sockets()) {
      if (live === socket || this.clients.has(live)) {
        continue;
      }
      // Unbound: accepted, no ClientId yet. Anything else still live and
      // unmapped is a legacy or malformed attachment and may be holding
      // an identity we cannot see.
      if (readAttachment(live).kind === "unbound") {
        continue;
      }
      return false;
    }
    return true;
  }

  private register(socket: RoomSocket): ClientId {
    const existing = this.restore(socket);
    if (existing) {
      return existing;
    }
    const client = `phone-${this.nextClient++}`;
    this.bind(socket, client);
    return client;
  }

  private deliver(deliveries: RoomDelivery[]): void {
    this.restoreAll();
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
  // still gets an alarm even if no Client ever connects. The persisted state loads
  // first so alarmAt already reflects a persisted Pen after a restart.
  async start(): Promise<void> {
    await this.ensureState();
    await this.ensureExpiry();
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
    await this.ensureState();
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
    await this.persistState();
    this.deliver(deliveries);
    // Drop restored identities so a recreated Room on this Durable Object
    // cannot collide with an old phone-N still sitting on a live socket.
    if (expiredRoom) {
      for (const socket of this.sockets()) {
        this.clients.delete(socket);
        socket.serializeAttachment?.(null);
      }
    }
  }

  async disconnect(socket: RoomSocket): Promise<void> {
    const client = this.restore(socket);
    this.clients.delete(socket);
    // Drop the attachment before broadcasts: deliver() restores identities
    // from live sockets, and a closing socket can still be listed.
    socket.serializeAttachment?.(null);
    if (client == null) {
      return;
    }
    await this.ensureState();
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
    // Persisted before the broadcasts land, so an eviction in between
    // cannot resurrect this Client's presence, Seat or Pen (#35).
    await this.persistState();
    this.deliver(deliveries);
  }

  connect(socket: RoomSocket): ClientId {
    const client = this.register(socket);
    if (this.isExpired()) {
      this.deliver([roomExpiredError(client)]);
      return client;
    }
    // No welcome here: a frame sent in webSocketOpen never reaches the
    // Client through the hibernation accept (measured against the live
    // Worker with a raw WebSocket client — presence/seats/state after
    // hello arrive, the open-time welcome does not). The Client only
    // learns its ClientId from a welcome, so receiving one on the first
    // hello — when the socket pair is proven in both directions — is
    // what makes identity (stored ClientId, Seat attribution) work live.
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
    await this.ensureState();
    await this.ensureExpiry();
    let client = this.register(socket);
    // Protocol is checked before rebind so a mismatched hello cannot
    // claim an identity. Welcome still rides this hello first: the live
    // gate asserts welcome, then protocol-mismatch.
    if (
      parsed.t === "hello" &&
      parsed.protocol === ROOM_PROTOCOL_VERSION &&
      parsed.clientId !== undefined &&
      parsed.clientId !== client &&
      this.rebindable(parsed.clientId, socket) &&
      this.tokenMatches(parsed.clientId, parsed.token)
    ) {
      // Rebind this socket to the returning Client's persisted identity
      // and tell it at once: the welcome sent at connect named the fresh
      // registration, which the rebind supersedes. The fresh registration
      // may already have entered presence (an earlier hello on this
      // socket that was refused is now honoured); it goes away here.
      this.presenceState.members.delete(client);
      this.seats.delete(client);
      this.bind(socket, parsed.clientId);
      client = parsed.clientId;
    }
    // Welcome on hello (see connect): the effective ClientId — rebound
    // when the block above honoured a presentation, fresh otherwise —
    // reaches the Client ahead of this hello's own deliveries. The
    // rebind token rides only this direct welcome, never a broadcast.
    if (parsed.t === "hello") {
      const token = this.ensureToken(client);
      socket.send(JSON.stringify({ t: "welcome", clientId: client, token }));
    }
    const deliveries = await handleRoomMessage(
      this.context(),
      parsed,
      client,
    );
    await this.persistState();
    this.deliver(deliveries);
  }
}
