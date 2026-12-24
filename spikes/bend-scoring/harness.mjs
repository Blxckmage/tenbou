/**
 * Differential harness: Bend lib.mjs vs src/lib/score.ts
 * Run from repo root: bun spikes/bend-scoring/harness.mjs
 */
import { applyChombo, applyScoreTransfer } from "../../src/lib/score.ts";
import bend from "./lib.mjs";

const MODES = [
  { name: "4p", sanma: null, mode: { $: "Yonma" }, seats: 4, start: 25000 },
  { name: "3p-loss", sanma: "loss", mode: { $: "Loss" }, seats: 3, start: 35000 },
  {
    name: "3p-bisection",
    sanma: "bisection",
    mode: { $: "Bisection" },
    seats: 3,
    start: 35000,
  },
];

function nats4(values) {
  return {
    $: "Nats4",
    n0: values[0] ?? 0,
    n1: values[1] ?? 0,
    n2: values[2] ?? 0,
    n3: values[3] ?? 0,
  };
}

function bools4(values) {
  return {
    $: "Bools4",
    b0: Boolean(values[0]),
    b1: Boolean(values[1]),
    b2: Boolean(values[2]),
    b3: Boolean(values[3]),
  };
}

function scoresOf(nats, seats) {
  return [nats.n0, nats.n1, nats.n2, nats.n3].slice(0, seats);
}

function riichiOf(bools, seats) {
  return [bools.b0, bools.b1, bools.b2, bools.b3].slice(0, seats);
}

function payOf(points) {
  if (points.agari === "ron") {
    return {
      $: "Pay",
      total: points.points.total,
      oya_ron: points.points.oya.ron,
      ko_ron: points.points.ko.ron,
      oya_tsumo_ko: 0,
      ko_tsumo_oya: 0,
      ko_tsumo_ko: 0,
    };
  }
  return {
    $: "Pay",
    total: points.points.total,
    oya_ron: 0,
    ko_ron: 0,
    oya_tsumo_ko: points.points.oya.ko,
    ko_tsumo_oya: points.points.ko.oya,
    ko_tsumo_ko: points.points.ko.ko,
  };
}

function nextWind(bottom, seat, seats) {
  return ((bottom + seat - 1) % seats) + 1;
}

function isOya(bottom, winner, seats) {
  return nextWind(bottom, winner, seats) === 1;
}

function ronPoints(odd, oya) {
  if (oya) {
    return odd
      ? { agari: "ron", points: { total: 5800, oya: { ron: 5800 }, ko: { ron: 3900 } } }
      : { agari: "ron", points: { total: 12000, oya: { ron: 12000 }, ko: { ron: 8000 } } };
  }
  return odd
    ? { agari: "ron", points: { total: 3900, oya: { ron: 5800 }, ko: { ron: 3900 } } }
    : { agari: "ron", points: { total: 8000, oya: { ron: 12000 }, ko: { ron: 8000 } } };
}

function tsumoPoints(table, oya, odd) {
  if (table.sanma == null) {
    if (oya) {
      return odd
        ? {
            agari: "tsumo",
            points: { total: 4500, oya: { ko: 1500 }, ko: { oya: 1500, ko: 700 } },
          }
        : {
            agari: "tsumo",
            points: { total: 12000, oya: { ko: 4000 }, ko: { oya: 4000, ko: 2000 } },
          };
    }
    return odd
      ? {
          agari: "tsumo",
          points: { total: 3500, oya: { ko: 1500 }, ko: { oya: 1500, ko: 1000 } },
        }
      : {
          agari: "tsumo",
          points: { total: 8000, oya: { ko: 4000 }, ko: { oya: 4000, ko: 2000 } },
        };
  }
  if (table.sanma === "loss") {
    if (oya) {
      return odd
        ? {
            agari: "tsumo",
            points: { total: 3000, oya: { ko: 1500 }, ko: { oya: 1500, ko: 700 } },
          }
        : {
            agari: "tsumo",
            points: { total: 8000, oya: { ko: 4000 }, ko: { oya: 4000, ko: 2000 } },
          };
    }
    return odd
      ? {
          agari: "tsumo",
          points: { total: 2500, oya: { ko: 1500 }, ko: { oya: 1500, ko: 1000 } },
        }
      : {
          agari: "tsumo",
          points: { total: 6000, oya: { ko: 4000 }, ko: { oya: 4000, ko: 2000 } },
        };
  }
  if (oya) {
    return odd
      ? {
          agari: "tsumo",
          points: { total: 5000, oya: { ko: 2500 }, ko: { oya: 2500, ko: 1500 } },
        }
      : {
          agari: "tsumo",
          points: { total: 12000, oya: { ko: 6000 }, ko: { oya: 6000, ko: 3000 } },
        };
  }
  return odd
    ? {
        agari: "tsumo",
        points: { total: 4000, oya: { ko: 2500 }, ko: { oya: 2500, ko: 1500 } },
      }
    : {
        agari: "tsumo",
        points: { total: 9000, oya: { ko: 6000 }, ko: { oya: 6000, ko: 3000 } },
      };
}

function riichiPatterns(seats) {
  const patterns = [];
  const n = 1 << seats;
  for (let mask = 0; mask < n; mask++) {
    const flags = [];
    let active = 0;
    for (let i = 0; i < seats; i++) {
      const on = ((mask >> i) & 1) === 1;
      flags.push(on);
      if (on) active += 1;
    }
    if (active <= 3) patterns.push({ flags, active });
  }
  return patterns;
}

