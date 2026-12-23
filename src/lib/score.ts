import { type Wind } from "../../shared/game";
import { type CalculatedPoints, ceil100, nextWind } from "./hand";
import { replicate } from "./util";

export type ScoreTransfer = {
  scores: readonly number[];
  riichi: readonly boolean[];
  riichiSticks: number;
  repeats: number;
  bottomWind: Wind;
  isSanma: boolean;
  winner: number;
  isOya: boolean;
  pao: number | null;
  scoreRiichiSticks: boolean;
  scoreRepeatSticks: boolean;
  points: Exclude<CalculatedPoints, { agari: null }>;
} & ({ agari: "tsumo" } | { agari: "ron"; dealtInPlayer: number });

export type ScoreTransition = {
  scores: number[];
  riichi: boolean[];
  riichiSticks: number;
};

export function applyScoreTransfer(input: ScoreTransfer): ScoreTransition {
  const {
    scores,
    riichi,
    riichiSticks,
    repeats,
    bottomWind,
    isSanma,
    winner,
    isOya,
    pao,
    scoreRiichiSticks,
    scoreRepeatSticks,
    points,
  } = input;
  const honba = isSanma ? 200 : 300;
  const playerIxes = isSanma ? [0, 1, 2] : [0, 1, 2, 3];
  const scores_ = scores.slice(0);

  scores_[winner] += points.points.total;
  if (scoreRiichiSticks && riichiSticks) {
    scores_[winner] += 1000 * riichiSticks;
  }
  if (scoreRepeatSticks) {
    scores_[winner] += repeats * honba;
  }

  if (input.agari === "ron" && points.agari === "ron") {
    if (pao == null) {
      const deltas = isOya ? points.points.oya : points.points.ko;
      scores_[input.dealtInPlayer] -= deltas.ron;
      if (scoreRepeatSticks) {
        scores_[input.dealtInPlayer] -= repeats * honba;
      }
    } else {
      const paoShare = ceil100(points.points.total / 2);
      scores_[input.dealtInPlayer] -= points.points.total - paoShare;
      scores_[pao] -= paoShare;
      if (scoreRepeatSticks) {
        scores_[input.dealtInPlayer] -= repeats * honba;
      }
    }
  } else if (input.agari === "tsumo" && points.agari === "tsumo") {
    if (pao == null) {
      for (const loser of playerIxes.filter((i) => i !== winner)) {
        const delta = isOya
          ? points.points.oya.ko
          : nextWind(bottomWind, loser, isSanma) === "1"
            ? points.points.ko.oya
            : points.points.ko.ko;
        scores_[loser] -= delta;
        if (scoreRepeatSticks) {
          scores_[loser] -= repeats * 100;
        }
      }
    } else {
      scores_[pao] -= points.points.total;
      if (scoreRepeatSticks) {
        scores_[pao] -= repeats * honba;
      }
    }
  }

  return {
    scores: scores_,
    riichiSticks: scoreRiichiSticks ? 0 : riichiSticks,
    riichi: scoreRiichiSticks
      ? replicate(false, isSanma ? 3 : 4)
      : riichi.slice(0),
  };
}

export function applyChombo(input: {
  scores: readonly number[];
  riichi: readonly boolean[];
  riichiSticks: number;
  bottomWind: Wind;
  sanma: "loss" | "bisection" | null;
  violationPlayer: number;
}): ScoreTransition {
  const { scores, riichi, riichiSticks, bottomWind, sanma, violationPlayer } =
    input;
  const isSanma = sanma != null;
  const playerIxes = isSanma ? [0, 1, 2] : [0, 1, 2, 3];
  const winDealer = sanma === "bisection" ? 6000 : 4000;
  const winNonDealer = sanma === "bisection" ? 3000 : 2000;
  const offenderIsDealer =
    nextWind(bottomWind, violationPlayer, isSanma) === "1";
  const scores_ = scores.slice(0);

  for (const i of playerIxes) {
    if (i === violationPlayer) {
      scores_[i] -= offenderIsDealer
        ? winDealer * (playerIxes.length - 1)
        : winDealer + winNonDealer * (playerIxes.length - 2);
    } else if (offenderIsDealer) {
      scores_[i] += winDealer;
    } else {
      scores_[i] +=
        nextWind(bottomWind, i, isSanma) === "1" ? winDealer : winNonDealer;
    }
    if (riichi[i]) {
      scores_[i] += 1000;
    }
  }

  return {
    scores: scores_,
    riichi: replicate(false, isSanma ? 3 : 4),
    riichiSticks: riichiSticks - riichi.filter((x) => x).length,
  };
}
