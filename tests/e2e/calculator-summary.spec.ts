import { test, expect, type Page } from '@playwright/test';
import { createMockServer, type MockRoomServer } from './fixtures/mock-server';

const ROOM_CODE = 'ABCDEF';
const SCORES = [21000, 22000, 23000, 24000];

const TILE_FILE: Record<string, string> = {
  '1m': 'Man1',
  '2m': 'Man2',
  '3m': 'Man3',
  '4m': 'Man4',
  '5m': 'Man5',
  '6m': 'Man6',
  '7m': 'Man7',
  '8m': 'Man8',
  '9m': 'Man9',
  '1p': 'Pin1',
  '2p': 'Pin2',
  '3p': 'Pin3',
  '4p': 'Pin4',
  '5p': 'Pin5',
  '6p': 'Pin6',
  '7p': 'Pin7',
  '8p': 'Pin8',
  '9p': 'Pin9',
  '1s': 'Sou1',
  '2s': 'Sou2',
  '3s': 'Sou3',
  '4s': 'Sou4',
  '5s': 'Sou5',
  '6s': 'Sou6',
  '7s': 'Sou7',
  '8s': 'Sou8',
  '9s': 'Sou9',
  '1z': 'Ton',
  '2z': 'Nan',
  '3z': 'Shaa',
  '4z': 'Pei',
  '5z': 'Haku',
  '6z': 'Hatsu',
  '7z': 'Chun',
};

async function openSoloCalculator(page: Page, language = 'en'): Promise<void> {
  await page.addInitScript((lng: string) => {
    localStorage.setItem('i18nextLng', lng);
    localStorage.setItem('language', lng);
    localStorage.setItem('prefersQuick', 'false');
  }, language);
  await page.goto('/');
  await page.getByRole('button', { name: 'Calculator', exact: true }).click();
  await expect(page.getByText('0 tiles, winning tile outlined')).toBeVisible({
    timeout: 5000,
  });
}

async function clickTile(page: Page, tile: string): Promise<void> {
  const file = TILE_FILE[tile];
  await page
    .locator(`.scroll-mb-4 button.interactive-tile img[src*="/${file}.svg"]`)
    .click();
}

async function enterTiles(page: Page, tiles: string[]): Promise<void> {
  for (const tile of tiles) {
    await clickTile(page, tile);
  }
}

async function openTransferCalculator(
  page: Page,
  mockServer: MockRoomServer,
  agari: 'tsumo' | 'ron' = 'tsumo',
): Promise<void> {
  await mockServer.install(page);
  await page.addInitScript(() => {
    localStorage.setItem('nickname', 'Tester');
    localStorage.setItem('tenbou.seat', '1');
    localStorage.setItem('prefersQuick', 'false');
  });
  await page.goto(`/#/room/${ROOM_CODE}`);
  await expect(page.getByRole('button', { name: String(SCORES[0]), exact: true })).toBeVisible({
    timeout: 5000,
  });
  const scoreButton = page.getByRole('button', {
    name: String(SCORES[0]),
    exact: true,
  });
  await scoreButton
    .locator('xpath=ancestor::div[contains(@class,"items-stretch")][1]')
    .locator('button.interactive-tile')
    .click();
  if (agari === 'ron') {
    await page.getByRole('button', { name: 'Ron', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Calculate Hand', exact: true }).click();
  await expect(page.getByText('0 tiles, winning tile outlined')).toBeVisible({
    timeout: 5000,
  });
}

test.describe('Calculator summary and Transfer Points', () => {
  test('yakuman summary is localized and omits 0 han 0 fu', async ({ page }) => {
    await openSoloCalculator(page);
    await enterTiles(page, [
      '1m',
      '9m',
      '1p',
      '9p',
      '1s',
      '9s',
      '1z',
      '2z',
      '3z',
      '4z',
      '5z',
      '6z',
      '7z',
      '1m',
    ]);
    await expect(page.getByText(/0 han 0 fu/)).toHaveCount(0);
    await expect(page.getByText(/Yakuman/)).toBeVisible();
    await expect(page.getByText('96000')).toBeVisible();
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(page.getByText('96000')).toHaveCount(1);
  });

  test('weeb yakuman summary stays localized', async ({ page }) => {
    await openSoloCalculator(page, 'weeb');
    await enterTiles(page, [
      '1m',
      '9m',
      '1p',
      '9p',
      '1s',
      '9s',
      '1z',
      '2z',
      '3z',
      '4z',
      '5z',
      '6z',
      '7z',
      '1m',
    ]);
    await expect(page.getByText(/0 han 0 fu/)).toHaveCount(0);
    await expect(page.getByText(/Yakuman/)).toBeVisible();
  });

  test('normal hand summary uses localized han and fu', async ({ page }) => {
    await openSoloCalculator(page);
    await enterTiles(page, [
      '1m',
      '2m',
      '3m',
      '5m',
      '6m',
      '7m',
      '8m',
      '9m',
      '2p',
      '3p',
      '4p',
      '5s',
      '5s',
      '4m',
    ]);
    await expect(page.getByText(/han .* fu,/)).toBeVisible();
    await expect(page.getByText('7800')).toBeVisible();
  });

  test('no-yaku summary hides Transfer Points', async ({ page }) => {
    const mockServer = createMockServer()
      .withScores(SCORES)
      .withOccupiedSeats('2', '3', '4');
    await openTransferCalculator(page, mockServer, 'ron');
    await enterTiles(page, [
      '2m',
      '3m',
      '4m',
      '3p',
      '4p',
      '5p',
      '4s',
      '5s',
      '6s',
      '6m',
      '7m',
      '8m',
      '2z',
      '2z',
    ]);
    await expect(page.getByText('No Yaku')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Transfer Points', exact: true })).toHaveCount(0);
  });

  test('incomplete and invalid hands hide Transfer Points', async ({ page }) => {
    const mockServer = createMockServer()
      .withScores(SCORES)
      .withOccupiedSeats('2', '3', '4');
    await openTransferCalculator(page, mockServer);
    await expect(page.getByRole('button', { name: 'Transfer Points', exact: true })).toHaveCount(0);
    await enterTiles(page, [
      '1m',
      '2m',
      '3m',
      '4m',
      '5m',
      '6m',
      '7m',
      '8m',
      '9m',
      '1p',
      '2p',
      '3p',
      '4p',
      '6p',
    ]);
    await expect(page.getByText('Tiles do not form a valid winning hand.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Transfer Points', exact: true })).toHaveCount(0);
  });

  test('valid winning hand shows Transfer Points and transfers', async ({
    page,
  }) => {
    const mockServer = createMockServer()
      .withScores(SCORES)
      .withOccupiedSeats('2', '3', '4')
      .withCloseDelay(400);
    await openTransferCalculator(page, mockServer);
    await enterTiles(page, [
      '1m',
      '2m',
      '3m',
      '5m',
      '6m',
      '7m',
      '8m',
      '9m',
      '2p',
      '3p',
      '4p',
      '5s',
      '5s',
      '4m',
    ]);
    await expect(page.getByText('7800')).toBeVisible();
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(page.getByText('7800')).toHaveCount(1);
    const transfer = page.getByRole('button', { name: 'Transfer Points', exact: true });
    await expect(transfer).toBeVisible();
    await transfer.click();
    await expect(page).toHaveURL(new RegExp(`#/room/${ROOM_CODE}`));
    await expect(page.getByRole('button', { name: String(SCORES[0]), exact: true })).toHaveCount(0);
  });
});