function sameList(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

let checked = 0;
let mismatches = 0;
const samples = [];

function fail(kind, detail) {
  mismatches += 1;
  if (samples.length < 12) samples.push({ kind, detail });
}

function checkTransfer(table, input, bendOut) {
  const ts = applyScoreTransfer(input);
  const scores = scoresOf(bendOut.scores, table.seats);
  const riichi = riichiOf(bendOut.riichi, table.seats);
  checked += 1;
  if (
    !sameList(ts.scores, scores) ||
    !sameList(ts.riichi, riichi) ||
    ts.riichiSticks !== bendOut.riichi_sticks
  ) {
    fail("transfer", {
      table: table.name,
      input: {
        agari: input.agari,
        winner: input.winner,
        dealtInPlayer: input.dealtInPlayer,
        pao: input.pao,
        repeats: input.repeats,
        riichiSticks: input.riichiSticks,
        scoreRiichiSticks: input.scoreRiichiSticks,
        scoreRepeatSticks: input.scoreRepeatSticks,
        bottomWind: input.bottomWind,
        total: input.points.points.total,
      },
      ts,
      bend: { scores, riichi, riichiSticks: bendOut.riichi_sticks },
    });
  }
}

function checkChombo(table, input, bendOut) {
  const ts = applyChombo(input);
  const scores = scoresOf(bendOut.scores, table.seats);
  const riichi = riichiOf(bendOut.riichi, table.seats);
  checked += 1;
  if (
    !sameList(ts.scores, scores) ||
    !sameList(ts.riichi, riichi) ||
    ts.riichiSticks !== bendOut.riichi_sticks
  ) {
    fail("chombo", {
      table: table.name,
      input: {
        violationPlayer: input.violationPlayer,
        bottomWind: input.bottomWind,
        riichi: input.riichi,
        riichiSticks: input.riichiSticks,
      },
      ts,
      bend: { scores, riichi, riichiSticks: bendOut.riichi_sticks },
    });
  }
}

for (const table of MODES) {
  const winds = table.seats;
  const startScores = Array.from({ length: table.seats }, () => table.start);
  const patterns = riichiPatterns(table.seats);

  for (let bottom = 1; bottom <= winds; bottom++) {
    for (let winner = 0; winner < table.seats; winner++) {
      const oya = isOya(bottom, winner, table.seats);
      for (const odd of [false, true]) {
        for (const scoreRiichiSticks of [false, true]) {
          for (const scoreRepeatSticks of [false, true]) {
            for (let repeats = 0; repeats <= 3; repeats++) {
              for (const { flags, active } of patterns) {
                for (const extra of [0, 1]) {
                  const riichiSticks = active + extra;
                  const scores4 = nats4(startScores);
                  const riichi4 = bools4(flags);

                  for (let dealt = 0; dealt < table.seats; dealt++) {
                    if (dealt === winner) continue;
                    const paoChoices = [null];
                    for (let p = 0; p < table.seats; p++) {
                      if (p !== winner && p !== dealt) paoChoices.push(p);
                    }
                    const points = ronPoints(odd, oya);
                    for (const pao of paoChoices) {
                      const input = {
                        scores: startScores,
                        riichi: flags,
                        riichiSticks,
                        repeats,
                        bottomWind: String(bottom),
                        isSanma: table.sanma != null,
                        winner,
                        isOya: oya,
                        pao,
                        scoreRiichiSticks,
                        scoreRepeatSticks,
                        points,
                        agari: "ron",
                        dealtInPlayer: dealt,
                      };
                      const bendOut = bend.apply_transfer(
                        scores4,
                        riichi4,
                        riichiSticks,
                        repeats,
                        bottom,
                        table.mode,
                        winner,
                        oya,
                        pao == null ? { $: "None" } : { $: "Some", value: pao },
                        scoreRiichiSticks,
                        scoreRepeatSticks,
                        payOf(points),
                        true,
                        dealt,
                      );
                      checkTransfer(table, input, bendOut);
                    }
                  }

                  const tsumoPaos = [null];
                  for (let p = 0; p < table.seats; p++) {
                    if (p !== winner) tsumoPaos.push(p);
                  }
                  const tPoints = tsumoPoints(table, oya, odd);
                  for (const pao of tsumoPaos) {
                    const input = {
                      scores: startScores,
                      riichi: flags,
                      riichiSticks,
                      repeats,
                      bottomWind: String(bottom),
                      isSanma: table.sanma != null,
                      winner,
                      isOya: oya,
                      pao,
                      scoreRiichiSticks,
                      scoreRepeatSticks,
                      points: tPoints,
                      agari: "tsumo",
                    };
                    const bendOut = bend.apply_transfer(
                      scores4,
                      riichi4,
                      riichiSticks,
                      repeats,
                      bottom,
                      table.mode,
                      winner,
                      oya,
                      pao == null ? { $: "None" } : { $: "Some", value: pao },
                      scoreRiichiSticks,
                      scoreRepeatSticks,
                      payOf(tPoints),
                      false,
                      0,
                    );
                    checkTransfer(table, input, bendOut);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  for (let bottom = 1; bottom <= winds; bottom++) {
    for (let offender = 0; offender < table.seats; offender++) {
      for (const { flags, active } of patterns) {
        for (const extra of [0, 1]) {
          const riichiSticks = active + extra;
          const input = {
            scores: startScores,
            riichi: flags,
            riichiSticks,
            bottomWind: String(bottom),
            sanma: table.sanma,
            violationPlayer: offender,
          };
          const bendOut = bend.apply_chombo(
            nats4(startScores),
            bools4(flags),
            riichiSticks,
            bottom,
            table.mode,
            offender,
          );
          checkChombo(table, input, bendOut);
        }
      }
    }
  }
}

console.log(
  JSON.stringify(
    {
      checked,
      mismatches,
      samples,
    },
    null,
    2,
  ),
);
if (mismatches !== 0) process.exit(1);
