# Laws for the isolated scoring kernel. Human-stated claims; PROOF.bend
# must fill each one. Preconditions are explicit.

import Base
import ./scoring.bend as S

def fst_nat(-P: @-n: Nat -> Type, x: Sigma<&1, &1, Nat, P>) -> Nat:
  (n, p) = x
  n

def seats_ok(+mode: S.Mode, +winner: Nat, +dealt_in: Nat, pao: Maybe<&2, Nat>, agari_ron: Bool) -> Bool:
  match pao:
    case None{}:
      match agari_ron:
        case False{}:
          Nat.is_lt(winner, S.seat_cap(mode))
        case True{}:
          Bool.and(
            Nat.is_lt(winner, S.seat_cap(mode)),
            Bool.and(Nat.is_lt(dealt_in, S.seat_cap(mode)), Nat.is_ne(winner, dealt_in))
          )
    case Some{+liable}:
      match agari_ron:
        case False{}:
          Bool.and(
            Nat.is_lt(winner, S.seat_cap(mode)),
            Bool.and(Nat.is_lt(liable, S.seat_cap(mode)), Nat.is_ne(liable, winner))
          )
        case True{}:
          Bool.and(
            Nat.is_lt(winner, S.seat_cap(mode)),
            Bool.and(
              Nat.is_lt(dealt_in, S.seat_cap(mode)),
              Bool.and(
                Nat.is_ne(winner, dealt_in),
                Bool.and(
                  Nat.is_lt(liable, S.seat_cap(mode)),
                  Bool.and(Nat.is_ne(liable, winner), Nat.is_ne(liable, dealt_in))
                )
              )
            )
          )

def nats_bounded(+scores: S.Nats4, +pay: S.Pay, +sticks: Nat, +repeats: Nat) -> Bool:
  +b = S.bound()
  Bool.and(
    Nat.is_le(S.nat_at(scores, 0n), b),
    Bool.and(
      Nat.is_le(S.nat_at(scores, 1n), b),
      Bool.and(
        Nat.is_le(S.nat_at(scores, 2n), b),
        Bool.and(
          Nat.is_le(S.nat_at(scores, 3n), b),
          Bool.and(
            Nat.is_le(S.pay_total(pay), b),
            Bool.and(Nat.is_le(sticks, b), Nat.is_le(repeats, b))
          )
        )
      )
    )
  )

def wind_ok(+mode: S.Mode, +bottom: Nat) -> Bool:
  Bool.and(Nat.is_le(1n, bottom), Nat.is_le(bottom, S.seat_cap(mode)))

def sticks_ok(+sticks: Nat, +riichi: S.Bools4, +mode: S.Mode) -> Bool:
  Nat.is_le(S.active_riichi(riichi, mode), sticks)

def pay_ok(+pay: S.Pay, is_oya: Bool, agari_ron: Bool, mode: S.Mode) -> Bool:
  match pay:
    case S.Pay{total, oya_ron, ko_ron, oya_tsumo_ko, ko_tsumo_oya, ko_tsumo_ko}:
      match is_oya:
        case True{}:
          match agari_ron:
            case True{}:
              Nat.is_eq(total, oya_ron)
            case False{}:
              match mode:
                case S.Yonma{}:
                  Nat.is_eq(total, Nat.mul(3n, oya_tsumo_ko))
                case S.Loss{}:
                  Nat.is_eq(total, Nat.mul(2n, oya_tsumo_ko))
                case S.Bisection{}:
                  Nat.is_eq(total, Nat.mul(2n, oya_tsumo_ko))
        case False{}:
          match agari_ron:
            case True{}:
              Nat.is_eq(total, ko_ron)
            case False{}:
              match mode:
                case S.Yonma{}:
                  Nat.is_eq(total, Nat.add(ko_tsumo_oya, Nat.mul(2n, ko_tsumo_ko)))
                case S.Loss{}:
                  Nat.is_eq(total, Nat.add(ko_tsumo_oya, ko_tsumo_ko))
                case S.Bisection{}:
                  Nat.is_eq(total, Nat.add(ko_tsumo_oya, ko_tsumo_ko))

def pao_split_ok(+pay: S.Pay, pao: Maybe<&2, Nat>, agari_ron: Bool) -> Bool:
  match pao:
    case None{}:
      True{}
    case Some{liable}:
      match agari_ron:
        case False{}:
          True{}
        case True{}:
          Nat.is_le(S.pao_share(S.pay_total(pay)), S.pay_total(pay))

