import type { Page, WebSocketRoute } from '@playwright/test';

// A fake Room server speaking the real room protocol (shared/room.ts),
// intercepted with page.routeWebSocket so the app under test runs its
// real remoteRepository against it. Configure the fake Room (occupied
// Seats, a seat-taken race) from the test, in Node, before navigating.

interface OtherClient {
  clientId: string;
  nickname: string;
  seat: string;
}

const GAME = {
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
  private mySeat: string | null = null;
  private myNickname = 'Tester';
  private penHolder: string | null = null;
  private scores: number[] = [...GAME.scores];
  private readonly clientId = 'phone-1';
  // Protocol 5 welcome carries a rebind token; the mock mints a stable
  // one so the real Client can store the pair.
  private readonly token = '00'.repeat(16);

  // When true, the next seat proposal is refused as seat-taken, as if
  // another Client claimed the Seat in the gap between render and hello.
  rejectNextSeatClaim = false;

  // Distinct per-Seat scores so a test can tell Seats apart on the Compass.
  withScores(scores: number[]): MockRoomServer {
    this.scores = [...scores];
    return this;
  }

  withOccupiedSeats(...seats: string[]): MockRoomServer {
    this.others = seats.map((seat, i) => ({
      clientId: `phone-${i + 2}`,
      nickname: `Player${seat}`,
      seat,
    }));
    return this;
  }

  async install(page: Page): Promise<void> {
    await page.routeWebSocket(/\/rooms\/[^/]+\/ws$/, (ws) => this.handle(ws));
  }

  private handle(ws: WebSocketRoute): void {
    ws.onMessage((raw) => {
      const message = JSON.parse(raw.toString()) as { t: string; seat?: string; nickname?: string };
      if (message.t === 'hello') {
        this.onHello(ws, message);
      } else if (message.t === 'acquire' || message.t === 'takeover') {
        this.penHolder = this.clientId;
        this.sendState(ws);
      } else if (message.t === 'release') {
        this.penHolder = null;
        this.send(ws, { t: 'pen', holder: null });
      } else if (message.t === 'mutate' || message.t === 'one-tap') {
        this.sendState(ws);
      }
      // heartbeat and anything else: no reply, like the real server.
    });
  }

  private onHello(ws: WebSocketRoute, message: { seat?: string; nickname?: string }): void {
    // Mirror the real server: welcome rides the first hello, not socket
    // open (an open-time welcome never reaches a real Client).
    this.send(ws, { t: 'welcome', clientId: this.clientId, token: this.token });
    if (message.nickname) {
      this.myNickname = message.nickname;
    }
    if (message.seat) {
      const taken =
        this.rejectNextSeatClaim || this.others.some((o) => o.seat === message.seat);
      this.rejectNextSeatClaim = false;
      if (taken) {
        // Mirror the real server (#47): seats, then state+version, then the
        // error — a refused Client still resyncs its Game.
        this.sendSeats(ws);
        this.sendState(ws);
        this.send(ws, { t: 'error', code: 'seat-taken' });
        return;
      }
      this.mySeat = message.seat;
    }
    this.send(ws, {
      t: 'presence',
      clients: [
        ...this.others.map((o) => ({ clientId: o.clientId, nickname: o.nickname })),
        { clientId: this.clientId, nickname: this.myNickname },
      ],
    });
    this.sendSeats(ws);
    this.sendState(ws);
  }

  private sendSeats(ws: WebSocketRoute): void {
    this.send(ws, {
      t: 'seats',
      seats: [
        ...this.others.map((o) => ({ clientId: o.clientId, seat: o.seat })),
        ...(this.mySeat ? [{ clientId: this.clientId, seat: this.mySeat }] : []),
      ],
    });
  }

  private sendState(ws: WebSocketRoute): void {
    this.send(ws, { t: 'version', version: 0 });
    this.send(ws, { t: 'state', game: { ...GAME, scores: this.scores }, pen: this.penHolder });
  }

  private send(ws: WebSocketRoute, message: unknown): void {
    ws.send(JSON.stringify(message));
  }
}

export function createMockServer(): MockRoomServer {
  return new MockRoomServer();
}
