import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createMockServer } from './fixtures/mock-server';

const ROOM_CODE = 'ABCDEF';
// One distinct score per game Seat (East, South, West, North) so the Seat a
// slot renders is identifiable from its score alone.
const SCORES = [21000, 22000, 23000, 24000];
const ALL_SEATS = ['1', '2', '3', '4'];

// Open the Room as a viewer who saved `seat` on this device; every other
// Seat is occupied by another client in the mock Room.
async function openCompassAsSeat(
  browser: Browser,
  seat: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const mockServer = createMockServer()
    .withScores(SCORES)
    .withOccupiedSeats(...ALL_SEATS.filter((s) => s !== seat));
  await mockServer.install(page);
  await page.addInitScript((savedSeat: string) => {
    localStorage.setItem('nickname', 'Tester');
    localStorage.setItem('tenbou.seat', savedSeat);
  }, seat);
  await page.goto(`/#/room/${ROOM_CODE}`);
  return { context, page };
}

// Score buttons in DOM order are the Compass slots bottom, right, top, left.
async function scoreButtonsInDomOrder(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('button'))
      .map((b) => b.textContent?.trim() ?? '')
      .filter((text) => /^\d+$/.test(text)),
  );
}

test.describe('Compass seat rotation', () => {
  test('each viewer sees their own Seat at the bottom', async ({ browser }) => {
    const east = await openCompassAsSeat(browser, '1');
    const south = await openCompassAsSeat(browser, '2');
    try {
      // East viewer: bottom (21000) then clockwise East, South, West, North.
      await expect.poll(() => scoreButtonsInDomOrder(east.page), { timeout: 5000 })
        .toEqual(['21000', '22000', '23000', '24000']);
      // South viewer, same game: bottom is South (22000), then West, North, East.
      await expect.poll(() => scoreButtonsInDomOrder(south.page), { timeout: 5000 })
        .toEqual(['22000', '23000', '24000', '21000']);
    } finally {
      await east.context.close();
      await south.context.close();
    }
  });
});
