# Isolated scoring kernel for Tenbou score transfers and chombo.
# Hand/yaku/fu evaluation stays in the riichi package; this file only
# moves raw points. Transfers are paired (paid, received) Nats.

import Base

# Inclusive upper bound for every Nat the kernel accepts. Well below
# Bend's 2^48-1 immediate Nat cap and JS Number.MAX_SAFE_INTEGER.
def bound() -> Nat:
  100000000n

type Mode is Data:
  Yonma{}
  Loss{}
  Bisection{}

type Flow is Data:
  Flow{paid: Nat, received: Nat}

type Flows is Data:
  Flows{f0: Flow, f1: Flow, f2: Flow, f3: Flow}

type Nats4 is Data:
  Nats4{n0: Nat, n1: Nat, n2: Nat, n3: Nat}

type Bools4 is Data:
  Bools4{b0: Bool, b1: Bool, b2: Bool, b3: Bool}

type Pay is Data:
  Pay{
    total: Nat,
    oya_ron: Nat,
    ko_ron: Nat,
    oya_tsumo_ko: Nat,
    ko_tsumo_oya: Nat,
    ko_tsumo_ko: Nat
  }

type Outcome is Data:
  Outcome{
    scores: Nats4,
    riichi: Bools4,
    riichi_sticks: Nat,
    flows: Flows
  }

def if_nat(+c: Bool, t: Nat, f: Nat) -> Nat:
  match c:
    case True{}:
      t
    case False{}:
      f

def if_flow(+c: Bool, t: Flow, f: Flow) -> Flow:
  match c:
    case True{}:
      t
    case False{}:
      f

def if_flows(+c: Bool, t: Flows, f: Flows) -> Flows:
  match c:
    case True{}:
      t
    case False{}:
      f

def if_bools(+c: Bool, t: Bools4, f: Bools4) -> Bools4:
  match c:
    case True{}:
      t
    case False{}:
      f

def is_sanma(mode: Mode) -> Bool:
  match mode:
    case Yonma{}:
      False{}
    case Loss{}:
      True{}
    case Bisection{}:
      True{}

def honba_unit(mode: Mode) -> Nat:
  match mode:
    case Yonma{}:
      300n
    case Loss{}:
      200n
    case Bisection{}:
      200n

def seat_cap(mode: Mode) -> Nat:
  match mode:
    case Yonma{}:
      4n
    case Loss{}:
      3n
    case Bisection{}:
      3n

def win_dealer(mode: Mode) -> Nat:
  match mode:
    case Yonma{}:
      4000n
    case Loss{}:
      4000n
    case Bisection{}:
      6000n

def win_non_dealer(mode: Mode) -> Nat:
  match mode:
    case Yonma{}:
      2000n
    case Loss{}:
      2000n
    case Bisection{}:
      3000n

def ceil100(+n: Nat) -> Nat:
  if_nat(
    Nat.is_eq(Nat.mod(n, 100n), 0n),
    n,
    Nat.mul(Nat.add(Nat.div(n, 100n), 1n), 100n)
  )

def pao_share(+total: Nat) -> Nat:
  ceil100(Nat.div(total, 2n))

def stick_points(sticks: Nat) -> Nat:
  Nat.mul(sticks, 1000n)

def when_nat(+flag: Bool, n: Nat) -> Nat:
  if_nat(flag, n, 0n)

def seat_wind(+bottom: Nat, +seat: Nat, +sanma: Bool) -> Nat:
  if_nat(
    sanma,
    Nat.add(Nat.mod(Nat.add(Nat.sub(bottom, 1n), seat), 3n), 1n),
    Nat.add(Nat.mod(Nat.add(Nat.sub(bottom, 1n), seat), 4n), 1n)
  )

def is_dealer(+bottom: Nat, +seat: Nat, +sanma: Bool) -> Bool:
  Nat.is_eq(seat_wind(bottom, seat, sanma), 1n)

def live_seat(+mode: Mode, +seat: Nat) -> Bool:
  Nat.is_lt(seat, seat_cap(mode))

def zero_flow() -> Flow:
  Flow{0n, 0n}

