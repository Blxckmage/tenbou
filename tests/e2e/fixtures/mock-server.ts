import type { Page, WebSocketRoute } from '@playwright/test';

// A fake Room server speaking the real room protocol (shared/room.ts),
// intercepted with page.routeWebSocket so the app under test runs its
// real remoteRepository against it. Configure the fake Room (occupied
// Seats, a seat-taken race, delayed close) from the test, in Node,
// before navigating.

interface OtherClient {
  clientId: string;
  nickname: string;
  seat: string;
}

interface LiveSocket {
  ws: WebSocketRoute;
  clientId: string | null;
  nickname: string;
}

interface HelloMessage {
  t: string;
  seat?: string;
  nickname?: string;
  clientId?: string;
  token?: string;
}

interface GameState {
  bottomWind: string;
  round: number;
  roundWind: string;
  repeats: number;
  scores: number[];
  riichiSticks: number;
  riichi: boolean[];
  settings: Record<string, unknown>;
}

const GAME: GameState = {
  bottomWind: '1',
  round: 1,
  roundWind: '1',
  repeats: 0,
  scores: [25000, 25000, 25000, 25000],
  riichiSticks: 0,
  riichi: [false, false, false, false],
  settings: {
    noYakuFu: false,
    noYakuDora: false,
    openTanyao: true,
    ryuuiisouHatsu: false,
    multiYakuman: true,
    doubleYakuman: true,
    kiriageMangan: false,
    kazoeYakuman: true,
    doubleWindFu: true,
    rinshanFu: true,
    sanma: null,
    northYakuhai: false,
    akadora: true,
    usePao: false,
    otherScoring: false,
    disabledYaku: [],
    enabledLocalYaku: [],
  },
};

export class MockRoomServer {
  private others: OtherClient[] = [];
  private game: GameState = cloneGame(GAME);
  private penHolder: string | null = null;
  private version = 0;
  private nextClient = 1;
  private readonly tokens = new Map<string, string>();
  private readonly seats = new Map<string, string>();
  private readonly nicknames = new Map<string, string>();
  private sockets: LiveSocket[] = [];

  // When true, the next seat proposal is refused as seat-taken, as if
  // another Client claimed the Seat in the gap between render and hello.
  rejectNextSeatClaim = false;

  // Browser WebSocket.close() is asynchronous. A positive delay keeps the
  // closing ClientId live so a racing hello is refused rebind (#74).
  closeDelayMs = 0;

  // Distinct per-Seat scores so a test can tell Seats apart on the Compass.
  withScores(scores: number[]): MockRoomServer {
    this.game = { ...this.game, scores: [...scores] };
    return this;
  }

  withSanma(mode: 'loss' | 'bisection'): MockRoomServer {
    this.game = {
      ...this.game,
      scores: this.game.scores.slice(0, 3),
      riichi: this.game.riichi.slice(0, 3),
      settings: { ...this.game.settings, sanma: mode },
    };
    return this;
  }

  withCloseDelay(ms: number): MockRoomServer {
    this.closeDelayMs = ms;
    return this;
  }

  withRound(roundWind: string, round: number, repeats = 0): MockRoomServer {
    this.game = { ...this.game, roundWind, round, repeats };
    return this;
  }

  withOccupiedSeats(...seats: string[]): MockRoomServer {
    this.others = seats.map((seat, i) => ({
      clientId: `phone-${i + 2}`,
      nickname: `Player${seat}`,
      seat,
    }));
    for (const other of this.others) {
      this.seats.set(other.clientId, other.seat);
      this.nicknames.set(other.clientId, other.nickname);
    }
    return this;
  }

  async install(page: Page): Promise<void> {
    await page.routeWebSocket(/\/rooms\/[^/]+\/ws$/, (ws) => this.handle(ws));
  }

  private handle(ws: WebSocketRoute): void {
    const live: LiveSocket = { ws, clientId: null, nickname: 'Tester' };
    this.sockets.push(live);
    ws.onClose(() => this.drop(live));
    ws.onMessage((raw) => {
      const message = JSON.parse(raw.toString()) as HelloMessage & {
        game?: GameState;
      };
      if (message.t === 'hello') {
        this.onHello(live, message);
      } else if (message.t === 'acquire' || message.t === 'takeover') {
        const previous = this.penHolder;
        this.penHolder = live.clientId;
        if (
          message.t === 'takeover' &&
          previous != null &&
          previous !== live.clientId
        ) {
          for (const socket of this.sockets) {
            if (socket.clientId === previous) {
              this.send(socket.ws, { t: 'pen-lost', winner: live.clientId });
            }
          }
        }
        this.broadcast({ t: 'pen', holder: this.penHolder });
        this.broadcastState();
      } else if (message.t === 'release') {
        this.penHolder = null;
        this.broadcast({ t: 'pen', holder: null });
      } else if (message.t === 'mutate' || message.t === 'one-tap') {
        if (message.game) {
          this.game = cloneGame(message.game);
        }
        this.version += 1;
        this.broadcastState();
      }
      // heartbeat and anything else: no reply, like the real server.
    });
  }

