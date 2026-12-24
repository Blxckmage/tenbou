import { describe, expect, it } from "vitest";

import { DefaultSettings } from "../../shared/game";
import { calculate, type Hand, type TileCode } from "./hand";
import { formatHandSummary } from "./handSummary";

const en = {
  "calc.noYaku": "No Yaku",
  "calc.yakuCount": "{{count}} yaku",
  "calc.handScoreSummary": "{{han}} han {{fu}} fu, {{yaku}}",
  "calc.yakumanSummary": "{{name}}, {{yaku}}",
  "common.yakuman.1": "Yakuman",
  "common.yakuman.2": "Double Yakuman",
  "common.yakuman.over": "{{value}}× Yakuman",
} as const;

const weeb = {
  ...en,
  "calc.noYaku": "No Yaku",
  "calc.handScoreSummary": "{{han}} han {{fu}} fu, {{yaku}}",
  "calc.yakumanSummary": "{{name}}, {{yaku}}",
} as const;

function tFrom(dict: Record<string, string>) {
  return ((key: string, opts?: Record<string, unknown>) => {
    let text = dict[key] ?? key;
    if (opts) {
      for (const [name, value] of Object.entries(opts)) {
        if (name === "count") {
          continue;
        }
        text = text.replaceAll(`{{${name}}}`, String(value));
      }
      if (opts.count != null) {
        text = text.replaceAll("{{count}}", String(opts.count));
      }
    }
    return text;
  }) as never;
}

function hand(tiles: TileCode[], extra: Partial<Hand> = {}): Hand {
  return {
    tiles,
    melds: [],
    agariIndex: tiles.length - 1,
    agari: "ron",
    dora: [],
    uradora: [],
    nukidora: 0,
    extraYakuHan: 0,
    extraDoraHan: 0,
    extraYakuman: 0,
    riichi: null,
    blessing: false,
    lastTile: false,
    kan: false,
    roundWind: "1",
    seatWind: "1",
    ...extra,
  };
}

describe("formatHandSummary", () => {
  it("localizes a normal han/fu hand", () => {
    const result = calculate(
      hand(["1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m", "2p", "3p", "4p", "5s", "5s"], {
        agari: "tsumo",
      }),
      DefaultSettings,
    );
    expect(result.agari).not.toBeNull();
    expect(result.yakuman).toBe(0);
    expect(formatHandSummary(result, tFrom(en))).toBe(
      `${result.han} han ${result.fu} fu, ${result.yaku.length} yaku`,
    );
    expect(formatHandSummary(result, tFrom(weeb))).toContain("han");
    expect(formatHandSummary(result, tFrom(weeb))).toContain("fu");
  });

  it("does not print 0 han 0 fu for yakuman", () => {
    const result = calculate(
      hand(["1m", "9m", "1p", "9p", "1s", "9s", "1z", "2z", "3z", "4z", "5z", "6z", "7z", "1m"]),
      DefaultSettings,
    );
    expect(result.yakuman).toBeGreaterThan(0);
    expect(result.agari).not.toBeNull();
    if (result.agari != null) {
      expect(result.points.total).toBe(96000);
    }
    const summary = formatHandSummary(result, tFrom(en));
    expect(summary).not.toMatch(/0 han 0 fu/);
    expect(summary).toContain("Yakuman");
    expect(formatHandSummary(result, tFrom(weeb))).not.toMatch(/0 han 0 fu/);
  });

  it("names double and multiple yakuman", () => {
    const double = formatHandSummary(
      {
        noYaku: false,
        yakuman: 2,
        han: 0,
        fu: 0,
        yaku: [{ id: "kokushi", name: () => "Kokushi", value: 2, yakuman: true }],
        name: (t) => t("common.yakuman.2"),
      },
      tFrom(en),
    );
    expect(double).toBe("Double Yakuman, 1 yaku");

    const over = formatHandSummary(
      {
        noYaku: false,
        yakuman: 7,
        han: 0,
        fu: 0,
        yaku: [],
        name: (t) => t("common.yakuman.over", { value: 7 }),
      },
      tFrom(en),
    );
    expect(over).toBe("7× Yakuman, 0 yaku");
  });

  it("shows No Yaku instead of 0 han 0 fu", () => {
    const summary = formatHandSummary(
      {
        noYaku: true,
        yakuman: 0,
        han: 0,
        fu: 30,
        yaku: [],
        name: null,
      },
      tFrom(en),
    );
    expect(summary).toBe("No Yaku");
    expect(summary).not.toMatch(/han|fu/);
  });

  it("formats a live no-yaku winning hand", () => {
    const result = calculate(
      hand(
        ["2m", "3m", "4m", "3p", "4p", "5p", "4s", "5s", "6s", "6m", "7m", "8m", "2z", "2z"],
        { seatWind: "2" },
      ),
      DefaultSettings,
    );
    expect(result.agari).not.toBeNull();
    expect(result.noYaku).toBe(true);
    expect(result.yakuman).toBe(0);
    expect(formatHandSummary(result, tFrom(en))).toBe("No Yaku");
    expect(formatHandSummary(result, tFrom(weeb))).toBe("No Yaku");
  });
});
