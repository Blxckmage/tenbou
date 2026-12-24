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
  await assertDialogAbovePenStrip(page);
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
        if (layout === 'four-way') {
          await assertFourWayStripFit(viewer);
          if (viewport.width === 390) {
            await assertFourWaySeatClearance(viewer);
          }
          if (viewport.width === 1440) {
            await assertSideSeatDiceGap(viewer);
          }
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
        if (layout === 'four-way') {
          await assertFourWayStripFit(holder);
          if (viewport.width === 390) {
            await assertFourWaySeatClearance(holder);
          }
          if (viewport.width === 1440) {
            await assertSideSeatDiceGap(holder);
          }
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

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ] as const) {
    test(`four-way right seat tile stays hittable at ${viewport.width}x${viewport.height} without Pen banner`, async ({
      browser,
    }) => {
      const mockServer = createMockServer()
        .withScores(SCORES)
        .withOccupiedSeats('2', '3', '4');
      const page = await openClient(browser, mockServer, {
        nickname: 'Tester',
        seat: '1',
        fourWay: true,
        viewport,
      });
      await expectCompass(page);
      await assertRightSeatTileHits(page);
      if (viewport.width === 1440 || viewport.width === 844) {
        await assertSideSeatDiceGap(page);
      }
    });

    for (const state of ['heldBy', 'lostTo'] as const) {
      test(`four-way ${state} keeps right seat tile hittable at ${viewport.width}x${viewport.height}`, async ({
        browser,
      }) => {
        const { holder, viewer } = await openPairedRoom(browser, 'four-way', viewport);
        await holdPen(holder);
        await expect(viewer.locator('[data-pen-banner]')).toContainText(
          'Pen held by Holder',
        );
        let page = viewer;
        if (state === 'lostTo') {
          await viewer.getByRole('button', { name: 'Take over', exact: true }).click();
          await expect(holder.locator('[data-pen-banner]')).toContainText(
            'Viewer took the Pen',
          );
          await closeDialog(holder);
          page = holder;
        }
        await assertFourWayStripFit(page);
        await assertDialogAbovePenStripAfterOpen(page);
        await assertRightSeatTileHits(page);
        if (viewport.width === 1440 || viewport.width === 844) {
          await assertSideSeatDiceGap(page);
        }
      });
    }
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
        !el.className.includes('z-10'),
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

async function assertDialogAbovePenStrip(page: Page): Promise<void> {
  const hits = await page.evaluate(() => {
    const visibleButton = (label: string) =>
      Array.from(document.querySelectorAll('button')).find((button) => {
        const rect = button.getBoundingClientRect();
        return (
          button.getAttribute('aria-label') === label &&
          rect.width > 0 &&
          rect.height > 0
        );
      }) ?? null;
    const close = visibleButton('Close');
    const title = Array.from(document.querySelectorAll('div')).find((el) => {
      const rect = el.getBoundingClientRect();
      return el.textContent?.trim() === 'Share Room' && rect.width > 0 && rect.height > 0;
    }) ?? null;
    const hit = (el: Element | null) => {
      if (el == null) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      const node = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return {
        inControl: node != null && (el === node || el.contains(node)),
        inStrip: node?.closest('[data-pen-banner], .z-10') != null,
      };
    };
    return { close: hit(close), title: hit(title) };
  });
  expect(hits.close?.inControl, 'Close hit').toBe(true);
  expect(hits.close?.inStrip, 'Close not on Pen strip').toBe(false);
  expect(hits.title?.inControl, 'Share Room title hit').toBe(true);
  expect(hits.title?.inStrip, 'Share Room title not on Pen strip').toBe(false);
}

async function assertDialogAbovePenStripAfterOpen(page: Page): Promise<void> {
  await page.getByRole('button', { name: ROOM_CODE, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(page.getByText('Share Room')).toBeVisible();
  await assertDialogAbovePenStrip(page);
  await closeDialog(page);
}

async function assertFourWayStripFit(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const box = (el: Element | null) => {
      if (el == null) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      return {
        y: rect.y,
        bottom: rect.bottom,
        height: rect.height,
      };
    };
    const banner = document.querySelector('[data-pen-banner]');
    const strip = banner?.parentElement?.parentElement ?? null;
    const takeOver =
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Take over',
      ) ?? null;
    const chip =
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'ABCDEF',
      ) ?? null;
    return {
      banner: box(banner),
      strip: box(strip),
      takeOver: box(takeOver),
      chip: box(chip),
      stripBorderBottom: strip ? getComputedStyle(strip).borderBottomWidth : null,
      takeOverHeight: takeOver?.getBoundingClientRect().height ?? null,
    };
  });
  expect(metrics.banner, 'banner box').not.toBeNull();
  expect(metrics.strip, 'strip box').not.toBeNull();
  expect(metrics.takeOver, 'Take over box').not.toBeNull();
  expect(metrics.chip, 'chip box').not.toBeNull();
  expect(metrics.banner!.y, 'banner.y').toBeGreaterThanOrEqual(0);
  expect(metrics.takeOver!.y, 'takeOver.y').toBeGreaterThanOrEqual(0);
  expect(metrics.chip!.y, 'chip.y').toBeGreaterThanOrEqual(0);
  expect(metrics.banner!.bottom, 'banner bottom').toBeLessThanOrEqual(metrics.strip!.bottom);
  expect(metrics.takeOver!.bottom, 'Take over bottom').toBeLessThanOrEqual(
    metrics.strip!.bottom,
  );
  expect(metrics.stripBorderBottom, 'strip bottom border').toBe('1px');
  expect(metrics.takeOverHeight!, 'Take over hit target').toBeGreaterThanOrEqual(44);
}