def add_paid(flow: Flow, n: Nat) -> Flow:
  match flow:
    case Flow{paid, received}:
      Flow{Nat.add(paid, n), received}

def add_received(flow: Flow, n: Nat) -> Flow:
  match flow:
    case Flow{paid, received}:
      Flow{paid, Nat.add(received, n)}

def paid_of(flow: Flow) -> Nat:
  match flow:
    case Flow{paid, received}:
      paid

def received_of(flow: Flow) -> Nat:
  match flow:
    case Flow{paid, received}:
      received

def flows_zero() -> Flows:
  Flows{zero_flow(), zero_flow(), zero_flow(), zero_flow()}

def flow_at(flows: Flows, seat: Nat) -> Flow:
  match flows:
    case Flows{f0, f1, f2, f3}:
      match seat:
        case 0n:
          f0
        case 1n:
          f1
        case 2n:
          f2
        case _:
          f3

def set_flow(flows: Flows, seat: Nat, flow: Flow) -> Flows:
  match flows:
    case Flows{f0, f1, f2, f3}:
      match seat:
        case 0n:
          Flows{flow, f1, f2, f3}
        case 1n:
          Flows{f0, flow, f2, f3}
        case 2n:
          Flows{f0, f1, flow, f3}
        case _:
          Flows{f0, f1, f2, flow}

def nat_at(xs: Nats4, seat: Nat) -> Nat:
  match xs:
    case Nats4{n0, n1, n2, n3}:
      match seat:
        case 0n:
          n0
        case 1n:
          n1
        case 2n:
          n2
        case _:
          n3

def bool_at(xs: Bools4, seat: Nat) -> Bool:
  match xs:
    case Bools4{b0, b1, b2, b3}:
      match seat:
        case 0n:
          b0
        case 1n:
          b1
        case 2n:
          b2
        case _:
          b3

def set_nat(xs: Nats4, seat: Nat, n: Nat) -> Nats4:
  match xs:
    case Nats4{n0, n1, n2, n3}:
      match seat:
        case 0n:
          Nats4{n, n1, n2, n3}
        case 1n:
          Nats4{n0, n, n2, n3}
        case 2n:
          Nats4{n0, n1, n, n3}
        case _:
          Nats4{n0, n1, n2, n}

def clear_riichi(mode: Mode) -> Bools4:
  match mode:
    case Yonma{}:
      Bools4{False{}, False{}, False{}, False{}}
    case Loss{}:
      Bools4{False{}, False{}, False{}, False{}}
    case Bisection{}:
      Bools4{False{}, False{}, False{}, False{}}

def count_riichi_seat(+riichi: Bools4, +mode: Mode, +seat: Nat) -> Nat:
  if_nat(
    live_seat(mode, seat),
    if_nat(bool_at(riichi, seat), 1n, 0n),
    0n
  )

def active_riichi(+riichi: Bools4, +mode: Mode) -> Nat:
  Nat.add(
    Nat.add(count_riichi_seat(riichi, mode, 0n), count_riichi_seat(riichi, mode, 1n)),
    Nat.add(count_riichi_seat(riichi, mode, 2n), count_riichi_seat(riichi, mode, 3n))
  )

def apply_flow_score(+score: Nat, flow: Flow) -> Nat:
  match flow:
    case Flow{paid, received}:
      Nat.sub(Nat.add(score, received), paid)

def apply_flows_from(+scores: Nats4, +flows: Flows, seat: Nat) -> Nats4:
  match seat:
    case 0n:
      set_nat(scores, 0n, apply_flow_score(nat_at(scores, 0n), flow_at(flows, 0n)))
    case 1n++p:
      set_nat(
        apply_flows_from(scores, flows, p),
        1n+p,
        apply_flow_score(nat_at(scores, 1n+p), flow_at(flows, 1n+p))
      )

def apply_flows(+scores: Nats4, +flows: Flows) -> Nats4:
  apply_flows_from(scores, flows, 3n)

def sum_paid_from(+flows: Flows, seat: Nat) -> Nat:
  match seat:
    case 0n:
      paid_of(flow_at(flows, 0n))
    case 1n++p:
      Nat.add(sum_paid_from(flows, p), paid_of(flow_at(flows, 1n+p)))

