# Trait: expected absence is `Option`, not failure and not `null`

## Requirement

A missing value that is a normal outcome — no stored Game yet, no
settings row — is represented as `Option`, never as a failure in the
error channel, a thrown error, or a bare `null`/`undefined` at an async
boundary.

This repo has two `Option`s, each in its own layer, and the trait is
knowing which one a signature uses:

- **Async Effect boundary:** repository getters return
  `Effect.Effect<EffectOption.Option<T>, E>` — Effect's `Option`
  (imported as `EffectOption` where the local type is also in scope), so
  "missing" stays distinct from "failed".
- **Synchronous local state:** hooks and in-memory snapshots use the
  local `Option<T>` from `src/lib/option.ts` (`some`/`none`), with hook
  returns keeping their established `Option<T> | null` outer shape.

Convert between the two exactly once, at the boundary that changes
layers. Do not leak the local `Option` into an async signature, or
Effect's `Option` into a hook return.

## Applies-to

Repository contracts and implementations in `src/data/`
(`src/data/interfaces.ts`, `src/data/dexie/db.ts`,
`src/data/remote.ts`), and consumers of their getters.

## Purpose

Three different situations must stay tellable apart: the value is
**absent** (nothing stored — `none`), the operation **failed** (tagged
error, see `tagged-errors.md`), and the value **has not arrived yet**
(a subscription still waiting). Collapsing absence into failure makes
a first-run empty repository look broken; collapsing it into `null`
pushes null-checks into every caller.

## Good example

The contract states the rule directly (`src/data/interfaces.ts:14`):
"A missing Game/Settings is not a failure: async getters return Effect's
Option for it. … Hooks keep the local Option type above; only async
methods use Effect."

The implementation matches: the Dexie getter returns absence, not an
error, when the table is empty (`src/data/dexie/db.ts:255`):

```ts
getGame: (id) =>
  Effect.gen(function* () {
    yield* migrated();
    const games = yield* storage(() =>
      db.games.where("id").equals(id).toArray(),
    );
    if (!games.length) {
      return EffectOption.none<Game>();
    }
    const [game] = games;
    return EffectOption.some(toGame(game));
  }),
```

And the remote repository converts its local snapshot `Option` to
Effect's at its async boundary, once (`src/data/remote.ts:550`):

```ts
const toEffectOption = <A>(option: Option<A>) =>
  option.ok ? EffectOption.some(option.value) : EffectOption.none();
```

## Bad example

Do not model absence as failure, or smuggle `null` across the async
boundary (illustrative anti-patterns):

```ts
// BAD: a missing row is reported as a storage failure, so the caller
// cannot distinguish "nothing saved yet" from "storage is broken".
getGame: (id) =>
  Effect.gen(function* () {
    const game = yield* storage(() => db.games.get(id));
    if (game == null) return yield* Effect.fail(new StorageError({ cause: "missing" }));
    return game;
  }),

// BAD: null at an Effect boundary — every caller now re-derives whether
// null means absent, loading, or failed.
const getGame = (): Effect.Effect<Game | null, RepositoryError> => /* … */;
```

## Review check

- Does each new getter distinguish absent (`none`) from failed (tagged
  error) from not-yet-arrived (still waiting)?
- Is the conversion between local and Effect `Option` happening once, at
  the layer boundary, rather than scattered through callers?
- Has `null` crept into an async signature as an absence marker?
