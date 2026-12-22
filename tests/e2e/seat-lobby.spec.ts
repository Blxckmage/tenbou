import { test, expect, type Page } from '@playwright/test';
import { createMockServer, type MockRoomServer } from './fixtures/mock-server';

const ROOM_CODE = 'ABCDEF';

// Seat buttons are labelled with the wind kanji (common.windSymbol) plus
// Free / Occupied / the occupant's Nickname.
const EAST = '東';
const SOUTH = '南';
const WEST = '西';
const NORTH = '北';

function seatButton(page: Page, windKanji: string) {
  return page.locator(`button:has-text("${windKanji}")`).first();
}

async function gotoRoom(page: Page) {
  await page.goto(`/#/room/${ROOM_CODE}`);
  // The Lobby's join-progress line, e.g. "0 of 4 players joined".
  await expect(page.locator('text=/of \\d+ players joined/')).toBeVisible({ timeout: 5000 });
}

test.describe('Seat Lobby E2E Tests', () => {
  let mockServer: MockRoomServer;

  test.beforeEach(async ({ page }) => {
    mockServer = createMockServer();
    await mockServer.install(page);
    // The device Nickname the Room repository sends in hello.
    await page.addInitScript(() => {
      localStorage.setItem('nickname', 'Tester');
    });
  });

  test('1: Lobby renders with 4 free seats', async ({ page }) => {
    await gotoRoom(page);
    await expect(page.locator('text=0 of 4 players joined')).toBeVisible();

    for (const wind of [EAST, SOUTH, WEST, NORTH]) {
      const seat = seatButton(page, wind);
      await expect(seat).toBeVisible();
      await expect(seat).toBeEnabled();
      await expect(seat).toContainText('Free');
    }
  });

  test('2: Seat selection claims the seat in the Lobby', async ({ page }) => {
    await gotoRoom(page);

    await seatButton(page, EAST).click();

    // The claim round-trips through hello/seats/presence: East now shows
    // this device's Nickname and is occupied (disabled).
    await expect(seatButton(page, EAST)).toBeDisabled();
    await expect(seatButton(page, EAST)).toContainText('Tester');
    await expect(page.locator('text=1 of 4 players joined')).toBeVisible();
    // Still in the Lobby: the game only leaves it once every Seat is taken.
    expect(page.url()).toContain(ROOM_CODE);
  });

  test('3: Occupied seats are disabled', async ({ page }) => {
    mockServer.withOccupiedSeats('2', '3', '4');
    await gotoRoom(page);

    for (const wind of [SOUTH, WEST, NORTH]) {
      await expect(seatButton(page, wind)).toBeDisabled();
    }
    await expect(seatButton(page, EAST)).toBeEnabled();
    await expect(page.locator('text=3 of 4 players joined')).toBeVisible();
  });

  test('4: Invalid room code shows error', async ({ page }) => {
    await page.goto('/#/room/INVALID');
    await expect(page.locator('text=/does not exist/i')).toBeVisible({ timeout: 5000 });
  });

  test('5: Occupied seats prevent selection', async ({ page }) => {
    mockServer.withOccupiedSeats('2');
    await gotoRoom(page);

    const urlBefore = page.url();
    await seatButton(page, SOUTH).click({ force: true });

    // No claim happened: East is still free and the count is unchanged.
    expect(page.url()).toBe(urlBefore);
    await expect(seatButton(page, EAST)).toBeEnabled();
    await expect(page.locator('text=1 of 4 players joined')).toBeVisible();
  });

  test('5b: Seat-taken error on conflict (race condition)', async ({ page }) => {
    await gotoRoom(page);
    mockServer.rejectNextSeatClaim = true;

    await seatButton(page, EAST).click();
    await expect(
      page.locator('text=That seat was just taken. Pick another.'),
    ).toBeVisible({ timeout: 5000 });

    // Picking a different Seat still works after the rejection.
    await seatButton(page, SOUTH).click();
    await expect(seatButton(page, SOUTH)).toBeDisabled();
    await expect(seatButton(page, SOUTH)).toContainText('Tester');
  });

  test('6: Back button returns without joining', async ({ page }) => {
    await page.goto('/');
    await gotoRoom(page);

    const backButton = page.getByRole('button', { name: 'Back', exact: true });
    await expect(backButton).toBeVisible();
    await expect(backButton).not.toContainText('common.back');
    await backButton.click();

    await expect(page.locator('text=New Game').first()).toBeVisible({ timeout: 5000 });
    expect(page.url()).not.toContain(ROOM_CODE);
  });

  test('7: All seats occupied leaves the Lobby for the Compass', async ({ page }) => {
    mockServer.withOccupiedSeats('2', '3', '4');
    await page.addInitScript(() => {
      localStorage.setItem('tenbou.seat', '1');
    });
    await page.goto(`/#/room/${ROOM_CODE}`);

    // Every Seat is taken and this device holds East (its saved Seat), so
    // the Room renders the Compass, not the Lobby.
    expect(page.url()).toContain(ROOM_CODE);
    await expect(page.locator('button:has-text("Free")')).toHaveCount(0);
    await expect(page.locator('text=25000').first()).toBeVisible({ timeout: 5000 });
  });

  test('8: A saved seat preference is claimed on arrival', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('tenbou.seat', '2');
    });
    await gotoRoom(page);

    // The saved preference rides in hello, so South is already ours.
    await expect(seatButton(page, SOUTH)).toBeDisabled();
    await expect(seatButton(page, SOUTH)).toContainText('Tester');
    await expect(page.locator('text=1 of 4 players joined')).toBeVisible();
  });

  test('9: Entering the Compass from a created Room does not auto-open Share Room', async ({ page }) => {
    mockServer.withOccupiedSeats('2', '3', '4');
    await page.addInitScript(() => {
      localStorage.setItem('tenbou.seat', '1');
    });
    await page.route('**/rooms', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: ROOM_CODE }),
      }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: 'New Room', exact: true }).click();
    await page.getByPlaceholder('e.g. Alice').fill('Tester');
    await page.getByRole('button', { name: 'Start', exact: true }).click();

    // Every other Seat is taken and the creator's saved East is granted, so
    // creation hands straight off to the Compass.
    await expect(page.locator('text=25000').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Share Room')).toBeHidden();

    // The room-code badge still opens Share Room on demand.
    await page.locator(`button:has-text("${ROOM_CODE}")`).first().click();
    await expect(page.locator('text=Share Room')).toBeVisible();
  });

  test('10: A full Room whose saved Seat is taken waits in the Lobby, not the Compass', async ({ page }) => {
    mockServer.withOccupiedSeats('1', '2', '3', '4');
    await page.addInitScript(() => {
      localStorage.setItem('tenbou.seat', '1');
    });
    await gotoRoom(page);

    // The saved Seat is held by another Client, so this device holds no
    // Seat: it waits in the Seat Lobby even though every Seat is filled,
    // and the seat-taken error still surfaces there.
    await expect(page.locator('text=4 of 4 players joined')).toBeVisible();
    for (const wind of [EAST, SOUTH, WEST, NORTH]) {
      await expect(seatButton(page, wind)).toBeVisible();
      await expect(seatButton(page, wind)).toBeDisabled();
    }
    await expect(
      page.locator('text=That seat was just taken. Pick another.'),
    ).toBeVisible();

    // Not the Compass (no score tiles presented as its own), and never the
    // "does not exist" dead end (#47/#48).
    await expect(page.locator('text=25000')).toHaveCount(0);
    await expect(page.locator('text=/does not exist/i')).toHaveCount(0);
  });
});
