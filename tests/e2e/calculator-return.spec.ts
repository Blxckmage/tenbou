import { test, expect, type Page } from '@playwright/test';
import { createMockServer, type MockRoomServer } from './fixtures/mock-server';

const ROOM_CODE = 'ABCDEF';
const SEAT_TAKEN = 'That seat was just taken. Pick another.';

// Distinct scores so a scored hand is visible after Calculator return.
const YONMA_SCORES = [21000, 22000, 23000, 24000];
const SANMA_SCORES = [31000, 32000, 33000];

async function openSeatedCompass(
  page: Page,
  mockServer: MockRoomServer,
  scores: number[],
): Promise<void> {
  await mockServer.install(page);
  await page.addInitScript(() => {
    localStorage.setItem('nickname', 'Tester');
    localStorage.setItem('tenbou.seat', '1');
    // Quick Calculator transfers han/fu without building a full hand.
    localStorage.setItem('prefersQuick', 'true');
  });
  await page.goto(`/#/room/${ROOM_CODE}`);
  await expect(page.getByRole('button', { name: String(scores[0]), exact: true })).toBeVisible({
    timeout: 5000,
  });
  await expect(page.locator(`text=${SEAT_TAKEN}`)).toHaveCount(0);
  await expect(page.locator('text=/of \\d+ players joined/')).toHaveCount(0);
}

// Click the winner's Seat wind tile. The centre round-wind tile is
// display-only. Both can be East at the start of a Game.
async function openCalculatorForWinner(page: Page, winnerScore: number): Promise<void> {
  const scoreButton = page.getByRole('button', {
    name: String(winnerScore),
    exact: true,
  });
  await scoreButton
    .locator('xpath=ancestor::div[contains(@class,"items-stretch")][1]')
    .locator('button.interactive-tile')
    .click();
  await page.getByRole('button', { name: 'Calculate Hand', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Transfer Points', exact: true })).toBeVisible({
    timeout: 5000,
  });
}

async function transferAndExpectCompass(
  page: Page,
  previousScores: number[],
): Promise<void> {
  await page.getByRole('button', { name: 'Transfer Points', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/room/${ROOM_CODE}`));
  // Wait for Compass first: a slow Lobby paint must not let a too-early
  // "no seat-taken" check pass before the #74 error appears.
  await expect
    .poll(async () => {
      const texts = await page.locator('button').allTextContents();
      return texts.map((text) => text.trim()).filter((text) => /^\d+$/.test(text));
    }, { timeout: 5000 })
    .not.toEqual(previousScores.map(String));
  await expect(page.getByRole('button', { name: String(previousScores[0]), exact: true })).toHaveCount(0);
  await expect(page.locator(`text=${SEAT_TAKEN}`)).toHaveCount(0);
  await expect(page.locator('text=/of \\d+ players joined/')).toHaveCount(0);
  await expect(page.locator('button:has-text("Free")')).toHaveCount(0);
}

test.describe('Calculator return to Room (#74)', () => {
  test('4p: scoring a hand returns the scorer to Compass with updated scores', async ({
    page,
  }) => {
    const mockServer = createMockServer()
      .withScores(YONMA_SCORES)
      .withOccupiedSeats('2', '3', '4')
      // Keep the previous ClientId live across Compass <-> Calculator so a
      // second socket would be refused rebind and land on seat-taken.
      .withCloseDelay(400);
    await openSeatedCompass(page, mockServer, YONMA_SCORES);
    await openCalculatorForWinner(page, YONMA_SCORES[0]);
    await transferAndExpectCompass(page, YONMA_SCORES);
  });

  test('3p loss: scoring a hand returns the scorer to Compass with updated scores', async ({
    page,
  }) => {
    const mockServer = createMockServer()
      .withSanma('loss')
      .withScores(SANMA_SCORES)
      .withOccupiedSeats('2', '3')
      .withCloseDelay(400);
    await openSeatedCompass(page, mockServer, SANMA_SCORES);
    await openCalculatorForWinner(page, SANMA_SCORES[0]);
    await transferAndExpectCompass(page, SANMA_SCORES);
  });

  test('3p bisection: scoring a hand returns the scorer to Compass with updated scores', async ({
    page,
  }) => {
    const mockServer = createMockServer()
      .withSanma('bisection')
      .withScores(SANMA_SCORES)
      .withOccupiedSeats('2', '3')
      .withCloseDelay(400);
    await openSeatedCompass(page, mockServer, SANMA_SCORES);
    await openCalculatorForWinner(page, SANMA_SCORES[0]);
    await transferAndExpectCompass(page, SANMA_SCORES);
  });
});
