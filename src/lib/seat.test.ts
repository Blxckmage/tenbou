import { describe, expect, it, vi } from "vitest";

import {
  clearDeviceSeat,
  isValidWind,
  readDeviceSeat,
  seatCountForScores,
  windsForSeatCount,
  writeDeviceSeat,
} from "./seat";

describe("readDeviceSeat / writeDeviceSeat", () => {
  it("writes a seat and reads it back", () => {
    const setItem = vi.fn();
    const getItem = vi.fn(() => "2");
    vi.stubGlobal("localStorage", { getItem, setItem, removeItem: vi.fn() });
    writeDeviceSeat("2");
    expect(setItem).toHaveBeenCalledWith("tenbou.seat", "2");
    expect(readDeviceSeat()).toBe("2");
  });

  it("falls back to the legacy mochiten.seat key when tenbou.seat is absent", () => {
    const stored = new Map([["mochiten.seat", "3"]]);
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => stored.get(key) ?? null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
    expect(readDeviceSeat()).toBe("3");
  });

  it("prefers tenbou.seat over the legacy key when both exist", () => {
    const stored = new Map([
      ["tenbou.seat", "1"],
      ["mochiten.seat", "3"],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => stored.get(key) ?? null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
    expect(readDeviceSeat()).toBe("1");
  });

  it("returns null when the key is absent", () => {
    const getItem = vi.fn(() => null);
    vi.stubGlobal("localStorage", { getItem, setItem: vi.fn(), removeItem: vi.fn() });
    expect(readDeviceSeat()).toBeNull();
  });

  it("trims whitespace and returns null for a blank value", () => {
    const getItem = vi.fn(() => "  ");
    vi.stubGlobal("localStorage", { getItem, setItem: vi.fn(), removeItem: vi.fn() });
    writeDeviceSeat("  ");
    expect(getItem).not.toHaveBeenCalledWith("tenbou.seat");
    expect(readDeviceSeat()).toBeNull();
  });
});

describe("isValidWind", () => {
  it("validates Wind values", () => {
    expect(isValidWind("1")).toBe(true);
    expect(isValidWind("2")).toBe(true);
    expect(isValidWind("3")).toBe(true);
    expect(isValidWind("4")).toBe(true);
    expect(isValidWind("0")).toBe(false);
    expect(isValidWind("5")).toBe(false);
    expect(isValidWind("")).toBe(false);
    expect(isValidWind("invalid")).toBe(false);
  });
});

describe("windsForSeatCount / seatCountForScores", () => {
  it("lists three Winds for a sanma Game and four for yonma", () => {
    expect(windsForSeatCount(3)).toEqual(["1", "2", "3"]);
    expect(windsForSeatCount(4)).toEqual(["1", "2", "3", "4"]);
  });

  it("derives the Seat count from the Game's score count", () => {
    expect(seatCountForScores(3)).toBe(3);
    expect(seatCountForScores(4)).toBe(4);
    // Not loaded yet: default to yonma rather than stranding a Room.
    expect(seatCountForScores(undefined)).toBe(4);
  });
});

describe("clearDeviceSeat", () => {
  it("clears the seat from storage", () => {
    const removeItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: vi.fn(), setItem: vi.fn(), removeItem });
    clearDeviceSeat();
    expect(removeItem).toHaveBeenCalledWith("tenbou.seat");
    expect(removeItem).toHaveBeenCalledWith("mochiten.seat");
  });
});
