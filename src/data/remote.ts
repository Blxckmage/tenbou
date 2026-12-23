import { useSyncExternalStore } from "react";
import { Data, Effect, Option as EffectOption } from "effect";

import { type Game, type ScoreSettings } from "../../shared/game";
import {
  type ClientRoomMessage,
  isRoomCode,
  isServerRoomMessage,
  PEN_HEARTBEAT_MS,
  type PenResult,
  type PenView,
  type PresenceEntry,
  ROOM_INITIAL_VERSION,
  ROOM_PROTOCOL_VERSION,
  type ServerRoomMessage,
  type Wind,
} from "../../shared/room";
import { NICKNAME_STORAGE_KEY, readDeviceNickname } from "../lib/nickname";
import { none, type Option, some } from "../lib/option";
import { type IRepository, type SeatAssignment } from "./interfaces";

export type RoomStatus =
  | { t: "connecting" }
  | { t: "connected" }
  | { t: "reconnecting" }
  | { t: "seat-taken" }
  | { t: "not-found" }
  | { t: "expired" }
  | { t: "error" }
  // The device has no Nickname yet: hello was not sent, and the Room page
  // asks for one in-flow instead of the join dying on invalid-message (#35).
  | { t: "nickname-required" }
  // The server speaks a different protocol version; the Room page asks the
  // user to reload rather than showing the generic unavailable error.
  | { t: "protocol-mismatch" };

export interface RoomRepository extends IRepository {
  useStatus: () => RoomStatus;
  getStatus: () => RoomStatus;
  close: () => void;
  setNickname: (nickname: string) => void;
}

function serverUrl(): string {
  return String(import.meta.env.VITE_ROOM_SERVER_URL ?? "");
}

