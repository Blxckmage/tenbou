import { test, expect, type Browser, type Page } from '@playwright/test';
import { createMockServer, type MockRoomServer } from './fixtures/mock-server';

const ROOM_CODE = 'ABCDEF';
const SCORES = [21000, 22000, 23000, 24000];

type Layout = 'stacked' | 'four-way';
type Viewport = { width: number; height: number };

const VIEWPORTS: Viewport[] = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

async function openClient(
  browser: Browser,
  mockServer: MockRoomServer,
  options: {
    nickname: string;
    seat: string;
    fourWay: boolean;
    viewport: Viewport;
  },
): Promise<Page> {
  const context = await browser.newContext({ viewport: options.viewport });
  const page = await context.newPage();
  await mockServer.install(page);
  await page.addInitScript(
    ({
      nickname,
      seat,
      fourWay,
    }: {
      nickname: string;
      seat: string;
      fourWay: boolean;
    }) => {
      localStorage.setItem('nickname', nickname);
      localStorage.setItem('tenbou.seat', seat);
      if (fourWay) {
        localStorage.setItem('useFourWayCompass', 'true');
      }
    },
    {
      nickname: options.nickname,
      seat: options.seat,
      fourWay: options.fourWay,
    },
  );
  await page.goto(`/#/room/${ROOM_CODE}`);
  return page;
}

async function expectCompass(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: String(SCORES[0]), exact: true })).toBeVisible({
    timeout: 5000,
  });
}

async function openPairedRoom(
  browser: Browser,
  layout: Layout,
  viewport: Viewport,
) {
  const mockServer = createMockServer()
    .withScores(SCORES)
    .withOccupiedSeats('3', '4')
    .withCloseDelay(400);
  const holder = await openClient(browser, mockServer, {
    nickname: 'Holder',
    seat: '1',
    fourWay: layout === 'four-way',
    viewport,
  });
  const viewer = await openClient(browser, mockServer, {
    nickname: 'Viewer',
    seat: '2',
    fourWay: layout === 'four-way',
    viewport,
  });
  await expectCompass(holder);
  await expectCompass(viewer);
  return { holder, viewer };
}

async function holdPen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Other Actions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
}

async function closeDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
}

function overlapPx(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return x * y;
}

async function assertBannerClear(page: Page): Promise<void> {
  const banner = page.locator('[data-pen-banner]');
  const takeOver = page.getByRole('button', { name: 'Take over', exact: true });
  const roomCode = page.getByRole('button', { name: ROOM_CODE, exact: true });
  const back = page.getByRole('button', { name: 'Back', exact: true });
  const gear = page.getByRole('button', { name: 'Other Actions', exact: true });

  await expect(banner).toBeVisible();
  await expect(takeOver).toBeVisible();
  await expect(roomCode).toBeVisible();
  await expect(back).toBeVisible();
  await expect(gear).toBeVisible();

  const boxes = {
    banner: await banner.boundingBox(),
    takeOver: await takeOver.boundingBox(),
    roomCode: await roomCode.boundingBox(),
    back: await back.boundingBox(),
    gear: await gear.boundingBox(),
  };
  for (const [name, box] of Object.entries(boxes)) {
    expect(box, `${name} box`).not.toBeNull();
  }

  const controls = [
    ['ABCDEF', boxes.roomCode!],
    ['Back', boxes.back!],
    ['Other Actions', boxes.gear!],
  ] as const;
  for (const [name, box] of controls) {
    expect(overlapPx(boxes.banner!, box), `banner vs ${name}`).toBe(0);
    expect(overlapPx(boxes.takeOver!, box), `Take over vs ${name}`).toBe(0);
  }

  const hits = await page.evaluate(() => {
    const visible = (selector: string, text?: string) =>
      Array.from(document.querySelectorAll(selector)).find((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          return false;
        }
        return text == null || el.textContent?.trim() === text;
      }) ?? null;
    const center = (el: Element | null) => {
      if (el == null) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      const node = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return {
        tag: node?.tagName ?? null,
        text: node?.textContent?.trim() ?? null,
        inControl: node != null && (el === node || el.contains(node)),
      };
    };
    return {
      takeOver: center(visible('button', 'Take over')),
      roomCode: center(visible('button', 'ABCDEF')),
      back: center(visible('button[aria-label="Back"]')),
      gear: center(visible('button[aria-label="Other Actions"]')),
    };
  });
  expect(hits.takeOver?.inControl, 'Take over hit').toBe(true);
  expect(hits.roomCode?.inControl, 'ABCDEF hit').toBe(true);
  expect(hits.back?.inControl, 'Back hit').toBe(true);
  expect(hits.gear?.inControl, 'Other Actions hit').toBe(true);

  await roomCode.click();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(page.getByText('Share Room')).toBeVisible();
  await expect(page.locator('[data-presence-list]')).toBeVisible();
  await expect(page.locator('[data-presence-list]')).toContainText('Holder');
  await expect(page.locator('[data-presence-list]')).toContainText('Viewer');
  await expect(page.locator('[data-presence-list]')).toContainText('✎');
  await closeDialog(page);
}