def scores_cover(+scores: S.Nats4, +flows: S.Flows) -> Bool:
  Bool.and(
    Nat.is_le(S.paid_of(S.flow_at(flows, 0n)), Nat.add(S.nat_at(scores, 0n), S.received_of(S.flow_at(flows, 0n)))),
    Bool.and(
      Nat.is_le(S.paid_of(S.flow_at(flows, 1n)), Nat.add(S.nat_at(scores, 1n), S.received_of(S.flow_at(flows, 1n)))),
      Bool.and(
        Nat.is_le(S.paid_of(S.flow_at(flows, 2n)), Nat.add(S.nat_at(scores, 2n), S.received_of(S.flow_at(flows, 2n)))),
        Nat.is_le(S.paid_of(S.flow_at(flows, 3n)), Nat.add(S.nat_at(scores, 3n), S.received_of(S.flow_at(flows, 3n))))
      )
    )
  )

def transfer_pre(
  +scores: S.Nats4,
  +riichi: S.Bools4,
  +sticks: Nat,
  +repeats: Nat,
  +bottom: Nat,
  +mode: S.Mode,
  +winner: Nat,
  +is_oya: Bool,
  +pao: Maybe<&2, Nat>,
  +score_riichi: Bool,
  +score_repeat: Bool,
  +pay: S.Pay,
  +agari_ron: Bool,
  +dealt_in: Nat
) -> Bool:
  Bool.and(
    seats_ok(mode, winner, dealt_in, pao, agari_ron),
    Bool.and(
      nats_bounded(scores, pay, sticks, repeats),
      Bool.and(
        wind_ok(mode, bottom),
        Bool.and(
          sticks_ok(sticks, riichi, mode),
          Bool.and(
            pay_ok(pay, is_oya, agari_ron, mode),
            pao_split_ok(pay, pao, agari_ron)
          )
        )
      )
    )
  )

def chombo_pre(
  +scores: S.Nats4,
  +riichi: S.Bools4,
  +sticks: Nat,
  +bottom: Nat,
  +mode: S.Mode,
  +offender: Nat
) -> Bool:
  Bool.and(
    Nat.is_lt(offender, S.seat_cap(mode)),
    Bool.and(
      wind_ok(mode, bottom),
      Bool.and(
        sticks_ok(sticks, riichi, mode),
        Bool.and(
          Nat.is_le(S.nat_at(scores, 0n), S.bound()),
          Bool.and(
            Nat.is_le(S.nat_at(scores, 1n), S.bound()),
            Bool.and(
              Nat.is_le(S.nat_at(scores, 2n), S.bound()),
              Nat.is_le(S.nat_at(scores, 3n), S.bound())
            )
          )
        )
      )
    )
  )

def stick_award(+score_riichi: Bool, +sticks: Nat) -> Nat:
  S.award_sticks(score_riichi, sticks)

def swap_flow(flow: S.Flow) -> S.Flow:
  match flow:
    case S.Flow{paid, received}:
      S.Flow{received, paid}

def swap_flows(flows: S.Flows) -> S.Flows:
  match flows:
    case S.Flows{f0, f1, f2, f3}:
      S.Flows{swap_flow(f0), swap_flow(f1), swap_flow(f2), swap_flow(f3)}

def outcome_flows(out: S.Outcome) -> S.Flows:
  match out:
    case S.Outcome{scores, riichi, riichi_sticks, flows}:
      flows

def outcome_scores(out: S.Outcome) -> S.Nats4:
  match out:
    case S.Outcome{scores, riichi, riichi_sticks, flows}:
      scores

def outcome_riichi(out: S.Outcome) -> S.Bools4:
  match out:
    case S.Outcome{scores, riichi, riichi_sticks, flows}:
      riichi

def outcome_sticks(out: S.Outcome) -> Nat:
  match out:
    case S.Outcome{scores, riichi, riichi_sticks, flows}:
      riichi_sticks

def winner_received(out: S.Outcome, winner: Nat) -> Nat:
  S.received_of(S.flow_at(outcome_flows(out), winner))