def sum_received_from(+flows: Flows, seat: Nat) -> Nat:
  match seat:
    case 0n:
      received_of(flow_at(flows, 0n))
    case 1n++p:
      Nat.add(sum_received_from(flows, p), received_of(flow_at(flows, 1n+p)))

def sum_paid(+flows: Flows) -> Nat:
  sum_paid_from(flows, 3n)

def sum_received(+flows: Flows) -> Nat:
  sum_received_from(flows, 3n)

def sum_scores_from(+scores: Nats4, seat: Nat) -> Nat:
  match seat:
    case 0n:
      nat_at(scores, 0n)
    case 1n++p:
      Nat.add(sum_scores_from(scores, p), nat_at(scores, 1n+p))

def sum_scores(+scores: Nats4) -> Nat:
  sum_scores_from(scores, 3n)

def chips(+scores: Nats4, sticks: Nat) -> Nat:
  Nat.add(sum_scores(scores), stick_points(sticks))

def pay_total(pay: Pay) -> Nat:
  match pay:
    case Pay{total, oya_ron, ko_ron, oya_tsumo_ko, ko_tsumo_oya, ko_tsumo_ko}:
      total

def ron_pay(+pay: Pay, +is_oya: Bool) -> Nat:
  match pay:
    case Pay{total, oya_ron, ko_ron, oya_tsumo_ko, ko_tsumo_oya, ko_tsumo_ko}:
      if_nat(is_oya, oya_ron, ko_ron)

def tsumo_pay_one(
  +pay: Pay,
  +is_oya: Bool,
  +bottom: Nat,
  +mode: Mode,
  +seat: Nat
) -> Nat:
  match pay:
    case Pay{total, oya_ron, ko_ron, oya_tsumo_ko, ko_tsumo_oya, ko_tsumo_ko}:
      if_nat(
        is_oya,
        oya_tsumo_ko,
        if_nat(is_dealer(bottom, seat, is_sanma(mode)), ko_tsumo_oya, ko_tsumo_ko)
      )

def award_sticks(+score_riichi: Bool, +sticks: Nat) -> Nat:
  if_nat(
    score_riichi,
    if_nat(Nat.is_eq(sticks, 0n), 0n, stick_points(sticks)),
    0n
  )

def award_honba(+score_repeat: Bool, +repeats: Nat, +mode: Mode) -> Nat:
  when_nat(score_repeat, Nat.mul(repeats, honba_unit(mode)))

def tsumo_honba_each(+score_repeat: Bool, +repeats: Nat) -> Nat:
  when_nat(score_repeat, Nat.mul(repeats, 100n))

def pay_seat(+flows: Flows, +seat: Nat, n: Nat) -> Flows:
  set_flow(flows, seat, add_paid(flow_at(flows, seat), n))

def receive_seat(+flows: Flows, +seat: Nat, n: Nat) -> Flows:
  set_flow(flows, seat, add_received(flow_at(flows, seat), n))

def pay_tsumo_loser(
  +flows: Flows,
  +pay: Pay,
  +is_oya: Bool,
  +bottom: Nat,
  +mode: Mode,
  +winner: Nat,
  +score_repeat: Bool,
  +repeats: Nat,
  +seat: Nat
) -> Flows:
  if_flows(
    live_seat(mode, seat),
    if_flows(
      Nat.is_eq(seat, winner),
      flows,
      pay_seat(
        flows,
        seat,
        Nat.add(
          tsumo_pay_one(pay, is_oya, bottom, mode, seat),
          tsumo_honba_each(score_repeat, repeats)
        )
      )
    ),
    flows
  )

def pay_tsumo_all(
  +flows: Flows,
  +pay: Pay,
  +is_oya: Bool,
  +bottom: Nat,
  +mode: Mode,
  +winner: Nat,
  +score_repeat: Bool,
  +repeats: Nat
) -> Flows:
  pay_tsumo_loser(
    pay_tsumo_loser(
      pay_tsumo_loser(
        pay_tsumo_loser(
          flows, pay, is_oya, bottom, mode, winner, score_repeat, repeats, 0n
        ),
        pay, is_oya, bottom, mode, winner, score_repeat, repeats, 1n
      ),
      pay, is_oya, bottom, mode, winner, score_repeat, repeats, 2n
    ),
    pay, is_oya, bottom, mode, winner, score_repeat, repeats, 3n
  )

