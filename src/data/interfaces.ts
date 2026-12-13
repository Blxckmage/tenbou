import { Data, Effect, Option as EffectOption } from "effect";

import { type Game, type ScoreSettings } from "../../shared/game";
import {
  type PenResult,
  type PenView,
  type PresenceEntry,
  type SeatAssignment,
} from "../../shared/room";

export type { PenResult, PenView, PresenceEntry, SeatAssignment, ClientId } from "../../shared/room";
import { type Option } from "../lib/option";

// Async repository failures are tagged errors (#39), not thrown values or
// sentinel results. A missing Game/Settings is not a failure: async getters
// return Effect's Option for it. Pen denial stays the domain PenResult.
// Hooks keep the local Option type above; only async methods use Effect.
export class StorageError extends Data.TaggedError("StorageError")<{
  readonly cause: unknown;
}> {}

export class LegacyMigrationError extends Data.TaggedError(
  "LegacyMigrationError",
)<{
  readonly cause: unknown;
}> {}

export type RepositoryError = StorageError | LegacyMigrationError;

export type RepositoryProvider = () => IRepository;

export interface IRepository {
  getGame: (
    id: string,
  ) => Effect.Effect<EffectOption.Option<Game>, RepositoryError>;
  setGame: (
    id: string,
    game: Game,
  ) => Effect.Effect<void, RepositoryError>;
  useGame: (id: string, options?: { enabled: boolean }) => Option<Game> | null;

  getSettings: (
    id: string,
  ) => Effect.Effect<EffectOption.Option<ScoreSettings>, RepositoryError>;
  setSettings: (
    id: string,
    settings: ScoreSettings,
  ) => Effect.Effect<void, RepositoryError>;
  useSettings: (
    id: string,
    options?: { enabled: boolean },
  ) => Option<ScoreSettings> | null;

  // Seat tracking: one Client owns one Seat (GLOSSARY.md, `Seat`). A Client is
  // not a Seat: the presence list and the seat list are separate. Returns the
  // seats for every Client that has chosen a position, keyed by ClientId.
  getSeats: () => SeatAssignment[];
  useSeats: () => SeatAssignment[];
  getSeat: (clientId: string) => SeatAssignment | undefined;
  useSeat: (clientId: string) => SeatAssignment | undefined;

  getPen: () => PenView;
  usePen: () => PenView;
  // The connected phones and their labels. Local mode has no presence list.
  getPresence: () => PresenceEntry[];
  usePresence: () => PresenceEntry[];
  acquirePen: () => Effect.Effect<PenResult, RepositoryError>;
  releasePen: () => Effect.Effect<void, RepositoryError>;
  takeOverPen: () => Effect.Effect<PenResult, RepositoryError>;
}
