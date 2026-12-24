import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { ROOM_PROTOCOL_VERSION } from '../../shared/room';

// Live multi-client gate (manual only, see playwright.live.config.ts):
// several browser contexts act as separate phones against the deployed
// Worker. Each context has isolated storage (its own Nickname / Seat).

const BASE =
  process.env.LIVE_BASE_URL ??
  'https://tenbou-rooms.fazadoang15.workers.dev';

const EAST = '東';
const SOUTH = '南';
const WEST = '西';
const NORTH = '北';

const SYNC_TIMEOUT = 15_000;

function seatButton(page: Page, windKanji: string) {
  return page.locator(`button:has-text("${windKanji}")`).first();
}

async function newClient(
  browser: Browser,
  contexts: BrowserContext[],
  nickname: string,
): Promise<Page> {
  const context = await browser.newContext();
  contexts.push(context);
  const page = await context.newPage();
  await page.addInitScript((nick) => {
    localStorage.setItem('nickname', nick);
    // Stacked Compass layout: deterministic seat order for assertions.
    localStorage.setItem('useFourWayCompass', 'false');
  }, nickname);
  return page;
}

async function joinViaDialog(page: Page, code: string, nickname: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Join Room', exact: true }).click();
  await page.locator('input[maxlength="6"]').fill(code);
  await page.getByPlaceholder('e.g. Alice').fill(nickname);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('text=/of \\d+ players joined/')).toBeVisible({
    timeout: SYNC_TIMEOUT,
  });
}

async function claimSeat(page: Page, windKanji: string, nickname: string) {
  await seatButton(page, windKanji).click();
  await expect(seatButton(page, windKanji)).toBeDisabled({
    timeout: SYNC_TIMEOUT,
  });
  await expect(seatButton(page, windKanji)).toContainText(nickname, {
    timeout: SYNC_TIMEOUT,
  });
}

// The final claim fills the last Seat, so the Lobby unmounts straight
// into the Compass — there is no stable "button shows my nickname" state
// to assert on that Client.
async function claimFinalSeat(page: Page, windKanji: string, seatCount: number) {
  await seatButton(page, windKanji).click();
  await expectCompass(page, seatCount);
}

async function expectCompass(page: Page, seatCount: number) {
  // Lobby gone, one Riichi button per Seat in the Compass.
  await expect(page.locator('button:has-text("Riichi")')).toHaveCount(seatCount, {
    timeout: SYNC_TIMEOUT,
  });
}

async function riichiMutationSyncs(
  pages: Page[],
  expectedScoreAfter: string,
) {
  const [holder, ...viewers] = pages;
  // The room creator's Compass auto-opens the Share dialog; dismiss any
  // dialog so it cannot intercept the Riichi click.
  await holder.keyboard.press('Escape');
  await expect(holder.locator('text=Share Room')).toBeHidden();
  await holder.locator('button:has-text("Riichi")').first().click();
  await expect(holder.locator('button[aria-pressed="true"][data-riichi="true"]')).toHaveCount(1, {
    timeout: SYNC_TIMEOUT,
  });
  for (const viewer of viewers) {
    await expect(viewer.locator('button[aria-pressed="true"][data-riichi="true"]')).toHaveCount(1, {
      timeout: SYNC_TIMEOUT,
    });
    await expect(viewer.locator(`text=${expectedScoreAfter}`).first()).toBeVisible({
      timeout: SYNC_TIMEOUT,
    });
  }
}

const SETTINGS = {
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
  northYakuhai: false,
  akadora: true,
  usePao: false,
  otherScoring: false,
  disabledYaku: [],
  enabledLocalYaku: [],
};

