import { describe, expect, it } from "vitest";

import { type CalculatedPoints } from "./hand";
import { applyChombo, applyScoreTransfer, type ScoreTransfer } from "./score";

const YONMA_SCORES = [25000, 25000, 25000, 25000];
const SANMA_SCORES = [35000, 35000, 35000];

const koRon8000: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "ron",
  points: { total: 8000, oya: { ron: 12000 }, ko: { ron: 8000 } },
};

const oyaRon12000: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "ron",
  points: { total: 12000, oya: { ron: 12000 }, ko: { ron: 8000 } },
};

const oddRon3900: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "ron",
  points: { total: 3900, oya: { ron: 5800 }, ko: { ron: 3900 } },
};

const evenRon4000: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "ron",
  points: { total: 4000, oya: { ron: 6000 }, ko: { ron: 4000 } },
};

const yonmaOyaTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 12000,
    oya: { ko: 4000 },
    ko: { oya: 4000, ko: 2000 },
  },
};

const yonmaKoTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 8000,
    oya: { ko: 4000 },
    ko: { oya: 4000, ko: 2000 },
  },
};

const sanmaLossOyaTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 8000,
    oya: { ko: 4000 },
    ko: { oya: 4000, ko: 2000 },
  },
};

const sanmaLossKoTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 6000,
    oya: { ko: 4000 },
    ko: { oya: 4000, ko: 2000 },
  },
};

const sanmaBisectionOyaTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 12000,
    oya: { ko: 6000 },
    ko: { oya: 6000, ko: 3000 },
  },
};

const sanmaBisectionKoTsumo: Exclude<CalculatedPoints, { agari: null }> = {
  agari: "tsumo",
  points: {
    total: 9000,
    oya: { ko: 6000 },
    ko: { oya: 6000, ko: 3000 },
  },
};

function chips(scores: readonly number[], riichiSticks: number): number {
  return scores.reduce((sum, score) => sum + score, 0) + 1000 * riichiSticks;
}

function deltas(before: readonly number[], after: readonly number[]): number[] {
  return after.map((score, i) => score - before[i]);
}

function yonmaRon(
  overrides: Partial<ScoreTransfer> &
    Pick<ScoreTransfer, "scoreRiichiSticks" | "scoreRepeatSticks">,
): ScoreTransfer {
  return {
    scores: YONMA_SCORES,
    riichi: [true, false, true, false],
    riichiSticks: 3,
    repeats: 1,
    bottomWind: "1",
    isSanma: false,
    winner: 1,
    isOya: false,
    pao: null,
    points: koRon8000,
    agari: "ron",
    dealtInPlayer: 2,
    ...overrides,
  };
}

describe("applyScoreTransfer riichi and repeat sticks", () => {
  const startChips = chips(YONMA_SCORES, 3);

  it("awards and clears riichi sticks when scoreRiichiSticks is on", () => {
    const result = applyScoreTransfer(
      yonmaRon({ scoreRiichiSticks: true, scoreRepeatSticks: true }),
    );
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([0, 11300, -8300, 0]);
    expect(result.riichiSticks).toBe(0);
    expect(result.riichi).toEqual([false, false, false, false]);
    expect(chips(result.scores, result.riichiSticks)).toBe(startChips);
  });

  it("awards riichi sticks without honba when only scoreRiichiSticks is on", () => {
    const result = applyScoreTransfer(
      yonmaRon({ scoreRiichiSticks: true, scoreRepeatSticks: false }),
    );
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([0, 11000, -8000, 0]);
    expect(result.riichiSticks).toBe(0);
    expect(result.riichi).toEqual([false, false, false, false]);
    expect(chips(result.scores, result.riichiSticks)).toBe(startChips);
  });

  it("leaves riichi sticks on the table when only scoreRepeatSticks is on", () => {
    const result = applyScoreTransfer(
      yonmaRon({ scoreRiichiSticks: false, scoreRepeatSticks: true }),
    );
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([0, 8300, -8300, 0]);
    expect(result.riichiSticks).toBe(3);
    expect(result.riichi).toEqual([true, false, true, false]);
    expect(chips(result.scores, result.riichiSticks)).toBe(startChips);
  });

  it("preserves riichi sticks and flags when both stick toggles are off", () => {
    const result = applyScoreTransfer(
      yonmaRon({ scoreRiichiSticks: false, scoreRepeatSticks: false }),
    );
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([0, 8000, -8000, 0]);
    expect(result.riichiSticks).toBe(3);
    expect(result.riichi).toEqual([true, false, true, false]);
    expect(chips(result.scores, result.riichiSticks)).toBe(startChips);
  });
});