async function rightSeatTile(page: Page) {
  return page.evaluate(() => {
    const layout = document.querySelector('[data-compass-layout="four-way"]');
    const seats = Array.from(layout?.children ?? []).filter((el) =>
      el.className.includes('absolute'),
    );
    const right = seats.find(
      (el) => el.className.includes('right-0') && el.className.includes('top-1/2'),
    );
    const tile = right?.querySelector('button.interactive-tile') ?? null;
    if (tile == null) {
      return null;
    }
    const rect = tile.getBoundingClientRect();
    const points = [
      { name: 'top', x: rect.left + rect.width / 2, y: rect.top + 2 },
      { name: 'center', x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    ];
    return {
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      hits: points.map((point) => {
        const node = document.elementFromPoint(point.x, point.y);
        return {
          ...point,
          inTile: node != null && (tile === node || tile.contains(node)),
          tag: node?.tagName ?? null,
        };
      }),
    };
  });
}

async function assertRightSeatTileHits(page: Page): Promise<void> {
  const tile = await rightSeatTile(page);
  expect(tile, 'right seat wind tile').not.toBeNull();
  for (const hit of tile!.hits) {
    expect(hit.inTile, `right seat tile ${hit.name} hit`).toBe(true);
  }
  const top = tile!.hits.find((hit) => hit.name === 'top')!;
  await page.mouse.click(top.x, top.y);
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(page.getByText('Transfer Points')).toBeVisible();
  await closeDialog(page);
}

async function assertSideSeatDiceGap(page: Page): Promise<void> {
  const gaps = await page.evaluate(() => {
    const layout = document.querySelector('[data-compass-layout="four-way"]');
    const seats = Array.from(layout?.children ?? []).filter((el) =>
      el.className.includes('absolute'),
    );
    const sideSeats = seats.filter(
      (el) =>
        el.className.includes('top-1/2') &&
        (el.className.includes('left-0') || el.className.includes('right-0')),
    );
    return sideSeats.map((seat) => {
      const dice = seat.querySelector('span.font-mono');
      const label = Array.from(seat.querySelectorAll('span')).find(
        (span) =>
          span.className.includes('text-muted') &&
          span.className.includes('[writing-mode:vertical-rl]'),
      );
      if (dice == null || label == null) {
        return null;
      }
      const diceRect = dice.getBoundingClientRect();
      const labelRect = label.getBoundingClientRect();
      const horizontal = Math.max(
        0,
        Math.max(diceRect.left, labelRect.left) -
          Math.min(diceRect.right, labelRect.right),
      );
      const vertical = Math.max(
        0,
        Math.max(diceRect.top, labelRect.top) -
          Math.min(diceRect.bottom, labelRect.bottom),
      );
      const separated =
        diceRect.right <= labelRect.left ||
        labelRect.right <= diceRect.left ||
        diceRect.bottom <= labelRect.top ||
        labelRect.bottom <= diceRect.top;
      return {
        gap: separated ? Math.max(horizontal, vertical) : 0,
        dice: {
          x: diceRect.x,
          y: diceRect.y,
          width: diceRect.width,
          height: diceRect.height,
        },
        label: label.textContent?.trim() ?? null,
      };
    });
  });
  expect(gaps.length, 'side seats').toBe(2);
  for (const gap of gaps) {
    expect(gap, 'dice and nickname').not.toBeNull();
    expect(gap!.gap, `${gap!.label} dice gap`).toBeGreaterThanOrEqual(8);
  }
  const viewport = page.viewportSize();
  if (viewport?.width === 844 && viewport.height === 390) {
    const digitBottoms = await page.evaluate(() => {
      const layout = document.querySelector('[data-compass-layout="four-way"]');
      const seats = Array.from(layout?.children ?? []).filter(
        (el) =>
          el.className.includes('top-1/2') &&
          (el.className.includes('left-0') || el.className.includes('right-0')),
      );
      return seats.flatMap((seat) =>
        Array.from(seat.querySelectorAll('span.font-mono span')).map(
          (digit) => digit.getBoundingClientRect().bottom,
        ),
      );
    });
    for (const bottom of digitBottoms) {
      expect(bottom, 'side-seat dice digit bottom').toBeLessThanOrEqual(viewport.height);
    }
  }
}
