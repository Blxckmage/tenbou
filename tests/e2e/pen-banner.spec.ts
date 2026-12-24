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
        await holder.getByRole('button', { name: 'Take over', exact: true }).click();
        await expect(holder.locator('[data-pen-banner]')).toHaveCount(0);
      });
    }
  }
});
