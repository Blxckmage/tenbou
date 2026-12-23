# Trait: failures are tagged errors in the error channel

## Requirement

An expected failure that crosses an async repository boundary is a
`Data.TaggedError` class — named, with its payload as typed fields — and
a member of the exported union type used as the `E` in `Effect<A, E>`.
Failures travel in the error channel (`Effect.fail`, or the `catch` of
`Effect.tryPromise`), never as thrown strings, generic `Error`s, sentinel
return values, or `null` meaning "it failed".

Two refinements follow the same rule:

- An error that can never escape its module stays unexported and is
  mapped to outward behaviour at the boundary that owns it.
- A domain outcome that callers are expected to handle as data is not an
  error. In this repo, Pen denial stays the domain `PenResult` value; it
  is not folded into the repository error union.

## Applies-to

Async repository contracts and implementations in `src/data/`:
`src/data/interfaces.ts` (storage failures) and `src/data/remote.ts`
(room creation and request cancellation).

## Purpose

Callers dispatch on the failure kind by type, and each kind keeps the
payload the UI or test needs — an HTTP status, an underlying `cause`, a
`superseded` flag — instead of recovering it from a message string or
losing it in a generic error. Typed unions also make a forgotten failure
kind a compile-time finding at the catch site, not a runtime surprise.

## Good example

Storage failures are two tagged classes with a `cause`, unioned as the
repository error type (`src/data/interfaces.ts:18`):

```ts
export class StorageError extends Data.TaggedError("StorageError")<{
  readonly cause: unknown;
}> {}

export class LegacyMigrationError extends Data.TaggedError(
  "LegacyMigrationError",
)<{
  readonly cause: unknown;
}> {}

export type RepositoryError = StorageError | LegacyMigrationError;
```

As the contract comment there puts it: "Async repository failures are
tagged errors (#39), not thrown values or sentinel results"
(`src/data/interfaces.ts:14`).

The internal-only case is `RequestCancelled`
(`src/data/remote.ts:129`): an unexported tagged error whose `superseded`
field lets the boundary map it back to a domain `PenResult` instead of
leaking cancellation as a fake "blocked by holder" reply.

## Bad example

Do not fail with a bare value or collapse distinct failures into one
(illustrative anti-patterns):

```ts
// BAD: no tag, no payload — a refused creation and a dead network are
// indistinguishable to the caller.
return yield* Effect.fail("room creation failed");

// BAD: absence is not failure (see option-for-absence.md), and a thrown
// generic Error leaves the Effect error channel untyped.
throw new Error("game not found");
```

## Review check

- Is every expected boundary failure a named `Data.TaggedError` in the
  exported error union?
- Does each class carry exactly the payload its callers branch on?
- Is any internal-only error exported, or any domain outcome (like Pen
  denial) mistakenly modelled as an error?