type TransferIn is Data:
  TransferIn{
    scores: S.Nats4,
    riichi: S.Bools4,
    sticks: Nat,
    repeats: Nat,
    bottom: Nat,
    mode: S.Mode,
    winner: Nat,
    is_oya: Bool,
    pao: Maybe<&2, Nat>,
    score_riichi: Bool,
    score_repeat: Bool,
    pay: S.Pay,
    agari_ron: Bool,
    dealt_in: Nat
  }

type ChomboIn is Data:
  ChomboIn{
    scores: S.Nats4,
    riichi: S.Bools4,
    sticks: Nat,
    bottom: Nat,
    mode: S.Mode,
    offender: Nat
  }

type ManganIn is Data:
  ManganIn{mode: S.Mode, bottom: Nat, offender: Nat}

def transfer_in_pre(+inp: TransferIn) -> Bool:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      transfer_pre(scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in)

def transfer_in_cover(+inp: TransferIn) -> Bool:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      Bool.and(
        transfer_pre(scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in),
        scores_cover(scores, outcome_flows(S.apply_transfer(scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in)))
      )

def chombo_in_pre(+inp: ChomboIn) -> Bool:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      chombo_pre(scores, riichi, sticks, bottom, mode, offender)

def chombo_in_cover(+inp: ChomboIn) -> Bool:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      Bool.and(
        chombo_pre(scores, riichi, sticks, bottom, mode, offender),
        scores_cover(scores, outcome_flows(S.apply_chombo(scores, riichi, sticks, bottom, mode, offender)))
      )

def mangan_in_pre(+inp: ManganIn) -> Bool:
  match inp:
    case ManganIn{mode, bottom, offender}:
      Bool.and(Nat.is_lt(offender, S.seat_cap(mode)), wind_ok(mode, bottom))

def tin(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> TransferIn:
  (inp, p) = x
  inp

def tin_cover(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_cover(inp) == True{} : Bool}>) -> TransferIn:
  (inp, p) = x
  inp

def cin(x: Sigma<&1, &1, ChomboIn, inp => {chombo_in_pre(inp) == True{} : Bool}>) -> ChomboIn:
  (inp, p) = x
  inp

def cin_cover(x: Sigma<&1, &1, ChomboIn, inp => {chombo_in_cover(inp) == True{} : Bool}>) -> ChomboIn:
  (inp, p) = x
  inp

def minp(x: Sigma<&1, &1, ManganIn, inp => {mangan_in_pre(inp) == True{} : Bool}>) -> ManganIn:
  (inp, p) = x
  inp

def run_transfer(+inp: TransferIn) -> S.Outcome:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      S.apply_transfer(scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in)

def run_transfer_flag(+inp: TransferIn, flag: Bool) -> S.Outcome:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      S.apply_transfer(scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, flag, score_repeat, pay, agari_ron, dealt_in)

def run_chombo(+inp: ChomboIn) -> S.Outcome:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      S.apply_chombo(scores, riichi, sticks, bottom, mode, offender)

def transfer_sticks(+inp: TransferIn) -> Nat:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      sticks

def transfer_score_riichi(+inp: TransferIn) -> Bool:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      score_riichi

def transfer_winner(+inp: TransferIn) -> Nat:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      winner

def transfer_pay(+inp: TransferIn) -> S.Pay:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      pay

def transfer_repeat_flag(+inp: TransferIn) -> Bool:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      score_repeat

def transfer_repeats(+inp: TransferIn) -> Nat:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      repeats

def transfer_mode(+inp: TransferIn) -> S.Mode:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      mode

def transfer_riichi(+inp: TransferIn) -> S.Bools4:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      riichi

def transfer_scores(+inp: TransferIn) -> S.Nats4:
  match inp:
    case TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      scores

def chombo_riichi(+inp: ChomboIn) -> S.Bools4:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      riichi

def chombo_mode(+inp: ChomboIn) -> S.Mode:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      mode

def chombo_sticks(+inp: ChomboIn) -> Nat:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      sticks

def chombo_scores(+inp: ChomboIn) -> S.Nats4:
  match inp:
    case ChomboIn{scores, riichi, sticks, bottom, mode, offender}:
      scores

def mangan_mode(+inp: ManganIn) -> S.Mode:
  match inp:
    case ManganIn{mode, bottom, offender}:
      mode

def mangan_bottom(+inp: ManganIn) -> Nat:
  match inp:
    case ManganIn{mode, bottom, offender}:
      bottom

def mangan_offender(+inp: ManganIn) -> Nat:
  match inp:
    case ManganIn{mode, bottom, offender}:
      offender

