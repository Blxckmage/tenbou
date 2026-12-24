/** Manual types for the Bend 2.0.41 JS module `lib.mjs`. */

export type BendMode =
  | { $: "Yonma" }
  | { $: "Loss" }
  | { $: "Bisection" };

export type BendMaybeNat = { $: "None" } | { $: "Some"; value: number };

export type BendFlow = { $: "Flow"; paid: number; received: number };

export type BendFlows = {
  $: "Flows";
  f0: BendFlow;
  f1: BendFlow;
  f2: BendFlow;
  f3: BendFlow;
};

export type BendNats4 = {
  $: "Nats4";
  n0: number;
  n1: number;
  n2: number;
  n3: number;
};

export type BendBools4 = {
  $: "Bools4";
  b0: boolean;
  b1: boolean;
  b2: boolean;
  b3: boolean;
};

export type BendPay = {
  $: "Pay";
  total: number;
  oya_ron: number;
  ko_ron: number;
  oya_tsumo_ko: number;
  ko_tsumo_oya: number;
  ko_tsumo_ko: number;
};

export type BendOutcome = {
  $: "Outcome";
  scores: BendNats4;
  riichi: BendBools4;
  riichi_sticks: number;
  flows: BendFlows;
};

export type BendScoring = {
  bound: () => number;
  ceil100: (n: number) => number;
  pao_share: (total: number) => number;
  apply_transfer: (
    scores: BendNats4,
    riichi: BendBools4,
    sticks: number,
    repeats: number,
    bottom: number,
    mode: BendMode,
    winner: number,
    is_oya: boolean,
    pao: BendMaybeNat,
    score_riichi: boolean,
    score_repeat: boolean,
    pay: BendPay,
    agari_ron: boolean,
    dealt_in: number,
  ) => BendOutcome;
  apply_chombo: (
    scores: BendNats4,
    riichi: BendBools4,
    sticks: number,
    bottom: number,
    mode: BendMode,
    offender: number,
  ) => BendOutcome;
};

declare const api: BendScoring;
export default api;
