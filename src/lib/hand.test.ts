import { describe, expect, it } from "vitest";

import { DefaultSettings } from "../../shared/game";
import { calculateHanFu, ceil100, makeScore } from "./hand";

describe("hand scoring table", () => {
  it("rounds payments up to the next 100", () => {
    expect(ceil100(3900 / 2)).toBe(2000);
    expect(ceil100(4000 / 2)).toBe(2000);
  });

  it("builds mangan ron and tsumo totals for 4p and 3p", () => {
    const yonma = makeScore(
      false,
      "tsumo",
      false,
      calculateHanFu(5, 30, DefaultSettings),
    );
    expect(yonma.points.total).toBe(8000);

    const sanmaLoss = makeScore(
      true,
      "tsumo",
      true,
      calculateHanFu(5, 30, { ...DefaultSettings, sanma: "loss" }),
    );
    expect(sanmaLoss.points.total).toBe(8000);

    const sanmaBisection = makeScore(
      false,
      "tsumo",
      true,
      calculateHanFu(5, 30, { ...DefaultSettings, sanma: "bisection" }),
    );
    expect(sanmaBisection.points.total).toBe(9000);
  });
});
