import "fake-indexeddb/auto";

import Dexie from "dexie";
import { expect, it } from "vitest";

import { DefaultSettings, type Game } from "../../../shared/game";
import { none, some } from "../../lib/option";
import { repository } from "./db";

const game: Game = {
  bottomWind: "2",
  round: 2,
  roundWind: "1",
  repeats: 1,
  scores: [25000, 25000, 25000, 25000],
  riichiSticks: 1,
  riichi: [true, false, false, false],
  settings: DefaultSettings,
};

it("migrates Games and settings from the pre-rename riichi-tracker database", async () => {
  const legacy = new Dexie("riichi-tracker");
  legacy.version(5).stores({ games: "++id", settings: "++id" });
  await legacy.open();
  await legacy.table("games").add({ id: "legacy-game", ...game });
  await legacy
    .table("settings")
    .add({ id: "legacy-settings", ...DefaultSettings });
  legacy.close();

  expect(await repository.getGame("legacy-game")).toEqual(some(game));
  expect(await repository.getSettings("legacy-settings")).toEqual(
    some(DefaultSettings),
  );
  expect(await Dexie.exists("riichi-tracker")).toBe(false);
});

it("stores and returns a Game", async () => {
  await repository.setGame("room-test", game);

  const stored = await repository.getGame("room-test");

  expect(stored).toEqual(some(game));
});

it("reports a missing Game as absent", async () => {
  const stored = await repository.getGame("missing");

  expect(stored).toEqual(none());
});

it("always holds the Pen locally and never blocks", async () => {
  expect(repository.getPen().holder).toBe(repository.getPen().clientId);
  await expect(repository.acquirePen()).resolves.toMatchObject({ ok: true });
  await expect(repository.takeOverPen()).resolves.toMatchObject({ ok: true });
  await expect(repository.releasePen()).resolves.toBeUndefined();
  expect(repository.getPen().deniedBy).toBe(null);
});
