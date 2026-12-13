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
import { readDeviceNickname } from "../lib/nickname";
import { none, type Option, some } from "../lib/option";
import { type IRepository, type SeatAssignment } from "./interfaces";

export type RoomStatus =
  | { t: "connecting" }
  | { t: "connected" }
  | { t: "reconnecting" }
  | { t: "seat-taken" }
  | { t: "not-found" }
  | { t: "expired" }
  | { t: "error" };

export interface RoomRepository extends IRepository {
  useStatus: () => RoomStatus;
  getStatus: () => RoomStatus;
  close: () => void;
}

function serverUrl(): string {
  return String(import.meta.env.VITE_ROOM_SERVER_URL ?? "");
}

export function roomLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/room/${code}`;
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
class RequestCancelled extends Data.TaggedError("RequestCancelled") {}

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
  // The Version the current snapshot was sent at; every write is based on it.
  let version: number = ROOM_INITIAL_VERSION;
  let pen: PenView = { holder: null, clientId: null, deniedBy: null };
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
  } | null = null;
  // An action can be cancelled before its acquire reaches the server. Release
  // as soon as that grant lands so a cancelled action never leaves the Pen held.
  let releaseOnGrant = false;
  const queued: ClientRoomMessage[] = [];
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
  });

  const process = (message: ServerRoomMessage) => {
    switch (message.t) {
      case "welcome":
        setPen({ ...pen, clientId: message.clientId });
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
        setPen({ ...pen, holder: message.winner, deniedBy: message.winner });
        return;
      // A Seat snapshot replaces the previous list, so a Client that left
      // frees its Seat everywhere.
      case "seats":
        seatAssignments = message.seats;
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
        } else {
          update(snapshot ?? none(), { t: "error" });
        }
        return;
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
    const next = new WebSocket(
      `${serverUrl().replace(/^http/, "ws")}/rooms/${code}/ws`,
    );
    socket = next;
    next.onopen = () => {
      if (socket === next) {
        // The device Nickname is read at connect time, so a reload or a new
        // join reuses the label saved on this device. It is a label only: the
        // server does not use it to decide anything.
        const nickname = readDeviceNickname();
        send({
          t: "hello",
          protocol: ROOM_PROTOCOL_VERSION,
          ...(nickname ? { nickname } : {}),
          ...(proposedSeat ? { seat: proposedSeat } : {}),
        });
        for (const message of queued.splice(0)) {
          send(message);
        }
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
      // heartbeat, or leave a write pending while the socket is gone.
      setPen({ ...pen, holder: null, deniedBy: null });
      if (pending != null) {
        pending.reject(new RequestCancelled());
        pending = null;
      }
      if (snapshot?.ok) {
        // Keep the last Game on screen, but marked stale until the server
        // resyncs. Nothing is queued; writes are refused while reconnecting.
        update(snapshot, { t: "reconnecting" });
        retry = setTimeout(connect, 1000);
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
      pending?.reject(new RequestCancelled());
      const entry = {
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
      }
      return Effect.sync(() => {
        if (pending === entry) {
          pending = null;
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

  const getGameEffect = (): Effect.Effect<
    EffectOption.Option<Game>,
    never
  > =>
    Effect.async((resume) => {
      ensureConnected();
      if (
        status.t === "not-found" ||
        status.t === "expired" ||
        status.t === "error"
      ) {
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
        } else if (
          status.t === "not-found" ||
          status.t === "expired" ||
          status.t === "error"
        ) {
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
  // synthesize, preserving penReply's observable behaviour (#39, Q18).
  const cancelledAsBlocked = (
    effect: Effect.Effect<ServerRoomMessage, RequestCancelled>,
  ) =>
    Effect.catchAll(effect, () =>
      Effect.succeed<ServerRoomMessage>({ t: "blocked", holder: null }),
    );

  const acquirePenEffect = () =>
    Effect.gen(function* () {
      releaseOnGrant = false;
      const result = penReply(
        yield* cancelledAsBlocked(
          request({ t: "acquire" }, (reply) => granted(reply)),
        ),
      );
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
      return penReply(
        yield* cancelledAsBlocked(
          request({ t: "takeover", from: pen.holder }, (reply) =>
            granted(reply),
          ),
        ),
      );
    });

  return {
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
        pending.reject(new RequestCancelled());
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
