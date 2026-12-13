import { describe, expect, it } from "vitest";

import { DefaultSettings, isGame, newGame, type ScoreSettings } from "./game";

describe("a new Game", () => {
  it("keeps the house rules it is given and starts a fresh hanchan", () => {
    const settings: ScoreSettings = {
      ...DefaultSettings,
      kiriageMangan: true,
      sanma: "loss",
      disabledYaku: ["riichi"],
    };

    const game = newGame(settings);

    expect(game.settings).toEqual(settings);
    expect(game.settings).not.toBe(settings);
    expect(game.settings.disabledYaku).not.toBe(settings.disabledYaku);
    expect(game.round).toBe(1);
    expect(game.roundWind).toBe("1");
    expect(game.repeats).toBe(0);
    expect(game.riichiSticks).toBe(0);
    expect(game.scores).toEqual([35000, 35000, 35000]);
    expect(game.riichi).toEqual([false, false, false]);
  });

  it("starts a four-Seat Game at 25000", () => {
    const game = newGame(DefaultSettings);

    expect(game.scores).toEqual([25000, 25000, 25000, 25000]);
    expect(game.riichi).toEqual([false, false, false, false]);
  });

  it("validates a Game at the Schema boundary", () => {
    const game = newGame(DefaultSettings);
    const invalid: Array<[string, unknown]> = [
      ["bad wind", { ...game, bottomWind: "5" }],
      ["non-integer round", { ...game, round: 1.5 }],
      [
        "non-finite score",
        { ...game, scores: [25000, Number.NaN, 25000, 25000] },
      ],
      [
        "score/riichi length mismatch",
        { ...game, scores: [25000, 25000, 25000] },
      ],
      [
        "two seats",
        { ...game, scores: [25000, 25000], riichi: [false, false] },
      ],
      ["bad sanma", { ...game, settings: { ...DefaultSettings, sanma: "x" } }],
      [
        "non-string disabled yaku",
        { ...game, settings: { ...DefaultSettings, disabledYaku: [1] } },
      ],
      [
        "missing settings flag",
        { ...game, settings: { ...DefaultSettings, noYakuFu: undefined } },
      ],
    ];
    for (const [name, value] of invalid) {
      expect(isGame(value), name).toBe(false);
    }
    expect(isGame(game)).toBe(true);
    expect(isGame(newGame({ ...DefaultSettings, sanma: "loss" }))).toBe(true);
    expect(isGame({ ...game, extra: 1 })).toBe(true);
    expect(isGame(null)).toBe(false);
  });

  it("uses the initial score and Seat wind chosen in the dialog", () => {
    const game = newGame(DefaultSettings, {
      initialScore: 18000,
      bottomWind: "2",
    });

    expect(game.scores).toEqual([18000, 18000, 18000, 18000]);
    expect(game.bottomWind).toBe("2");
  });
});
