import { Schema } from "effect";

/**
 * Wind numbers, in order of East, South, West, North.
 */
export const WindSchema = Schema.Literal("1", "2", "3", "4");
export type Wind = typeof WindSchema.Type;

// Intentional tightening (#32): settings flags are runtime-validated here;
// the previous hand-rolled check accepted missing/non-boolean flags.
export const ScoreSettingsSchema = Schema.Struct({
  noYakuFu: Schema.Boolean,
  noYakuDora: Schema.Boolean,
  openTanyao: Schema.Boolean,
  ryuuiisouHatsu: Schema.Boolean,
  multiYakuman: Schema.Boolean,
  doubleYakuman: Schema.Boolean,
  kiriageMangan: Schema.Boolean,
  kazoeYakuman: Schema.Boolean,
  doubleWindFu: Schema.Boolean,
  rinshanFu: Schema.Boolean,
  sanma: Schema.Union(Schema.Literal("loss", "bisection"), Schema.Null),
  northYakuhai: Schema.Boolean,
  akadora: Schema.Boolean,
  usePao: Schema.Boolean,
  otherScoring: Schema.Boolean,
  disabledYaku: Schema.mutable(Schema.Array(Schema.String)),
  enabledLocalYaku: Schema.mutable(Schema.Array(Schema.String)),
}).pipe(Schema.mutable);
export type ScoreSettings = typeof ScoreSettingsSchema.Type;

export const DefaultSettings: ScoreSettings = {
  noYakuFu: false,
  noYakuDora: false,
  openTanyao: true,
  ryuuiisouHatsu: false,
  multiYakuman: true,
  doubleYakuman: true,
  kiriageMangan: false,
  kazoeYakuman: true,
  doubleWindFu: true,
  rinshanFu: true,
  sanma: null,
  northYakuhai: false,
  akadora: true,
  usePao: false,
  otherScoring: false,
  disabledYaku: [],
  enabledLocalYaku: [],
};

export const GameSchema = Schema.Struct({
  bottomWind: WindSchema,
  round: Schema.Int,
  roundWind: WindSchema,
  repeats: Schema.Int,
  scores: Schema.mutable(Schema.Array(Schema.Finite)),
  riichiSticks: Schema.Int,
  riichi: Schema.mutable(Schema.Array(Schema.Boolean)),
  settings: ScoreSettingsSchema,
}).pipe(
  Schema.mutable,
  Schema.filter(
    (game) =>
      game.scores.length === game.riichi.length &&
      (game.scores.length === 3 || game.scores.length === 4),
  ),
);
export type Game = typeof GameSchema.Type;

export type PartialGame = Partial<Game> & { settings: Partial<ScoreSettings> };

export const DEFAULT_INITIAL_SCORE = 25_000;
export const DEFAULT_SANMA_INITIAL_SCORE = 35_000;

export const isGame: (value: unknown) => value is Game = Schema.is(GameSchema);

// A fresh hanchan that keeps the house rules it is given. Settings are copied
// so a new Game can never change the Game it came from.
export function newGame(
  settings: ScoreSettings,
  options: { initialScore?: number; bottomWind?: Wind } = {},
): Game {
  const seats = settings.sanma ? 3 : 4;
  const initialScore =
    options.initialScore ??
    (settings.sanma ? DEFAULT_SANMA_INITIAL_SCORE : DEFAULT_INITIAL_SCORE);
  return {
    bottomWind: options.bottomWind ?? "1",
    roundWind: "1",
    round: 1,
    repeats: 0,
    scores: Array.from({ length: seats }, () => initialScore),
    riichiSticks: 0,
    riichi: Array.from({ length: seats }, () => false),
    settings: {
      ...settings,
      disabledYaku: [...settings.disabledYaku],
      enabledLocalYaku: [...settings.enabledLocalYaku],
    },
  };
}
