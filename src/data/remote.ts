import { useSyncExternalStore } from "react";
import { Effect, Option as EffectOption } from "effect";

import { type Game, type ScoreSettings } from "../../shared/game";
import {
  type ClientRoomMessage,
  isRoomCode,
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
import {
  StorageError,
  type IRepository,
  type SeatAssignment,
} from "./interfaces";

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

export async function createRoom(game: Game): Promise<string> {
  const response = await fetch(`${serverUrl()}/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(game),
  });
  if (!response.ok) {
    throw new Error(`Room creation failed (${response.status})`);
  }
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("code" in body) ||
    typeof body.code !== "string" ||
    !isRoomCode(body.code)
  ) {
    throw new Error("Room creation returned an invalid code");
  }
  return body.code;
}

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
    if (message.t === "welcome") {
      setPen({ ...pen, clientId: message.clientId });
      return;
    }
    if (message.t === "presence") {
      presence = message.clients;
      notify();
      return;
    }
    if (message.t === "version") {
      version = message.version;
      return;
    }
    if (message.t === "state") {
      // A refusal is delivered as state too: replacing the view is the only
      // response to a stale write, so no retry is ever attempted here.
      update(some(message.game), { t: "connected" });
      setPen({ ...pen, ...penFromHolder(message.pen) });
      return;
    }
    if (message.t === "pen") {
      setPen({ ...pen, ...penFromHolder(message.holder) });
      return;
    }
    if (message.t === "blocked") {
      setPen({ ...pen, deniedBy: message.holder });
      return;
    }
    if (message.t === "pen-lost") {
      setPen({ ...pen, holder: message.winner, deniedBy: message.winner });
      return;
    }
    // A Seat snapshot replaces the previous list, so a Client that left frees
    // its Seat everywhere.
    if (message.t === "seats") {
      seatAssignments = message.seats;
      notify();
      return;
    }
    if (message.code === "room-not-found") {
      failed = true;
      update(none(), { t: "not-found" });
      socket?.close();
    } else if (message.code === "room-expired") {
      failed = true;
      update(none(), { t: "expired" });
      socket?.close();
    } else if (message.code === "seat-taken") {
      // Keep the repository alive and let the Lobby ask for another Seat; the
      // next proposal creates a fresh repository anyway.
      update(snapshot ?? none(), { t: "seat-taken" });
    } else {
      update(snapshot ?? none(), { t: "error" });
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
      let message: ServerRoomMessage;
      try {
        message = JSON.parse(event.data as string) as ServerRoomMessage;
      } catch {
        return;
      }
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
        pending.resolve({ t: "blocked", holder: null });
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
  ): Promise<ServerRoomMessage> => {
    ensureConnected();
    // Mutations are never queued while disconnected: #1 forbids replayed writes.
    if (!allowQueue && socket?.readyState !== WebSocket.OPEN) {
      return Promise.resolve<ServerRoomMessage>({ t: "blocked", holder: null });
    }
    return new Promise((resolve) => {
      pending?.resolve({ t: "blocked", holder: null });
      pending = { accept, resolve };
      if (socket?.readyState === WebSocket.OPEN) {
        send(message);
      } else {
        queued.push(message);
      }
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

  const sendRelease = async () => {
    await request({ t: "release" }, (reply) => reply.t === "pen");
  };

  const getGame = async (): Promise<Option<Game>> => {
    ensureConnected();
    if (
      status.t === "not-found" ||
      status.t === "expired" ||
      status.t === "error"
    ) {
      return snapshot ?? none();
    }
    if (snapshot != null) {
      return snapshot;
    }
    return new Promise((resolve) => {
      const unsubscribe = subscribe(() => {
        if (snapshot != null) {
          unsubscribe();
          resolve(snapshot);
        } else if (
          status.t === "not-found" ||
          status.t === "expired" ||
          status.t === "error"
        ) {
          unsubscribe();
          resolve(none());
        }
      });
    });
  };

  const setGame = async (_id: string, game: Game): Promise<void> => {
    // Every write names the Version this Client's Game was based on. The
    // server refuses it if another write has landed in the meantime.
    await request(
      holdsPen()
        ? { t: "mutate", game, version }
        : { t: "one-tap", game, version },
      (reply) => reply.t === "state" || reply.t === "blocked",
      false,
    );
  };

  const getSettingsAsync = async (): Promise<Option<ScoreSettings>> => {
    const game = await getGame();
    return game.ok ? some(game.value.settings) : none();
  };
  const setSettingsAsync = async (
    id: string,
    settings: ScoreSettings,
  ): Promise<void> => {
    const game = await getGame();
    if (game.ok) {
      await setGame(id, { ...game.value, settings });
    }
  };
  const acquirePenAsync = async (): Promise<PenResult> => {
    releaseOnGrant = false;
    const result = penReply(
      await request({ t: "acquire" }, (reply) => granted(reply)),
    );
    if (result.ok && releaseOnGrant) {
      setPen({ ...pen, holder: null, deniedBy: null });
      await sendRelease();
    }
    return result;
  };
  const releasePenAsync = async (): Promise<void> => {
    if (!holdsPen()) {
      // Keep the observed holder visible: a Viewer cancelling an action was
      // never granted the Pen, and the holder may still be using it.
      releaseOnGrant = true;
      return;
    }
    setPen({ ...pen, holder: null, deniedBy: null });
    await sendRelease();
  };
  const takeOverPenAsync = async (): Promise<PenResult> => {
    return penReply(
      await request({ t: "takeover", from: pen.holder }, (reply) =>
        granted(reply),
      ),
    );
  };

  // Signature shim for the Effect interface (#39 dexie step): the promise
  // helpers above never reject, so StorageError is unreachable here; the
  // remote step replaces these bodies with Effect flows directly.
  const asEffect = <A>(promise: Promise<A>) =>
    Effect.tryPromise({
      try: () => promise,
      catch: (cause) => new StorageError({ cause }),
    });
  const toEffectOption = <A>(option: Option<A>) =>
    option.ok ? EffectOption.some(option.value) : EffectOption.none();

  return {
    getGame: (_id: string) =>
      Effect.map(asEffect(getGame()), toEffectOption),
    setGame: (id: string, game: Game) => asEffect(setGame(id, game)),
    useGame: () => useSyncExternalStore(subscribe, () => snapshot),
    getSettings: () =>
      Effect.map(asEffect(getSettingsAsync()), toEffectOption),
    setSettings: (id: string, settings: ScoreSettings) =>
      asEffect(setSettingsAsync(id, settings)),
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
    acquirePen: () => asEffect(acquirePenAsync()),
    releasePen: () => asEffect(releasePenAsync()),
    takeOverPen: () => asEffect(takeOverPenAsync()),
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
        pending.resolve({ t: "blocked", holder: null });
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
