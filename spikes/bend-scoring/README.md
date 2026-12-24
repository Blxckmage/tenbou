# Bend scoring kernel spike

Go/no-go memo for an isolated Bend 2 model of Tenbou score transfers and chombo payouts. Production scoring in `src/lib/score.ts` is unchanged.

## Verdict

**no-go**

The JS kernel matches `src/lib/score.ts` on 264960 differential cases with 0 mismatches. `bend PROOF.bend --verdict` does not pass: five laws remain open, and an exhaustive unfold of `chombo_mangan` overflowed the checker stack. Adoption needs finished proofs, not another JS differential run.

## Scope

The kernel models only:

- ron / tsumo transfers, including pao splits
- riichi-stick awards and honba (`repeats`)
- chombo payouts and riichi-stick return

Hand, yaku, and fu evaluation stay in the `riichi` package. Transfers are raw-point `(paid, received)` `Nat`s. There is no `/100` scaling and no signed integer type.

Nat values accepted by the laws are bounded by `100000000`, below Bend's `2^48-1` immediate cap and below `Number.MAX_SAFE_INTEGER`.

## Toolchain

Throwaway VM install, not recorded in repo config.

| Tool | Version / result |
| --- | --- |
| Bend | `2.0.41` via `curl -fsSL https://bend-lang.com/install.sh \| sh` |
| Lean | `4.34.0` (`leanprover/lean4:v4.34.0`) |
| elan | installed with `curl https://elan.lean-lang.org/elan-init.sh -sSf \| sh -s -- -y --default-toolchain none` |
| Bun (harness) | `1.4.4` |

Lean install:

```
elan toolchain install leanprover/lean4:v4.34.0
# exit 0
lean --version
# Lean (version 4.34.0, x86_64-unknown-linux-gnu, commit 293d5d0c0c3f3dded4688b3ccd6a33939ac5102b, Release)
# exit 0
```

`--verdict` looks for Lean `4.34.0` or `$BENDTT`. Lean installed, and a tiny probe proof (`bend PROOF.bend --verdict`) printed `ALL PROOFS CHECK` with exit 0, so the Lean kernel itself is available.

## Commands

From `spikes/bend-scoring/`:

```
bend scoring.bend --check-only
# ALL PROOFS CHECK
# exit 0

bend scoring.bend -o lib.mjs
# exit 0

bend PROOF.bend
# SOME PROOFS FAIL
# Error: 5 TODOs found.
# exit 1

bend PROOF.bend --verdict
# SOME PROOFS FAIL
# Error: 5 TODOs found.
# exit 1

bun harness.mjs
# {"checked":264960,"mismatches":0}
# exit 0
```

`lib.mjs` is the Bend 2.0.41 ES module emit. It is generated, not committed: oxlint reports unused runtime helpers in that emit, and this spike cannot change root lint config. Compile it before the harness. `lib.d.ts` is a hand-written wrapper; Bend does not emit `.d.ts`.

## Laws

`LAWS.bend` states the four required properties, with explicit preconditions:

- `riichiSticks >= activeRiichi`
- distinct winner / dealt-in / pao seats when those seats apply
- Nat totals, scores, sticks, and repeats `<= 100000000`
- well-formed payment tables and `ceil100(total/2) <= total` on ron pao

Law 3 is split into clear/award claims so the checker can unfold them. Checked:

- riichi stick clear/keep parity
- award `1000 * riichiSticks` when `scoreRiichiSticks` is on, including the zero-stick case

Open (`?TODO`):

- zero-sum of transfer flows, net of stick awards
- zero-sum of chombo flows, net of stick returns
- chip conservation for transfers and chombo
- chombo payout equivalence to swapped mangan tsumo

A direct `{==}` proof of transfer zero-sum does not unfold: `mode`, `winner`, `pao`, and payment fields stay symbolic. Case-splitting `chombo_mangan` far enough to unfold both sides overflowed the checker stack.

## Differential harness

`harness.mjs` imports `lib.mjs` and `../../src/lib/score.ts`. Combinations:

- 4p, 3p `loss`, 3p `bisection`
- ron and tsumo
- pao `null` and every distinct liable seat
- all four `scoreRiichiSticks` / `scoreRepeatSticks` pairs
- odd-100 and even-100 totals
- honba `0..3`
- active riichi `0..3` with `riichiSticks = active` and `active+1`
- dealer winds for the table size
- all 6 chombo cases, every offender seat, every riichi pattern with at most 3 active flags

Result: **264960** cases, **0** mismatches.

## Friction

- Bend 2 has no `if`, cannot match a computed value, and requires binder-order matches. Scoring code is a pile of helper defs.
- Affine use means almost every reused `Nat`/`Bool`/record needs `+`.
- `where` attaches only to the last `for` binder, so law inputs are packed records.
- JS `Bool` is a host boolean. `Nat` is a host number. Constructors are `{$: "Name", ...}`. `Maybe` is `{$: "None"}` / `{$: "Some", value}`.
- No compiler `.d.ts`.
- `main` that returns a value is normalized by the checker and overflowed the stack; the kernel is compiled to JS instead.
- Proofs do not reduce through symbolic `Mode`/`Nat` seats. Finite case splits make terms large enough to overflow the checker.

## Recommendation

Do not adopt Bend for the production scoring kernel on this evidence. The JS emit can mirror post-fix `score.ts`, including odd-100 ron pao and all six chombo tables. The proof gate that would justify Bend did not close: `--verdict` never reached a successful Lean recheck of this `PROOF.bend`.