describe("applyScoreTransfer ron pao", () => {
  it("splits an odd-100 total so pao pays 2000 and dealt-in pays 1900", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 0,
      bottomWind: "1",
      isSanma: false,
      winner: 1,
      isOya: false,
      pao: 3,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: oddRon3900,
      agari: "ron",
      dealtInPlayer: 2,
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([
      0, 3900, -1900, -2000,
    ]);
    expect(result.scores.reduce((sum, score) => sum + score, 0)).toBe(100000);
  });

  it("splits an even total equally and still charges honba to dealt-in", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 2,
      bottomWind: "1",
      isSanma: false,
      winner: 1,
      isOya: false,
      pao: 3,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: evenRon4000,
      agari: "ron",
      dealtInPlayer: 2,
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([
      0, 4600, -2600, -2000,
    ]);
    expect(result.scores.reduce((sum, score) => sum + score, 0)).toBe(100000);
  });

  it("keeps a 32000 even pao split zero-sum", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 0,
      bottomWind: "1",
      isSanma: false,
      winner: 0,
      isOya: true,
      pao: 2,
      scoreRiichiSticks: false,
      scoreRepeatSticks: false,
      points: {
        agari: "ron",
        points: { total: 32000, oya: { ron: 32000 }, ko: { ron: 32000 } },
      },
      agari: "ron",
      dealtInPlayer: 1,
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([
      32000, -16000, -16000, 0,
    ]);
  });
});

describe("applyScoreTransfer tsumo pao", () => {
  it("charges the liable Seat the full total plus honba in 4p", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: false,
      winner: 1,
      isOya: false,
      pao: 3,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: yonmaKoTsumo,
      agari: "tsumo",
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([0, 8300, 0, -8300]);
    expect(result.scores.reduce((sum, score) => sum + score, 0)).toBe(100000);
  });

  it("charges the liable Seat the full total plus 200 honba in 3p", () => {
    const result = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 0,
      isOya: true,
      pao: 2,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: sanmaLossOyaTsumo,
      agari: "tsumo",
    });
    expect(deltas(SANMA_SCORES, result.scores)).toEqual([8200, 0, -8200]);
    expect(result.scores.reduce((sum, score) => sum + score, 0)).toBe(105000);
  });
});