def claim_zero_sum_transfer(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {S.sum_received(outcome_flows(run_transfer(inp))) == Nat.add(S.sum_paid(outcome_flows(run_transfer(inp))), stick_award(transfer_score_riichi(inp), transfer_sticks(inp))) : Nat}

def claim_zero_sum_chombo(x: Sigma<&1, &1, ChomboIn, inp => {chombo_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = cin(x)
  {S.sum_received(outcome_flows(run_chombo(inp))) == Nat.add(S.sum_paid(outcome_flows(run_chombo(inp))), S.stick_points(S.active_riichi(chombo_riichi(inp), chombo_mode(inp)))) : Nat}

def claim_conserve_transfer(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_cover(inp) == True{} : Bool}>) -> Type:
  +inp = tin_cover(x)
  {S.chips(outcome_scores(run_transfer(inp)), outcome_sticks(run_transfer(inp))) == S.chips(transfer_scores(inp), transfer_sticks(inp)) : Nat}

def claim_conserve_chombo(x: Sigma<&1, &1, ChomboIn, inp => {chombo_in_cover(inp) == True{} : Bool}>) -> Type:
  +inp = cin_cover(x)
  {S.chips(outcome_scores(run_chombo(inp)), outcome_sticks(run_chombo(inp))) == S.chips(chombo_scores(inp), chombo_sticks(inp)) : Nat}

def claim_parity_on(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {outcome_sticks(run_transfer_flag(inp, True{})) == 0n : Nat}

def claim_parity_off(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {outcome_sticks(run_transfer_flag(inp, False{})) == transfer_sticks(inp) : Nat}

def claim_clear_on(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {outcome_riichi(run_transfer_flag(inp, True{})) == S.clear_riichi(transfer_mode(inp)) : S.Bools4}

def claim_clear_off(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {outcome_riichi(run_transfer_flag(inp, False{})) == transfer_riichi(inp) : S.Bools4}

def claim_award_on(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {S.award_sticks(True{}, transfer_sticks(inp)) == S.if_nat(Nat.is_eq(transfer_sticks(inp), 0n), 0n, S.stick_points(transfer_sticks(inp))) : Nat}

def claim_award_off(x: Sigma<&1, &1, TransferIn, inp => {transfer_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = tin(x)
  {S.award_sticks(False{}, transfer_sticks(inp)) == 0n : Nat}

def claim_chombo_mangan(x: Sigma<&1, &1, ManganIn, inp => {mangan_in_pre(inp) == True{} : Bool}>) -> Type:
  +inp = minp(x)
  {S.chombo_payout_flows(mangan_mode(inp), mangan_bottom(inp), mangan_offender(inp)) == swap_flows(S.mangan_tsumo_flows(mangan_mode(inp), mangan_bottom(inp), mangan_offender(inp))) : S.Flows}

# LAW 1: zero-sum of raw-point transfers, net of riichi-stick awards
# and chombo stick returns.
law zero_sum_transfer:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_zero_sum_transfer(inp)

law zero_sum_chombo:
  for inp: ChomboIn where {chombo_in_pre(inp) == True{} : Bool}
  claim_zero_sum_chombo(inp)

# LAW 2: total chips, including 1000 per table riichi stick, are conserved.
law conserve_transfer:
  for inp: TransferIn where {transfer_in_cover(inp) == True{} : Bool}
  claim_conserve_transfer(inp)

law conserve_chombo:
  for inp: ChomboIn where {chombo_in_cover(inp) == True{} : Bool}
  claim_conserve_chombo(inp)

# LAW 3: award/clear parity on scoreRiichiSticks.
law riichi_parity_on:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_parity_on(inp)

law riichi_parity_off:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_parity_off(inp)

law riichi_clear_on:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_clear_on(inp)

law riichi_clear_off:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_clear_off(inp)

law riichi_award_on:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_award_on(inp)

law riichi_award_off:
  for inp: TransferIn where {transfer_in_pre(inp) == True{} : Bool}
  claim_award_off(inp)

# LAW 4: chombo payouts equal the swap of a standard mangan tsumo by
# the offender, across all 6 dealer/ko and yonma/sanma cases.
law chombo_mangan:
  for inp: ManganIn where {mangan_in_pre(inp) == True{} : Bool}
  claim_chombo_mangan(inp)
