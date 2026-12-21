import { describe, expect, it } from "vitest";

import type { Wind } from "../../shared/room";
import { nextWind } from "./hand";
import { seatIndexAtDisplayPosition } from "./seat";

// Display positions are 0=bottom, 1=right, 2=top, 3=left (yonma). Position 0
// must always be the viewer's own Seat; positions then run clockwise.
describe("seatIndexAtDisplayPosition", () => {
  const yonmaCases: { playerSeat: Wind; label: string; expected: number[] }[] = [
    { playerSeat: "1", label: "East", expected: [0, 1, 2, 3] },
    { playerSeat: "2", label: "South", expected: [1, 2, 3, 0] },
    { playerSeat: "3", label: "West", expected: [2, 3, 0, 1] },
    { playerSeat: "4", label: "North", expected: [3, 0, 1, 2] },
  ];

  for (const { playerSeat, label, expected } of yonmaCases) {
    it(`yonma ${label} player: own Seat at bottom, clockwise from there`, () => {
      const actual = [0, 1, 2, 3].map((position) =>
        seatIndexAtDisplayPosition(position, playerSeat, 4),
      );
      expect(actual).toEqual(expected);
      // Own Seat at position 0 / bottom.
      expect(actual[0]).toBe(Number(playerSeat) - 1);
      // All positions distinct and covering every Seat.
      expect(new Set(actual).size).toBe(4);
      expect([...actual].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    });
  }

  const sanmaCases: { playerSeat: Wind; label: string; expected: number[] }[] = [
    { playerSeat: "1", label: "East", expected: [0, 1, 2] },
    { playerSeat: "2", label: "South", expected: [1, 2, 0] },
    { playerSeat: "3", label: "West", expected: [2, 0, 1] },
  ];

  for (const { playerSeat, label, expected } of sanmaCases) {
    it(`sanma ${label} player: own Seat at bottom, modulo 3`, () => {
      const actual = [0, 1, 2].map((position) =>
        seatIndexAtDisplayPosition(position, playerSeat, 3),
      );
      expect(actual).toEqual(expected);
      expect(actual[0]).toBe(Number(playerSeat) - 1);
      expect(new Set(actual).size).toBe(3);
      expect([...actual].sort((a, b) => a - b)).toEqual([0, 1, 2]);
    });
  }

  it("no player Seat (local Compass): identity mapping", () => {
    expect(
      [0, 1, 2, 3].map((position) =>
        seatIndexAtDisplayPosition(position, undefined, 4),
      ),
    ).toEqual([0, 1, 2, 3]);
    expect(
      [0, 1, 2].map((position) =>
        seatIndexAtDisplayPosition(position, undefined, 3),
      ),
    ).toEqual([0, 1, 2]);
  });
});

describe("Wind progression", () => {
  it("should correctly calculate next wind for each seat", () => {
    expect(nextWind("1", 1, false)).toBe("2");
    expect(nextWind("2", 1, false)).toBe("3");
    expect(nextWind("3", 1, false)).toBe("4");
    expect(nextWind("4", 1, false)).toBe("1");
  });

  it("should wrap around correctly for negative offsets", () => {
    expect(nextWind("1", -1, false)).toBe("4");
    expect(nextWind("2", -1, false)).toBe("1");
  });

  it("should handle multi-step offsets", () => {
    expect(nextWind("1", 2, false)).toBe("3");
    expect(nextWind("1", 3, false)).toBe("4");
  });
});
