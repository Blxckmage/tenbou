# Trait: sequence multi-step Effect flows with `Effect.gen`

## Requirement

Write a multi-step asynchronous Effect flow as one `Effect.gen` body:
sequence dependent steps with `yield*`, in reading order, and exit early
with `return yield* Effect.fail(...)` (a tagged error — see
`tagged-errors.md`) or a plain `return`. Do not build the same flow from
nested promise chains, nested callbacks, or a chain of combinators whose
order only becomes clear halfway through.

Single-step operations do not need a generator. A lone `Effect.map`,
`Effect.catchAll`, `Effect.tryPromise`, `Effect.async`, or `Effect.sync`
is clearer on its own than wrapped in `Effect.gen` for ceremony. Use
`Effect.gen` when a flow has real sequencing: step B needs step A's
result, and a branch may end the flow early.

## Applies-to

Multi-step flows in the migrated Effect layer (`src/data/`): repository
methods and the effects they compose internally. Not UI event handlers
that merely kick off an effect.

## Purpose

The control flow of a repository operation — fetch, check, parse,
validate, return — should read top to bottom in the order it executes,
with failures leaving through the typed error channel at the exact step
that produced them. Reviewers can check ordering, early exits, and error
mapping in one pass instead of reconstructing a chain.

## Good example

`createRoom` in `src/data/remote.ts:136` sequences a network call, a
status check, a JSON parse, and a shape validation as one readable flow,
failing with the tagged error each step owns:

```ts
export const createRoom = (
  game: Game,
): Effect.Effect<string, RoomCreationError> =>
  Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () => fetch(`${serverUrl()}/rooms`, { /* … */ }),
      catch: () => new RoomCreationFailed({ status: 0 }),
    });
    if (!response.ok) {
      return yield* Effect.fail(
        new RoomCreationFailed({ status: response.status }),
      );
    }
    const body: unknown = yield* Effect.tryPromise({
      try: () => response.json(),
      catch: () => new RoomInvalidCode(),
    });
    // …validate body, then:
    return body.code;
  });
```

The Dexie repository uses the same shape for storage flows — migrate,
query, then return `none`/`some` — at `src/data/dexie/db.ts:255`.

## Bad example

Do not express the same flow as a promise chain that throws generic
errors and converts them at the end (illustrative anti-pattern, derived
from the good example's steps):

```ts
// BAD: ordering is buried in nesting, and neither failure keeps its tag
// or its HTTP status — the caller cannot tell a network failure from a
// refused room creation.
fetch(`${serverUrl()}/rooms`, { /* … */ })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then((body) => body.code);
```

## Review check

- Can the flow be read top-to-bottom in execution order?
- Does every early exit go through the error channel with the tagged
  error that step owns?
- Is any `Effect.gen` wrapping a single step that a combinator expresses
  more plainly? If so, drop the generator.
