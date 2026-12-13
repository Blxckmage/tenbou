import { Effect, Option } from "effect";
import "fake-indexeddb/auto";

import Dexie from "dexie";
import { expect, it } from "vitest";

import { DefaultSettings, type Game } from "../../../shared/game";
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

  expect(await Effect.runPromise(repository.getGame("legacy-game"))).toEqual(
    Option.some(game),
  );
  expect(
    await Effect.runPromise(repository.getSettings("legacy-settings")),
  ).toEqual(Option.some(DefaultSettings));
  expect(await Dexie.exists("riichi-tracker")).toBe(false);
});

it("stores and returns a Game", async () => {
  await Effect.runPromise(repository.setGame("room-test", game));

  const stored = await Effect.runPromise(repository.getGame("room-test"));

  expect(stored).toEqual(Option.some(game));
});

it("reports a missing Game as absent", async () => {
  const stored = await Effect.runPromise(repository.getGame("missing"));

  expect(stored).toEqual(Option.none());
});

it("always holds the Pen locally and never blocks", async () => {
  expect(repository.getPen().holder).toBe(repository.getPen().clientId);
  await expect(
    Effect.runPromise(repository.acquirePen()),
  ).resolves.toMatchObject({ ok: true });
  await expect(
    Effect.runPromise(repository.takeOverPen()),
  ).resolves.toMatchObject({ ok: true });
  await expect(
    Effect.runPromise(repository.releasePen()),
  ).resolves.toBeUndefined();
  expect(repository.getPen().deniedBy).toBe(null);
});