def ron_flows(
  +flows: Flows,
  +pay: Pay,
  +is_oya: Bool,
  +score_repeat: Bool,
  +repeats: Nat,
  +mode: Mode,
  +dealt_in: Nat,
  pao: Maybe<&2, Nat>
) -> Flows:
  match pao:
    case None{}:
      pay_seat(
        flows,
        dealt_in,
        Nat.add(ron_pay(pay, is_oya), award_honba(score_repeat, repeats, mode))
      )
    case Some{liable}:
      +share = pao_share(pay_total(pay))
      pay_seat(
        pay_seat(
          flows,
          dealt_in,
          Nat.add(
            Nat.sub(pay_total(pay), share),
            award_honba(score_repeat, repeats, mode)
          )
        ),
        liable,
        share
      )

def tsumo_flows(
  +flows: Flows,
  +pay: Pay,
  +is_oya: Bool,
  +bottom: Nat,
  +mode: Mode,
  +winner: Nat,
  +score_repeat: Bool,
  +repeats: Nat,
  pao: Maybe<&2, Nat>
) -> Flows:
  match pao:
    case None{}:
      pay_tsumo_all(flows, pay, is_oya, bottom, mode, winner, score_repeat, repeats)
    case Some{liable}:
      pay_seat(
        flows,
        liable,
        Nat.add(pay_total(pay), award_honba(score_repeat, repeats, mode))
      )

def transfer_flows(
  +mode: Mode,
  +bottom: Nat,
  +winner: Nat,
  +is_oya: Bool,
  +pay: Pay,
  +score_riichi: Bool,
  +score_repeat: Bool,
  +sticks: Nat,
  +repeats: Nat,
  +agari_ron: Bool,
  +dealt_in: Nat,
  pao: Maybe<&2, Nat>
) -> Flows:
  match agari_ron:
    case True{}:
      ron_flows(
        receive_seat(
          flows_zero(),
          winner,
          Nat.add(
            pay_total(pay),
            Nat.add(award_sticks(score_riichi, sticks), award_honba(score_repeat, repeats, mode))
          )
        ),
        pay, is_oya, score_repeat, repeats, mode, dealt_in, pao
      )
    case False{}:
      tsumo_flows(
        receive_seat(
          flows_zero(),
          winner,
          Nat.add(
            pay_total(pay),
            Nat.add(award_sticks(score_riichi, sticks), award_honba(score_repeat, repeats, mode))
          )
        ),
        pay, is_oya, bottom, mode, winner, score_repeat, repeats, pao
      )

def after_riichi(+score_riichi: Bool, +mode: Mode, riichi: Bools4) -> Bools4:
  if_bools(score_riichi, clear_riichi(mode), riichi)

def after_sticks(+score_riichi: Bool, sticks: Nat) -> Nat:
  if_nat(score_riichi, 0n, sticks)

def apply_transfer(
  +scores: Nats4,
  +riichi: Bools4,
  +sticks: Nat,
  +repeats: Nat,
  +bottom: Nat,
  +mode: Mode,
  +winner: Nat,
  +is_oya: Bool,
  pao: Maybe<&2, Nat>,
  +score_riichi: Bool,
  +score_repeat: Bool,
  +pay: Pay,
  +agari_ron: Bool,
  +dealt_in: Nat
) -> Outcome:
  +flows = transfer_flows(
    mode, bottom, winner, is_oya, pay, score_riichi, score_repeat,
    sticks, repeats, agari_ron, dealt_in, pao
  )
  Outcome{
    apply_flows(scores, flows),
    after_riichi(score_riichi, mode, riichi),
    after_sticks(score_riichi, sticks),
    flows
  }

