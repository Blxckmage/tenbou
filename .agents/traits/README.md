# Agent coding traits — Tenbou

Preference traits for agents writing or reviewing Tenbou code, created by
issue #36. A trait is a rule this repository already follows in its migrated
Effect code, written down so new code keeps following it. Read the trait for
a pattern before changing code that uses that pattern.

## How traits work here

- One trait file per adopted pattern, kebab-case named after the pattern.
- Every trait states: requirement, applies-to scope, purpose, a good
  example excerpted from this repo's code, and a bad example. Bad examples
  are **not** repo excerpts: each is labelled illustrative in its trait
  file and derived by inverting that trait's good example.
- Traits are **review-enforced documentation only**. There is no custom
  oxlint plugin. A mechanical rule may only be added later, as its own
  follow-up issue, if it is home-written here (not copied) and passes the
  same tests as the code it checks.
- A pattern becomes a trait only with **3+ real occurrences** in the counted
  scope below (the threshold issue #32 set for documenting a convention).
  Below that it is listed here as considered-not-adopted instead of being
  padded into a thin file.
- Timing: issue #36 said "later — after Effect patterns stabilise". Issue
  #32 (Adopt Effect v3 for domain + services) closed 2026-12-13, and the
  audit below finds its patterns in place in `src/data/`, so the stabilise
  condition is treated as met at the audit date.

## Provenance

Inspired by the pattern catalogue at
<https://github.com/devinjameson/effect-traits>, commit
`4ca5a38761e2dd27f37449328e104a812fb6e4cf` (HEAD metadata inspected
2026-12-23). That repository has no LICENSE file and a private package, so
this is credit for inspiration, not a copy licence — and not an invitation
to copy. No upstream file contents were read or copied for these traits:
the candidate pattern names come from issue #36 itself, and every rule and
word below is Tenbou-original. Good examples are excerpted from this repo's
code with `file:line` citations (long passages elided with `/* … */`);
bad examples are illustrative inversions labelled as such in each trait,
not repo excerpts. If upstream adds a licence later, verbatim adoption can
be revisited in a follow-up issue.

## Originality spot-check (on PR)

Issue #36 acceptance requires: no file is a verbatim or near-verbatim copy
of an effect-traits file (spot-check diff on PR). Procedure for the PR
reviewer:

1. Compare these trait files' names, headings, and structure against the
   upstream tree listing at the recorded commit (GitHub API tree metadata
   only; no upstream prose needs to be consulted to run this check).
2. Confirm each good example's citation resolves to the cited `file:line`
   in this repo, and each bad example is labelled illustrative.
3. Record the spot-check outcome in the PR. Because no upstream contents
   were fetched when writing the traits (see Provenance), the expected
   result is that no trait file reproduces upstream text or distinctive
   structure.

## Adoption audit

Counted 2026-12-23 at `29c6ecd`, non-test TypeScript under `src/data/` (the
migrated Effect layer: repository interfaces, the Dexie implementation, and
the remote Room repository).

| Pattern | Occurrences | Verdict |
| --- | ---: | --- |
| `Effect.gen` sequencing | 9 (`Effect.gen` call sites) | Adopted — [`effect-gen-sequencing.md`](effect-gen-sequencing.md) |
| Tagged errors | 5 (`Data.TaggedError` classes) | Adopted — [`tagged-errors.md`](tagged-errors.md) |
| `Option` for absence | 12 (`EffectOption.` call/type sites) | Adopted — [`option-for-absence.md`](option-for-absence.md) |
| Namespace imports | 0 (`import * as … from "effect"`; the 3 `effect` imports in scope are named imports) | Not adopted — below threshold |
| Exhaustive union dispatch | 1 (`switch` in scope: `src/data/remote.ts:262`) | Not adopted — below threshold in this layer |

Notes on the two not-adopted patterns:

- **Namespace imports.** Current practice in scope is named imports from
  `"effect"` (`src/data/interfaces.ts:1`, `src/data/remote.ts:2`,
  `src/data/dexie/db.ts:3`), not import-modules-as-namespaces. There is one
  namespace import in `src/data/` — `src/data/db.ts:1` re-exporting the
  Dexie module — which is a shim, not an Effect pattern. Revisit only if
  the style actually changes and repeats 3+ times.
- **Exhaustive union dispatch.** The one counted dispatch,
  `switch (message.t)` in `src/data/remote.ts:262`, handles each
  `ServerRoomMessage` variant explicitly with no `default`. There is no
  `default`/`never` exhaustiveness guard, so a future variant without a
  case would fall through silently: the current dispatch is explicit per
  case, not mechanically exhaustive. The same switch-on-`t` shape occurs
  in UI code outside the counted layer (e.g.
  `src/pages/Calculator.tsx:254`, `src/components/calculator/ScoreResult.tsx:127`).
  If the data layer grows more union dispatches, the code adopts an
  exhaustiveness guard, or a follow-up issue redefines the scope, this can
  be promoted to a trait then.

## Adding a trait

1. Confirm the pattern repeats 3+ times in real code; cite the sites.
2. Add one file with requirement, applies-to, purpose, a good example
   excerpted from this repo, and a bad example labelled as an illustrative
   inversion (or a real excerpt, if a genuine anti-pattern exists here).
3. Add it to the audit table above with its count.
4. Keep it review-enforced unless a follow-up issue adds a home-written,
   tested oxlint plugin for it.