test.describe('Pen banner clearance', () => {
  for (const layout of ['stacked', 'four-way'] as const) {
    for (const viewport of VIEWPORTS) {
      test(`${layout} heldBy at ${viewport.width}x${viewport.height}`, async ({
        browser,
      }) => {
        const { holder, viewer } = await openPairedRoom(browser, layout, viewport);
        await holdPen(holder);
        await expect(viewer.locator('[data-pen-banner]')).toContainText(
          'Pen held by Holder',
        );
        await assertBannerClear(viewer);
        if (layout === 'four-way' && viewport.width === 390) {
          await assertFourWaySeatClearance(viewer);
        }
        await viewer.getByRole('button', { name: 'Take over', exact: true }).click();
        await expect(viewer.locator('[data-pen-banner]')).toHaveCount(0);
        await expect(holder.locator('[data-pen-banner]')).toContainText(
          'Viewer took the Pen',
        );
      });

      test(`${layout} lostTo at ${viewport.width}x${viewport.height}`, async ({
        browser,
      }) => {
        const { holder, viewer } = await openPairedRoom(browser, layout, viewport);
        await holdPen(holder);
        await expect(viewer.locator('[data-pen-banner]')).toContainText(
          'Pen held by Holder',
        );
        await viewer.getByRole('button', { name: 'Take over', exact: true }).click();
        await expect(holder.locator('[data-pen-banner]')).toContainText(
          'Viewer took the Pen',
        );
        await closeDialog(holder);
        await expect(holder.locator('[data-pen-banner]')).toContainText(
          'Viewer took the Pen',
        );
        await assertBannerClear(holder);
        if (layout === 'four-way' && viewport.width === 390) {
          await assertFourWaySeatClearance(holder);
        }
        await holder.getByRole('button', { name: 'Take over', exact: true }).click();
        await expect(holder.locator('[data-pen-banner]')).toHaveCount(0);
      });
    }
  }

  for (const topScore of [23000, 100000, -10000] as const) {
    test(`four-way portrait Room keeps ${topScore} unclipped at 390x844`, async ({
      browser,
    }) => {
      const mockServer = createMockServer()
        .withScores([21000, 22000, topScore, 24000])
        .withOccupiedSeats('2', '3', '4');
      const page = await openClient(browser, mockServer, {
        nickname: 'Tester',
        seat: '1',
        fourWay: true,
        viewport: { width: 390, height: 844 },
      });
      await expect(
        page.getByRole('button', { name: String(topScore), exact: true }),
      ).toBeVisible({ timeout: 5000 });
      await assertTopSeatUnclipped(page, String(topScore));
    });
  }
});