  private drop(live: LiveSocket): void {
    const finish = () => {
      this.sockets = this.sockets.filter((socket) => socket !== live);
      if (live.clientId == null) {
        return;
      }
      this.seats.delete(live.clientId);
      if (this.penHolder === live.clientId) {
        this.penHolder = null;
      }
      this.broadcastPresence();
      this.broadcastSeats();
    };
    if (this.closeDelayMs > 0) {
      setTimeout(finish, this.closeDelayMs);
      return;
    }
    finish();
  }

  private onHello(live: LiveSocket, message: HelloMessage): void {
    const rebound = this.rebind(live, message);
    live.clientId = rebound;
    if (message.nickname) {
      live.nickname = message.nickname;
      this.nicknames.set(rebound, message.nickname);
    }
    const token = this.tokenFor(rebound);
    // Mirror the real server: welcome rides the first hello, not socket
    // open (an open-time welcome never reaches a real Client).
    this.send(live.ws, { t: 'welcome', clientId: rebound, token });
    if (message.seat) {
      const taken =
        this.rejectNextSeatClaim ||
        [...this.seats.entries()].some(
          ([owner, seat]) => owner !== rebound && seat === message.seat,
        );
      this.rejectNextSeatClaim = false;
      if (taken) {
        // Mirror the real server (#47): seats, then state+version, then the
        // error — a refused Client still resyncs its Game.
        this.sendSeats(live.ws);
        this.sendState(live.ws);
        this.send(live.ws, { t: 'error', code: 'seat-taken' });
        return;
      }
      this.seats.set(rebound, message.seat);
    }
    this.broadcastPresence();
    this.broadcastSeats();
    this.sendState(live.ws);
  }

  // The rebind is honoured only when the presented pair matches and no
  // other live socket still holds that ClientId — the #74 race window.
  private rebind(live: LiveSocket, message: HelloMessage): string {
    const presented = message.clientId;
    if (
      presented &&
      message.token &&
      this.tokens.get(presented) === message.token &&
      !this.sockets.some(
        (socket) =>
          socket !== live && socket.clientId === presented,
      )
    ) {
      return presented;
    }
    return this.mintClientId();
  }

  private mintClientId(): string {
    let id = `phone-${this.nextClient}`;
    while (
      this.tokens.has(id) ||
      this.seats.has(id) ||
      this.others.some((other) => other.clientId === id)
    ) {
      this.nextClient += 1;
      id = `phone-${this.nextClient}`;
    }
    this.nextClient += 1;
    return id;
  }

  private tokenFor(clientId: string): string {
    const existing = this.tokens.get(clientId);
    if (existing) {
      return existing;
    }
    // Protocol 5 welcome carries a rebind token; the mock mints a stable
    // one per ClientId so the real Client can store the pair.
    const token = clientId.replace(/\D/g, '').padStart(32, '0');
    this.tokens.set(clientId, token);
    return token;
  }

  private connectedClients(): { clientId: string; nickname: string }[] {
    const live = this.sockets
      .filter((socket) => socket.clientId != null)
      .map((socket) => ({
        clientId: socket.clientId!,
        nickname: this.nicknames.get(socket.clientId!) ?? socket.nickname,
      }));
    return [
      ...this.others.map((other) => ({
        clientId: other.clientId,
        nickname: other.nickname,
      })),
      ...live,
    ];
  }

  private broadcastPresence(): void {
    this.broadcast({ t: 'presence', clients: this.connectedClients() });
  }

  private broadcastSeats(): void {
    this.broadcast({
      t: 'seats',
      seats: [...this.seats.entries()].map(([clientId, seat]) => ({
        clientId,
        seat,
      })),
    });
  }

  private broadcastState(): void {
    for (const socket of this.sockets) {
      if (socket.clientId != null) {
        this.sendState(socket.ws);
      }
    }
  }

  private sendSeats(ws: WebSocketRoute): void {
    this.send(ws, {
      t: 'seats',
      seats: [...this.seats.entries()].map(([clientId, seat]) => ({
        clientId,
        seat,
      })),
    });
  }

  private sendState(ws: WebSocketRoute): void {
    this.send(ws, { t: 'version', version: this.version });
    this.send(ws, {
      t: 'state',
      game: cloneGame(this.game),
      pen: this.penHolder,
    });
  }

  private broadcast(message: unknown): void {
    for (const socket of this.sockets) {
      if (socket.clientId != null) {
        this.send(socket.ws, message);
      }
    }
  }

  private send(ws: WebSocketRoute, message: unknown): void {
    ws.send(JSON.stringify(message));
  }
}

function cloneGame(game: GameState): GameState {
  return {
    ...game,
    scores: [...game.scores],
    riichi: [...game.riichi],
    settings: { ...game.settings },
  };
}

export function createMockServer(): MockRoomServer {
  return new MockRoomServer();
}