describe("applyScoreTransfer normal ron and tsumo", () => {
  it("pays 4p dealer ron with honba from the dealt-in Seat", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: false,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: oyaRon12000,
      agari: "ron",
      dealtInPlayer: 2,
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([12300, 0, -12300, 0]);
  });

  it("pays 4p dealer tsumo with 100 honba from each ko", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: false,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: yonmaOyaTsumo,
      agari: "tsumo",
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([
      12300, -4100, -4100, -4100,
    ]);
  });

  it("pays 4p ko tsumo with dealer and ko shares plus honba", () => {
    const result = applyScoreTransfer({
      scores: YONMA_SCORES,
      riichi: [false, false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: false,
      winner: 1,
      isOya: false,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: yonmaKoTsumo,
      agari: "tsumo",
    });
    expect(deltas(YONMA_SCORES, result.scores)).toEqual([
      -4100, 8300, -2100, -2100,
    ]);
  });

  it("pays 3p loss dealer and ko wins with 200 honba", () => {
    const dealerRon = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: oyaRon12000,
      agari: "ron",
      dealtInPlayer: 1,
    });
    expect(deltas(SANMA_SCORES, dealerRon.scores)).toEqual([12200, -12200, 0]);

    const koRon = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 1,
      isOya: false,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: koRon8000,
      agari: "ron",
      dealtInPlayer: 2,
    });
    expect(deltas(SANMA_SCORES, koRon.scores)).toEqual([0, 8200, -8200]);

    const dealerTsumo = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: sanmaLossOyaTsumo,
      agari: "tsumo",
    });
    expect(deltas(SANMA_SCORES, dealerTsumo.scores)).toEqual([
      8200, -4100, -4100,
    ]);

    const koTsumo = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 1,
      isOya: false,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: sanmaLossKoTsumo,
      agari: "tsumo",
    });
    expect(deltas(SANMA_SCORES, koTsumo.scores)).toEqual([-4100, 6200, -2100]);
  });

  it("pays 3p bisection dealer and ko wins with 200 honba", () => {
    const dealerRon = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: oyaRon12000,
      agari: "ron",
      dealtInPlayer: 2,
    });
    expect(deltas(SANMA_SCORES, dealerRon.scores)).toEqual([12200, 0, -12200]);

    const koRon = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 2,
      isOya: false,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: koRon8000,
      agari: "ron",
      dealtInPlayer: 0,
    });
    expect(deltas(SANMA_SCORES, koRon.scores)).toEqual([-8200, 0, 8200]);

    const dealerTsumo = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 0,
      isOya: true,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: sanmaBisectionOyaTsumo,
      agari: "tsumo",
    });
    expect(deltas(SANMA_SCORES, dealerTsumo.scores)).toEqual([
      12200, -6100, -6100,
    ]);

    const koTsumo = applyScoreTransfer({
      scores: SANMA_SCORES,
      riichi: [false, false, false],
      riichiSticks: 0,
      repeats: 1,
      bottomWind: "1",
      isSanma: true,
      winner: 1,
      isOya: false,
      pao: null,
      scoreRiichiSticks: true,
      scoreRepeatSticks: true,
      points: sanmaBisectionKoTsumo,
      agari: "tsumo",
    });
    expect(deltas(SANMA_SCORES, koTsumo.scores)).toEqual([-6100, 9200, -3100]);
  });
});

describe("applyChombo", () => {
  const cases: {
    name: string;
    scores: number[];
    sanma: "loss" | "bisection" | null;
    violationPlayer: number;
    expected: number[];
  }[] = [
    {
      name: "4p dealer",
      scores: YONMA_SCORES,
      sanma: null,
      violationPlayer: 0,
      expected: [-12000, 4000, 4000, 4000],
    },
    {
      name: "4p ko",
      scores: YONMA_SCORES,
      sanma: null,
      violationPlayer: 1,
      expected: [4000, -8000, 2000, 2000],
    },
    {
      name: "3p loss dealer",
      scores: SANMA_SCORES,
      sanma: "loss",
      violationPlayer: 0,
      expected: [-8000, 4000, 4000],
    },
    {
      name: "3p loss ko",
      scores: SANMA_SCORES,
      sanma: "loss",
      violationPlayer: 1,
      expected: [4000, -6000, 2000],
    },
    {
      name: "3p bisection dealer",
      scores: SANMA_SCORES,
      sanma: "bisection",
      violationPlayer: 0,
      expected: [-12000, 6000, 6000],
    },
    {
      name: "3p bisection ko",
      scores: SANMA_SCORES,
      sanma: "bisection",
      violationPlayer: 1,
      expected: [6000, -9000, 3000],
    },
  ];

  for (const { name, scores, sanma, violationPlayer, expected } of cases) {
    it(`${name}: exact deltas, zero-sum net of stick return, sticks conserved`, () => {
      const riichi = scores.map((_, i) => i === 0 || i === 2);
      const riichiSticks = 3;
      const startChips = chips(scores, riichiSticks);
      const result = applyChombo({
        scores,
        riichi,
        riichiSticks,
        bottomWind: "1",
        sanma,
        violationPlayer,
      });
      const returned = riichi.map((flag) => (flag ? 1000 : 0));
      expect(deltas(scores, result.scores)).toEqual(
        expected.map((delta, i) => delta + returned[i]),
      );
      expect(expected.reduce((sum, delta) => sum + delta, 0)).toBe(0);
      expect(result.riichi).toEqual(scores.map(() => false));
      expect(result.riichiSticks).toBe(1);
      expect(chips(result.scores, result.riichiSticks)).toBe(startChips);
    });
  }
});