async function assertTopSeatUnclipped(page: Page, score: string): Promise<void> {
  const metrics = await page.evaluate((scoreText: string) => {
    const box = (el: Element | null) => {
      if (el == null) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    const overlap = (
      a: { x: number; y: number; width: number; height: number } | null,
      b: { x: number; y: number; width: number; height: number } | null,
    ) => {
      if (a == null || b == null) {
        return 0;
      }
      const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
      const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      return x * y;
    };
    const scoreButton = Array.from(document.querySelectorAll('button')).find(
      (button) =>
        button.textContent?.trim() === scoreText &&
        button.getBoundingClientRect().top < 120,
    ) as HTMLButtonElement | undefined;
    const seat = scoreButton?.closest('.rotate-180') ?? scoreButton?.parentElement;
    const tile = seat?.querySelector('button.interactive-tile') ?? null;
    const riichi = seat?.querySelector('button[data-riichi]') ?? null;
    const dice = seat?.querySelector('span.font-mono') ?? null;
    const chip =
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'ABCDEF',
      ) ?? null;
    const scoreBox = box(scoreButton ?? null);
    return {
      scrollWidth: scoreButton?.scrollWidth ?? null,
      clientWidth: scoreButton?.clientWidth ?? null,
      score: scoreBox,
      tile: box(tile),
      riichi: box(riichi),
      dice: box(dice),
      chip: box(chip),
      overlaps: {
        scoreVsTile: overlap(scoreBox, box(tile)),
        scoreVsRiichi: overlap(scoreBox, box(riichi)),
        scoreVsDice: overlap(scoreBox, box(dice)),
        scoreVsChip: overlap(scoreBox, box(chip)),
        tileVsChip: overlap(box(tile), box(chip)),
      },
    };
  }, score);

  expect(metrics.scrollWidth, `${score} scrollWidth`).not.toBeNull();
  expect(metrics.clientWidth, `${score} clientWidth`).not.toBeNull();
  expect(metrics.scrollWidth!).toBeLessThanOrEqual(metrics.clientWidth!);
  expect(metrics.overlaps.scoreVsTile, `${score} vs wind tile`).toBe(0);
  expect(metrics.overlaps.scoreVsRiichi, `${score} vs Riichi`).toBe(0);
  expect(metrics.overlaps.scoreVsDice, `${score} vs dice`).toBe(0);
  expect(metrics.overlaps.scoreVsChip, `${score} vs ABCDEF`).toBe(0);
  expect(metrics.overlaps.tileVsChip, `wind tile vs ABCDEF`).toBe(0);
}

async function assertFourWaySeatClearance(page: Page): Promise<void> {
  const boxes = await page.evaluate(() => {
    const box = (el: Element | null) => {
      if (el == null) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    const layout = document.querySelector('[data-compass-layout="four-way"]');
    const seats = Array.from(layout?.children ?? []).filter((el) =>
      el.className.includes('absolute'),
    );
    const top = seats.find(
      (el) =>
        el.className.includes('justify-center') &&
        (el.className.includes('top-12') || el.className.includes('top-0')) &&
        !el.className.includes('z-30'),
    );
    const bottom = seats.find((el) => el.className.includes('bottom-0'));
    const right = seats.find((el) => el.className.includes('right-0') && el.className.includes('top-1/2'));
    const left = seats.find((el) => el.className.includes('left-0') && el.className.includes('top-1/2'));
    return {
      top: box(top ?? null),
      bottom: box(bottom ?? null),
      left: box(left ?? null),
      right: box(right ?? null),
      center: box(document.querySelector('[data-1c1]')),
    };
  });

  for (const [name, box] of Object.entries(boxes)) {
    expect(box, `${name} box`).not.toBeNull();
  }
  expect(overlapPx(boxes.top!, boxes.left!), 'top vs left seat').toBe(0);
  expect(overlapPx(boxes.top!, boxes.right!), 'top vs right seat').toBe(0);
  expect(overlapPx(boxes.left!, boxes.bottom!), 'left vs bottom seat').toBe(0);
  expect(overlapPx(boxes.right!, boxes.bottom!), 'right vs bottom seat').toBe(0);
  expect(overlapPx(boxes.left!, boxes.center!), 'left vs center card').toBe(0);
  expect(overlapPx(boxes.right!, boxes.center!), 'right vs center card').toBe(0);
}