async function createRoomViaApi(sanma: boolean): Promise<string> {
  const game = sanma
    ? {
        bottomWind: '2',
        round: 2,
        roundWind: '1',
        repeats: 0,
        scores: [35000, 35000, 35000],
        riichiSticks: 0,
        riichi: [false, false, false],
        settings: { ...SETTINGS, sanma: 'loss' },
      }
    : {
        bottomWind: '2',
        round: 2,
        roundWind: '1',
        repeats: 0,
        scores: [25000, 25000, 25000, 25000],
        riichiSticks: 0,
        riichi: [false, false, false, false],
        settings: { ...SETTINGS, sanma: null },
      };
  const response = await fetch(`${BASE}/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(game),
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { code: string };
  expect(body.code).toMatch(/^[A-Z0-9]{6}$/);
  return body.code;
}

test.describe('Live multi-client gate', () => {
  test.setTimeout(180_000);

  test('yonma: UI-created room fills, starts, and a Riichi write syncs to all', async ({
    browser,
  }) => {
    const contexts: BrowserContext[] = [];
    try {
      const host = await newClient(browser, contexts, 'HostLive');
      await host.goto('/');
      await host.getByRole('button', { name: 'New Room', exact: true }).click();
      await host.getByPlaceholder('e.g. Alice').fill('HostLive');
      await host.getByRole('button', { name: 'Start', exact: true }).click();

      let code = '';
      await expect
        .poll(() => {
          code = host.url().match(/room\/([A-Z0-9]{6})/)?.[1] ?? '';
          return code;
        })
        .not.toBe('');
      await expect(host.locator('text=0 of 4 players joined')).toBeVisible({
        timeout: SYNC_TIMEOUT,
      });
      await claimSeat(host, EAST, 'HostLive');
      await expect(host.locator('text=1 of 4 players joined')).toBeVisible({
        timeout: SYNC_TIMEOUT,
      });

      const joiners: Array<[string, string]> = [
        [SOUTH, 'SouthLive'],
        [WEST, 'WestLive'],
        [NORTH, 'NorthLive'],
      ];
      const pages = [host];
      for (const [index, [kanji, nickname]] of joiners.entries()) {
        const page = await newClient(browser, contexts, nickname);
        await joinViaDialog(page, code, nickname);
        if (index === joiners.length - 1) {
          await claimFinalSeat(page, kanji, 4);
        } else {
          await claimSeat(page, kanji, nickname);
        }
        pages.push(page);
      }

      // Every Seat taken: all contexts leave the Lobby for the Compass.
      for (const page of pages) {
        await expectCompass(page, 4);
      }

      // The first claimer holds the Pen; its Riichi write lands everywhere.
      await riichiMutationSyncs(pages, '24000');
    } finally {
      await Promise.all(
        contexts.map((c) => c.close().catch(() => undefined)),
      );
    }
  });

  test('sanma: API-seeded 3-seat room fills, starts, and syncs', async ({ browser }) => {
    const contexts: BrowserContext[] = [];
    try {
      const code = await createRoomViaApi(true);
      const names = ['Sanma1', 'Sanma2', 'Sanma3'];
      const winds = [EAST, SOUTH, WEST];
      const pages: Page[] = [];
      for (const [i, nickname] of names.entries()) {
        const page = await newClient(browser, contexts, nickname);
        await joinViaDialog(page, code, nickname);
        pages.push(page);
        if (i === 0) {
          // A sanma Lobby has exactly three Seat buttons — no North.
          await expect(page.locator(`button:has-text("${NORTH}")`)).toHaveCount(0);
          await expect(page.locator('text=0 of 3 players joined')).toBeVisible({
            timeout: SYNC_TIMEOUT,
          });
        }
        if (i === names.length - 1) {
          await claimFinalSeat(page, winds[i], 3);
        } else {
          await claimSeat(page, winds[i], nickname);
        }
      }
      for (const page of pages) {
        await expectCompass(page, 3);
      }
      await riichiMutationSyncs(pages, '34000');
    } finally {
      await Promise.all(
        contexts.map((c) => c.close().catch(() => undefined)),
      );
    }
  });

  test('protocol refusals live: sanma seat 4 and wrong protocol', async () => {
    const code = await createRoomViaApi(true);
    const url = `${BASE.replace('https', 'wss')}/rooms/${code}/ws`;

    const exchange = async (hello: object) => {
      const ws = new WebSocket(url);
      const messages: Array<Record<string, unknown>> = [];
      const closed = new Promise<void>((resolve) => {
        ws.onclose = () => resolve();
      });
      const done = new Promise<void>((resolve) => {
        ws.onmessage = (event) => {
          messages.push(JSON.parse(event.data as string) as Record<string, unknown>);
          if (messages.some((m) => m.t === 'error')) resolve();
        };
        ws.onopen = () => ws.send(JSON.stringify(hello));
        setTimeout(resolve, 10_000);
      });
      await done;
      ws.close();
      // Let the close settle before the next exchange opens its socket:
      // the server broadcasts presence/seats on disconnect to every live
      // socket, so a still-closing prior socket can otherwise land those
      // broadcasts on the next socket ahead of its welcome (#64).
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        closed,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 5_000);
        }),
      ]);
      if (timer != null) {
        clearTimeout(timer);
      }
      return messages;
    };

    // welcome rides hello (see RoomServer.receive): it must precede this
    // hello's own deliveries. The only messages that may land before it
    // are a prior socket's disconnect broadcasts (presence/seats, plus
    // pen if it held the Pen), which the server delivers to every live
    // socket including this pre-hello one (#64).
    const expectWelcomeBeforeError = (
      messages: Array<Record<string, unknown>>,
      code: string,
    ) => {
      const welcome = messages.findIndex((m) => m.t === 'welcome');
      const error = messages.findIndex(
        (m) => m.t === 'error' && m.code === code,
      );
      expect(welcome).toBeGreaterThanOrEqual(0);
      expect(
        messages
          .slice(0, welcome)
          .every((m) => m.t === 'presence' || m.t === 'seats' || m.t === 'pen'),
      ).toBe(true);
      expect(error).toBeGreaterThan(welcome);
      expect(messages).toContainEqual({ t: 'error', code });
    };

    const seatFour = await exchange({
      t: 'hello',
      protocol: ROOM_PROTOCOL_VERSION,
      nickname: 'FourthSeat',
      seat: '4',
    });
    // Regression: welcome must arrive on hello — an open-time welcome
    // never reaches a real Client (live-only loss fake transports miss).
    // First socket on a fresh Room: no prior disconnect can race it.
    expect(seatFour[0]).toMatchObject({ t: 'welcome' });
    expectWelcomeBeforeError(seatFour, 'seat-taken');

    const wrongProtocol = await exchange({
      t: 'hello',
      protocol: 999,
      nickname: 'WrongProtocol',
    });
    expectWelcomeBeforeError(wrongProtocol, 'protocol-mismatch');
  });
});