export function roomLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/room/${code}`;
}

// The ClientId and rebind token the server welcomed this Client with,
// remembered per Room Code the way the Nickname and Seat are remembered,
// so a full page reload can present the pair in hello and rebind to the
// same Client instead of registering as a stranger (#46, #55). Identity
// keys on this ClientId only; the Nickname stays a label and is never
// used as identity. The token is the proof that this device owns the id.
type StoredIdentity = { clientId: string; token: string | null };

function clientIdStorageKey(code: string): string {
  return `tenbou.room-client:${code}`;
}

function readStoredIdentity(code: string): StoredIdentity | null {
  const stored = globalThis.localStorage?.getItem(clientIdStorageKey(code));
  if (stored == null) {
    return null;
  }
  const trimmed = stored.trim();
  if (trimmed === "") {
    return null;
  }
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "clientId" in parsed &&
        typeof parsed.clientId === "string" &&
        parsed.clientId.trim() !== ""
      ) {
        const token =
          "token" in parsed &&
          typeof parsed.token === "string" &&
          parsed.token.trim() !== ""
            ? parsed.token
            : null;
        return { clientId: parsed.clientId.trim(), token };
      }
    } catch {
      return null;
    }
    return null;
  }
  // Pre-#55 entries stored the ClientId alone. Presenting it without a
  // token is refused once; the welcome that follows stores the new pair.
  return { clientId: trimmed, token: null };
}

function storeIdentity(
  code: string,
  clientId: string,
  token: string | null,
): void {
  globalThis.localStorage?.setItem(
    clientIdStorageKey(code),
    token != null && token !== ""
      ? JSON.stringify({ clientId, token })
      : clientId,
  );
}

export class RoomCreationFailed extends Data.TaggedError(
  "RoomCreationFailed",
)<{
  readonly status: number;
}> {}

export class RoomInvalidCode extends Data.TaggedError("RoomInvalidCode") {}

export type RoomCreationError = RoomCreationFailed | RoomInvalidCode;

// A pending request cancelled by a close, replacement, or socket drop. This
// never escapes the repository: boundary methods map it back to the
// behaviour the old synthetic blocked message produced (#39, Q18).
// `superseded` marks the one cancellation caused by a newer request from
// this same Client, which Pen callers surface distinctly (#35).
class RequestCancelled extends Data.TaggedError("RequestCancelled")<{
  readonly superseded?: boolean;
}> {}

export const createRoom = (
  game: Game,
): Effect.Effect<string, RoomCreationError> =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(`${serverUrl()}/rooms`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(game),
        }),
      catch: () => new RoomCreationFailed({ status: 0 }),
    });
    if (!response.ok) {
      return yield* Effect.fail(
        new RoomCreationFailed({ status: response.status }),
      );
    }
    const body: unknown = yield* Effect.tryPromise({
      try: () => response.json(),
      catch: () => new RoomInvalidCode(),
    });
    if (
      typeof body !== "object" ||
      body === null ||
      !("code" in body) ||
      typeof body.code !== "string" ||
      !isRoomCode(body.code)
    ) {
      return yield* Effect.fail(new RoomInvalidCode());
    }
    return body.code;
  });

export function remoteRepository(code: string, proposedSeat?: Wind): RoomRepository {
  let snapshot: Option<Game> | null = null;
  let status: RoomStatus = { t: "connecting" };
  // The ClientId + token presented for rebind in the next hello,
  // snapshotted when a socket is created: the fresh welcome for that
  // socket may be processed before its open handler runs, and must not
  // overwrite the identity being rebound. The pair stays together so a
  // ghost refusal cannot mix an old ClientId with a new token.
  let pendingRebind: StoredIdentity | null = null;
  // The stored pair at repository creation: the identity this Client
  // tries to rebind to on every socket while it is unresolved. If a rebind
  // is refused because the old socket is still live server-side (a ghost),
  // the stranger welcome must not overwrite the stored pair, and the next
  // hello presents the target again instead of the stranger pair — the ghost
  // dying later then lets the rebind land (#46). The target clears only
  // when identity settles: a welcome matching it, or this Client actually
  // seated under a different id in a seats snapshot.
  let rebindTarget: StoredIdentity | null = readStoredIdentity(code);
  // Last welcome on this repository, kept so a seats snapshot that
  // promotes a stranger identity can store that welcome's token with it.
  let welcomed: StoredIdentity | null = null;
  // The Version the current snapshot was sent at; every write is based on it.
  let version: number = ROOM_INITIAL_VERSION;
  let pen: PenView = {
    holder: null,
    clientId: null,
    deniedBy: null,
    lostPenTo: null,
  };
  // Connected phones and their labels, replaced only by a presence message so
  // the snapshot stays stable for useSyncExternalStore.
  let presence: PresenceEntry[] = [];
  let seatAssignments: SeatAssignment[] = [];
  let socket: WebSocket | null = null;
  let active = false;
  let failed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let pending: {
    accept: (message: ServerRoomMessage) => boolean;
    resolve: (message: ServerRoomMessage) => void;
    reject: (error: RequestCancelled) => void;
    queuedMessage?: ClientRoomMessage;
  } | null = null;
  // An action can be cancelled before its acquire reaches the server. Release
  // as soon as that grant lands so a cancelled action never leaves the Pen held.
  let releaseOnGrant = false;
  const queued: ClientRoomMessage[] = [];
  const dequeue = (message: ClientRoomMessage) => {
    const at = queued.indexOf(message);
    if (at >= 0) {
      queued.splice(at, 1);
    }
  };
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const update = (next: Option<Game> | null, nextStatus: RoomStatus) => {
    snapshot = next;
    status = nextStatus;
    notify();
  };

  const send = (message: ClientRoomMessage) => {
    if (socket != null && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };

  const holdsPen = () => pen.clientId != null && pen.holder === pen.clientId;

  const setPen = (next: typeof pen) => {
    pen = next;
    if (holdsPen() && heartbeat == null) {
      heartbeat = setInterval(() => send({ t: "heartbeat" }), PEN_HEARTBEAT_MS);
    } else if (!holdsPen() && heartbeat != null) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
    notify();
  };

  const penFromHolder = (holder: typeof pen.holder) => ({
    holder,
    deniedBy: holder == null || holder === pen.clientId ? null : holder,
    lostPenTo:
      holder != null && holder === pen.clientId ? null : pen.lostPenTo,
  });

  const process = (message: ServerRoomMessage) => {
    switch (message.t) {
      case "welcome":
        // Remember the welcomed identity for this Room: a later page load
        // presents it in hello so the server rebinds this Client (presence,
        // Seat, Pen) instead of registering a stranger.
        // A stranger welcome that differs from the unresolved rebind
        // target is not stored: the target stays the recovery path while
        // the ghost socket lives. A welcome matching the target settles
        // identity (storing the same pair is harmless). A legacy id-only
        // target has no token, so the refused rebind's new welcome is
        // stored at once rather than retried forever.
        welcomed = { clientId: message.clientId, token: message.token };
        if (
          rebindTarget == null ||
          message.clientId === rebindTarget.clientId ||
          rebindTarget.token == null
        ) {
          storeIdentity(code, message.clientId, message.token);
          rebindTarget = null;
        }
        setPen({
          ...pen,
          clientId: message.clientId,
          lostPenTo:
            pen.holder === message.clientId ? null : pen.lostPenTo,
        });
        return;
      case "presence":
        presence = message.clients;
        notify();
        return;
      case "version":
        version = message.version;
        return;
      case "state":
        // A refusal is delivered as state too: replacing the view is the only
        // response to a stale write, so no retry is ever attempted here.
        update(some(message.game), { t: "connected" });
        setPen({ ...pen, ...penFromHolder(message.pen) });
        return;
      case "pen":
        setPen({ ...pen, ...penFromHolder(message.holder) });
        return;
      case "blocked":
        setPen({ ...pen, deniedBy: message.holder });
        return;
      case "pen-lost":
        setPen({
          ...pen,
          holder: message.winner,
          deniedBy: message.winner,
          // Only the previous holder is told it lost the Pen; everyone
          // else just sees the new holder in the usual banner.
          lostPenTo:
            pen.holder != null && pen.holder === pen.clientId
              ? message.winner
              : pen.lostPenTo,
        });
        return;
      // A Seat snapshot replaces the previous list, so a Client that left
      // frees its Seat everywhere.
      case "seats":
        seatAssignments = message.seats;
        // Identity settled under a different id: this Client is actually
        // seated as the stranger the server welcomed, so the stored id
        // follows it and the old rebind target is done. A snapshot that
        // seats only the ghost (the target) does not promote — pen.clientId
        // is the stranger then, and it is not in the list.
        if (
          rebindTarget != null &&
          pen.clientId != null &&
          pen.clientId !== rebindTarget.clientId &&
          message.seats.some((seat) => seat.clientId === pen.clientId)
        ) {
          storeIdentity(
            code,
            pen.clientId,
            welcomed?.clientId === pen.clientId ? welcomed.token : null,
          );
          rebindTarget = null;
        }
        notify();
        return;
      case "error":
        if (message.code === "room-not-found") {
          failed = true;
          update(none(), { t: "not-found" });
          socket?.close();
        } else if (message.code === "room-expired") {
          failed = true;
          update(none(), { t: "expired" });
          socket?.close();
        } else if (message.code === "seat-taken") {
          // Keep the repository alive and let the Lobby ask for another Seat;
          // the next proposal creates a fresh repository anyway.
          update(snapshot ?? none(), { t: "seat-taken" });
        } else if (message.code === "protocol-mismatch") {
          // Keep the socket as it was; the Room page offers a reload, which
          // is the remedy older Clients were always told to use (#35).
          update(snapshot ?? none(), { t: "protocol-mismatch" });
        } else {
          update(snapshot ?? none(), { t: "error" });
        }
        return;
    }
  };

  // hello presents the ClientId and token of a previous connection when
  // this Client has them, so after a server restart the server can rebind
  // this socket to the persisted identity (presence, Seat, Pen) instead of
  // minting a stranger (#35, #55). A first join has no pair to present.
  const sendHello = (nickname: string) => {
    send({
      t: "hello",
      protocol: ROOM_PROTOCOL_VERSION,
      nickname,
      ...(proposedSeat ? { seat: proposedSeat } : {}),
      ...(pendingRebind != null ? { clientId: pendingRebind.clientId } : {}),
      ...(pendingRebind?.token != null ? { token: pendingRebind.token } : {}),
    });
    for (const message of queued.splice(0)) {
      send(message);
    }
  };

  const connect = () => {
    if (failed || !active) {
      return;
    }
    // ensureConnected can race the scheduled retry; a Room has one socket.
    if (retry != null) {
      clearTimeout(retry);
      retry = undefined;
    }
    // An unresolved rebind target is presented on every socket, ahead of
    // any stranger id this page was welcomed with: while the ghost lives
    // the rebind is refused, and when it dies the next hello lands it.
    // Settled identity falls back to the in-memory pair, then the stored
    // pair a fresh page load was welcomed with before (#46, #55). The
    // server honours a presented pair only when no live socket holds it.
    pendingRebind =
      rebindTarget ??
      (pen.clientId != null && welcomed?.clientId === pen.clientId
        ? welcomed
        : null) ??
      readStoredIdentity(code);
    const next = new WebSocket(
      `${serverUrl().replace(/^http/, "ws")}/rooms/${code}/ws`,
    );
    socket = next;
    next.onopen = () => {
      if (socket === next) {
        // The device Nickname is read at connect time, so a reload or a new
        // join reuses the label saved on this device. It is a label only: the
        // server does not use it to decide anything. Without one, hello is
        // not sent at all and the Room page asks for a Nickname in-flow
        // (#35); queued messages wait for that hello.
        const nickname = readDeviceNickname()?.trim();
        if (!nickname) {
          update(snapshot ?? none(), { t: "nickname-required" });
          return;
        }
        sendHello(nickname);
      }
    };
    next.onmessage = (event: MessageEvent) => {
      if (socket !== next) {
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data as string);
      } catch {
        return;
      }
      if (!isServerRoomMessage(parsed)) {
        return;
      }
      const message = parsed;
      process(message);
      if (pending?.accept(message)) {
        const { resolve } = pending;
        pending = null;
        resolve(message);
      }
    };
    next.onclose = () => {
      if (failed || !active || socket !== next) {
        return;
      }
      // A dropped Client becomes a Viewer: it cannot hold the Pen, send a
      // heartbeat, or leave a write pending while the socket is gone. The
      // claimed ClientId itself is kept, for the next hello.
      setPen({ ...pen, holder: null, deniedBy: null, lostPenTo: null });
      if (pending != null) {
        // Its queued copy goes with it, or the reconnect would send a
        // request the caller was already told had failed (#35).
        if (pending.queuedMessage != null) {
          dequeue(pending.queuedMessage);
        }
        pending.reject(new RequestCancelled({}));
        pending = null;
      }
      if (snapshot?.ok) {
        // Keep the last Game on screen, but marked stale until the server
        // resyncs. Nothing is queued; writes are refused while reconnecting.
        update(snapshot, { t: "reconnecting" });
        retry = setTimeout(connect, 1000);
      } else if (!readDeviceNickname()?.trim()) {
        // Still waiting on a Nickname: the prompt stays up across the drop.
        update(none(), { t: "nickname-required" });
      } else {
        update(none(), { t: "error" });
      }
    };
  };

  const ensureConnected = () => {
    if (failed) {
      return;
    }
    active = true;
    if (socket == null || socket.readyState === WebSocket.CLOSED) {
      connect();
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    ensureConnected();
    return () => listeners.delete(listener);
  };

  const request = (
    message: ClientRoomMessage,
    accept: (reply: ServerRoomMessage) => boolean,
    allowQueue = true,
  ): Effect.Effect<ServerRoomMessage, RequestCancelled> => {
    ensureConnected();
    // Mutations are never queued while disconnected: #1 forbids replayed writes.
    if (!allowQueue && socket?.readyState !== WebSocket.OPEN) {
      return Effect.succeed<ServerRoomMessage>({ t: "blocked", holder: null });
    }
    return Effect.async<ServerRoomMessage, RequestCancelled>((resume) => {
      // A newer request supersedes the pending one. Its queued copy (if
      // the socket was down) is removed with it, so a cancelled request
      // can never fire on reconnect (#35).
      const previous = pending;
      if (previous != null) {
        if (previous.queuedMessage != null) {
          dequeue(previous.queuedMessage);
        }
        previous.reject(new RequestCancelled({ superseded: true }));
      }
      const entry: NonNullable<typeof pending> = {
        accept,
        resolve: (reply: ServerRoomMessage) =>
          resume(Effect.succeed(reply)),
        reject: (error: RequestCancelled) => resume(Effect.fail(error)),
      };
      pending = entry;
      if (socket?.readyState === WebSocket.OPEN) {
        send(message);
      } else {
        queued.push(message);
        entry.queuedMessage = message;
      }
      return Effect.sync(() => {
        if (pending === entry) {
          pending = null;
        }
        if (entry.queuedMessage != null) {
          dequeue(entry.queuedMessage);
        }
      });
    });
  };

  // A state reply grants the Pen; blocked names the Client that kept it.
  const penReply = (reply: ServerRoomMessage): PenResult =>
    reply.t === "state"
      ? { ok: true }
      : { ok: false, holder: reply.t === "blocked" ? reply.holder : null };

  const granted = (reply: ServerRoomMessage) =>
    reply.t === "blocked" ||
    (reply.t === "state" && pen.clientId != null && reply.pen === pen.clientId);

  const toEffectOption = <A>(option: Option<A>) =>
    option.ok ? EffectOption.some(option.value) : EffectOption.none();

  const sendRelease = () =>
    Effect.catchAll(
      request({ t: "release" }, (reply) => reply.t === "pen"),
      () => Effect.void,
    );

  // Terminal for getGame subscribers: reconnecting and nickname-required
  // wait for a resync or the user; these answer with what we have.
  const isTerminalStatus = (value: RoomStatus) =>
    value.t === "not-found" ||
    value.t === "expired" ||
    value.t === "error" ||
    value.t === "protocol-mismatch";

  const getGameEffect = (): Effect.Effect<
    EffectOption.Option<Game>,
    never
  > =>
    Effect.async((resume) => {
      ensureConnected();
      if (isTerminalStatus(status)) {
        resume(Effect.succeed(toEffectOption(snapshot ?? none())));
        return;
      }
      if (snapshot != null) {
        resume(Effect.succeed(toEffectOption(snapshot)));
        return;
      }
      const unsubscribe = subscribe(() => {
        if (snapshot != null) {
          unsubscribe();
          resume(Effect.succeed(toEffectOption(snapshot)));
        } else if (isTerminalStatus(status)) {
          unsubscribe();
          resume(Effect.succeed(EffectOption.none()));
        }
      });
      return Effect.sync(unsubscribe);
    });

  const setGameEffect = (_id: string, game: Game) =>
    // Every write names the Version this Client's Game was based on. The
    // server refuses it if another write has landed in the meantime. A
    // cancelled write resolves silently, as the blocked sentinel did.
    Effect.catchAll(
      request(
        holdsPen()
          ? { t: "mutate", game, version }
          : { t: "one-tap", game, version },
        (reply) => reply.t === "state" || reply.t === "blocked",
        false,
      ),
      () => Effect.void,
    );

  const getSettingsEffect = () =>
    Effect.map(getGameEffect(), (game) =>
      EffectOption.map(game, (g) => g.settings),
    );

  const setSettingsEffect = (id: string, settings: ScoreSettings) =>
    Effect.gen(function* () {
      const game = yield* getGameEffect();
      if (EffectOption.isSome(game)) {
        yield* setGameEffect(id, { ...game.value, settings });
      }
    });

  // Cancellation maps back to the blocked reply the sentinel used to
  // synthesize, preserving penReply's observable behaviour (#39, Q18) —
  // except a newer request from this Client superseding this one, which
  // is reported as superseded instead of a false "blocked by holder" (#35).
  const penRequest = (
    message: ClientRoomMessage,
    accept: (reply: ServerRoomMessage) => boolean,
  ) =>
    Effect.catchAll(
      Effect.map(request(message, accept), penReply),
      (error: RequestCancelled) =>
        Effect.succeed<PenResult>(
          error.superseded
            ? { ok: false, holder: null, superseded: true }
            : { ok: false, holder: null },
        ),
    );

  const acquirePenEffect = () =>
    Effect.gen(function* () {
      releaseOnGrant = false;
      const result = yield* penRequest({ t: "acquire" }, granted);
      if (result.ok && releaseOnGrant) {
        setPen({ ...pen, holder: null, deniedBy: null });
        yield* sendRelease();
      }
      return result;
    });

  const releasePenEffect = () =>
    Effect.gen(function* () {
      if (!holdsPen()) {
        // Keep the observed holder visible: a Viewer cancelling an action
        // was never granted the Pen, and the holder may still be using it.
        releaseOnGrant = true;
        return;
      }
      setPen({ ...pen, holder: null, deniedBy: null });
      yield* sendRelease();
    });

  const takeOverPenEffect = () =>
    Effect.gen(function* () {
      return yield* penRequest({ t: "takeover", from: pen.holder }, granted);
    });

  // The in-flow answer to a nickname-required status: save the label the
  // way the join dialogs do, then join on the waiting socket (or the next
  // one, if it already dropped).
  const setNickname = (nickname: string) => {
    const label = nickname.trim();
    if (!label) {
      return;
    }
    globalThis.localStorage?.setItem(NICKNAME_STORAGE_KEY, label);
    if (
      socket != null &&
      socket.readyState === WebSocket.OPEN &&
      status.t === "nickname-required"
    ) {
      update(snapshot ?? none(), { t: "connecting" });
      sendHello(label);
    } else {
      ensureConnected();
    }
  };

  return {
    setNickname,
    getGame: (_id: string) => getGameEffect(),
    setGame: (id: string, game: Game) => setGameEffect(id, game),
    useGame: () => useSyncExternalStore(subscribe, () => snapshot),
    getSettings: () => getSettingsEffect(),
    setSettings: (id: string, settings: ScoreSettings) =>
      setSettingsEffect(id, settings),
    useSettings() {
      const game = useSyncExternalStore(subscribe, () => snapshot);
      return game == null ? null : game.ok ? some(game.value.settings) : none();
    },
    getPen: () => pen,
    usePen: () => useSyncExternalStore(subscribe, () => pen),
    getPresence: () => {
      ensureConnected();
      return presence;
    },
    usePresence: () => useSyncExternalStore(subscribe, () => presence),
    getSeats: () => seatAssignments,
    useSeats: () => useSyncExternalStore(subscribe, () => seatAssignments),
    getSeat: (clientId: string) => seatAssignments.find((s) => s.clientId === clientId),
    useSeat: (clientId: string) =>
      useSyncExternalStore(subscribe, () => seatAssignments.find((s) => s.clientId === clientId)),
    acquirePen: () => acquirePenEffect(),
    releasePen: () => releasePenEffect(),
    takeOverPen: () => takeOverPenEffect(),
    useStatus: () => useSyncExternalStore(subscribe, () => status),
    getStatus: () => status,
    close(): void {
      active = false;
      releaseOnGrant = false;
      if (retry != null) {
        clearTimeout(retry);
      }
      if (heartbeat != null) {
        clearInterval(heartbeat);
        heartbeat = undefined;
      }
      if (pending != null) {
        pending.reject(new RequestCancelled({}));
        pending = null;
      }
      queued.length = 0;
      const current = socket;
      socket = null;
      current?.close();
      listeners.clear();
    },
  };
}