def chombo_delta(
  +mode: Mode,
  +bottom: Nat,
  +offender: Nat,
  +seat: Nat
) -> Flow:
  if_flow(
    live_seat(mode, seat),
    if_flow(
      is_dealer(bottom, offender, is_sanma(mode)),
      if_flow(
        Nat.is_eq(seat, offender),
        Flow{Nat.mul(win_dealer(mode), Nat.sub(seat_cap(mode), 1n)), 0n},
        Flow{0n, win_dealer(mode)}
      ),
      if_flow(
        Nat.is_eq(seat, offender),
        Flow{
          Nat.add(
            win_dealer(mode),
            Nat.mul(win_non_dealer(mode), Nat.sub(seat_cap(mode), 2n))
          ),
          0n
        },
        if_flow(
          is_dealer(bottom, seat, is_sanma(mode)),
          Flow{0n, win_dealer(mode)},
          Flow{0n, win_non_dealer(mode)}
        )
      )
    ),
    zero_flow()
  )

def chombo_seat_flow(
  +mode: Mode,
  +bottom: Nat,
  +offender: Nat,
  +riichi: Bools4,
  +seat: Nat
) -> Flow:
  +base = chombo_delta(mode, bottom, offender, seat)
  if_flow(
    Bool.and(live_seat(mode, seat), bool_at(riichi, seat)),
    add_received(base, 1000n),
    base
  )

def chombo_flows_from(
  seat: Nat,
  +mode: Mode,
  +bottom: Nat,
  +offender: Nat,
  +riichi: Bools4,
  flows: Flows
) -> Flows:
  match seat:
    case 0n:
      set_flow(flows, 0n, chombo_seat_flow(mode, bottom, offender, riichi, 0n))
    case 1n++p:
      chombo_flows_from(
        p,
        mode, bottom, offender, riichi,
        set_flow(flows, 1n+p, chombo_seat_flow(mode, bottom, offender, riichi, 1n+p))
      )

def chombo_flows(+mode: Mode, +bottom: Nat, +offender: Nat, +riichi: Bools4) -> Flows:
  chombo_flows_from(3n, mode, bottom, offender, riichi, flows_zero())

def apply_chombo(
  +scores: Nats4,
  +riichi: Bools4,
  +sticks: Nat,
  +bottom: Nat,
  +mode: Mode,
  +offender: Nat
) -> Outcome:
  +flows = chombo_flows(mode, bottom, offender, riichi)
  Outcome{
    apply_flows(scores, flows),
    clear_riichi(mode),
    Nat.sub(sticks, active_riichi(riichi, mode)),
    flows
  }

def mangan_pay(mode: Mode) -> Pay:
  match mode:
    case Yonma{}:
      Pay{8000n, 8000n, 8000n, 4000n, 4000n, 2000n}
    case Loss{}:
      Pay{6000n, 8000n, 8000n, 4000n, 4000n, 2000n}
    case Bisection{}:
      Pay{9000n, 12000n, 8000n, 6000n, 6000n, 3000n}

def mangan_oya_pay(mode: Mode) -> Pay:
  match mode:
    case Yonma{}:
      Pay{12000n, 12000n, 8000n, 4000n, 4000n, 2000n}
    case Loss{}:
      Pay{8000n, 12000n, 8000n, 4000n, 4000n, 2000n}
    case Bisection{}:
      Pay{12000n, 12000n, 8000n, 6000n, 6000n, 3000n}

def mangan_tsumo_flows(+mode: Mode, +bottom: Nat, +winner: Nat) -> Flows:
  if_flows(
    is_dealer(bottom, winner, is_sanma(mode)),
    transfer_flows(
      mode, bottom, winner, True{}, mangan_oya_pay(mode),
      False{}, False{}, 0n, 0n, False{}, 0n, None{}
    ),
    transfer_flows(
      mode, bottom, winner, False{}, mangan_pay(mode),
      False{}, False{}, 0n, 0n, False{}, 0n, None{}
    )
  )

def chombo_payout_flows(+mode: Mode, +bottom: Nat, +offender: Nat) -> Flows:
  chombo_flows(mode, bottom, offender, Bools4{False{}, False{}, False{}, False{}})

def main() -> IO(Unit):
  do IO<Unit>:
    IO.print("scoring kernel")
