import Dexie, { type Table } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";

import {
  DefaultSettings,
  type Game,
  type PartialGame,
  type ScoreSettings,
} from "../../../shared/game";
import { type PenView, type PresenceEntry } from "../../../shared/room";
import { none, type Option, some } from "../../lib/option";
import { type IRepository } from "../interfaces";

// Local mode owns the Game outright: no Pen UI, no blocking, no heartbeat.
const heldPen: PenView = { holder: "local", clientId: "local", deniedBy: null };
// No Room means no other phones: there is no presence list to show locally.
const noPresence: PresenceEntry[] = [];

type Game_ = Game & {
  id: string;
};

function toGame(game: Game_): Game {
  return {
    roundWind: game.roundWind,
    round: game.round,
    repeats: game.repeats,
    bottomWind: game.bottomWind,
    scores: game.scores,
    riichiSticks: game.riichiSticks,
    riichi: game.riichi,
    settings: game.settings,
  };
}

function fromGame(id: string, game: Game): Game_ {
  return {
    id,
    roundWind: game.roundWind,
    round: game.round,
    repeats: game.repeats,
    bottomWind: game.bottomWind,
    scores: game.scores,
    riichiSticks: game.riichiSticks,
    riichi: game.riichi,
    settings: game.settings,
  };
}

type ScoreSettings_ = ScoreSettings & { id: string };

function toSettings(settings: ScoreSettings_): ScoreSettings {
  return {
    noYakuFu: settings.noYakuFu,
    noYakuDora: settings.noYakuDora,
    openTanyao: settings.openTanyao,
    ryuuiisouHatsu: settings.ryuuiisouHatsu,
    multiYakuman: settings.multiYakuman,
    doubleYakuman: settings.doubleYakuman,
    kiriageMangan: settings.kiriageMangan,
    kazoeYakuman: settings.kazoeYakuman,
    doubleWindFu: settings.doubleWindFu,
    rinshanFu: settings.rinshanFu,
    sanma: settings.sanma,
    northYakuhai: settings.northYakuhai,
    akadora: settings.akadora,
    usePao: settings.usePao,
    otherScoring: settings.otherScoring,
    disabledYaku: settings.disabledYaku,
    enabledLocalYaku: settings.enabledLocalYaku,
  };
}

function fromSettings(id: string, settings: ScoreSettings): ScoreSettings_ {
  return {
    id,
    noYakuFu: settings.noYakuFu,
    noYakuDora: settings.noYakuDora,
    openTanyao: settings.openTanyao,
    ryuuiisouHatsu: settings.ryuuiisouHatsu,
    multiYakuman: settings.multiYakuman,
    doubleYakuman: settings.doubleYakuman,
    kiriageMangan: settings.kiriageMangan,
    kazoeYakuman: settings.kazoeYakuman,
    doubleWindFu: settings.doubleWindFu,
    rinshanFu: settings.rinshanFu,
    sanma: settings.sanma,
    northYakuhai: settings.northYakuhai,
    akadora: settings.akadora,
    usePao: settings.usePao,
    otherScoring: settings.otherScoring,
    disabledYaku: settings.disabledYaku,
    enabledLocalYaku: settings.enabledLocalYaku,
  };
}

class Db extends Dexie {
  public games!: Table<Game_>;
  public settings!: Table<ScoreSettings_>;
}

function defineSchema(target: Db) {
  target.version(1).stores({
    games: "++id", // id, roundWind, round, bottomWind, scores
  });

  target
    .version(2)
    .stores({
      games: "++id", // id, roundWind, round, repeats, bottomWind, scores, riichiSticks, riichi
    })
    .upgrade((tx) =>
      tx
        .table("games")
        .toCollection()
        .modify((old: PartialGame) => {
          old.riichiSticks = 0;
          old.riichi = [false, false, false, false];
          old.repeats = 0;
        }),
    );

  // From here onwards, database updates may include settings changes.
  // Only use this if new fields were added. If old fields were changed, we need to be more specific.
  function updateSettings(old: { settings?: Partial<ScoreSettings> }) {
    old.settings = { ...DefaultSettings, ...(old.settings ?? {}) };
  }

  target
    .version(3)
    .stores({
      games: "++id", // id, roundWind, round, repeats, bottomWind, scores, riichiSticks, riichi, settings
    })
    .upgrade((tx) =>
      tx
        .table("games")
        .toCollection()
        .modify((old: PartialGame) => {
          updateSettings(old);
        }),
    );

  target
    .version(4)
    .stores({
      games: "++id", // id, roundWind, round, repeats, bottomWind, scores, riichiSticks, riichi, settings(..., disabledYaku, enabledLocaledYaku)
      settings: "++id", // id, ...settings
    })
    .upgrade((tx) =>
      tx
        .table("games")
        .toCollection()
        .modify((old: PartialGame) => {
          updateSettings(old);
        }),
    );

  target
    .version(5)
    .stores({
      games: "++id", // id, roundWind, round, repeats, bottomWind, scores, riichiSticks, riichi, settings(..., northYakuhai)
      settings: "++id", // id, ...settings(..., northYakuhai)
    })
    .upgrade(async (tx) => {
      await tx
        .table("games")
        .toCollection()
        .modify((old: PartialGame) => {
          updateSettings(old);
        });
      await tx
        .table("settings")
        .toCollection()
        .modify((old: Partial<ScoreSettings>) => {
          old.northYakuhai = false;
        });
    });
}

const db = new Db("tenbou");
defineSchema(db);

const LEGACY_DB_NAME = "riichi-tracker";

let legacyMigration: Promise<void> | null = null;

// One-time copy of the pre-rename database (#31): only when the tenbou
// database is still empty, so an install already using it is never
// overwritten. The legacy database is deleted only after a successful
// copy; a failed copy leaves it intact for the next load.
function ensureLegacyMigrated(): Promise<void> {
  legacyMigration ??= migrateLegacyDb().catch(() => {
    // Allow the next repository call to retry the copy.
    legacyMigration = null;
  });
  return legacyMigration;
}

async function migrateLegacyDb(): Promise<void> {
  if (!(await Dexie.exists(LEGACY_DB_NAME))) {
    return;
  }
  const [gameCount, settingsCount] = await Promise.all([
    db.games.count(),
    db.settings.count(),
  ]);
  if (gameCount > 0 || settingsCount > 0) {
    return;
  }
  const legacy = new Db(LEGACY_DB_NAME);
  defineSchema(legacy);
  try {
    const games = await legacy.games.toArray();
    const settings = await legacy.settings.toArray();
    // One transaction on the target: the copy is all-or-nothing, so a
    // failed settings copy cannot strand a half-migrated database.
    await db.transaction("rw", db.games, db.settings, async () => {
      await db.games.bulkAdd(games);
      await db.settings.bulkAdd(settings);
    });
  } finally {
    legacy.close();
  }
  await Dexie.delete(LEGACY_DB_NAME);
}

export const repository: IRepository = {
  async getGame(id): Promise<Option<Game>> {
    await ensureLegacyMigrated();
    const games = await db.games.where("id").equals(id).toArray();
    if (!games.length) {
      return none();
    }
    const [game] = games;
    return some(toGame(game));
  },
  useGame(id, options = { enabled: true }): Option<Game> | null {
    const games = useLiveQuery<Game_[] | null>(async () => {
      await ensureLegacyMigrated();
      return options.enabled ? db.games.where("id").equals(id).toArray() : null;
    }, [id]);
    if (games == null) {
      return null;
    }
    if (!games.length) {
      return none();
    }
    const [game] = games;
    return some(toGame(game));
  },
  async setGame(id: string, game: Game): Promise<void> {
    await ensureLegacyMigrated();
    await db.games.put(fromGame(id, game));
  },
  async getSettings(id: string): Promise<Option<ScoreSettings>> {
    await ensureLegacyMigrated();
    const settings = await db.settings.where("id").equals(id).toArray();
    if (!settings.length) {
      return none();
    }
    const [s] = settings;
    return some(toSettings(s));
  },
  async setSettings(id: string, settings: ScoreSettings): Promise<void> {
    await ensureLegacyMigrated();
    await db.settings.put(fromSettings(id, settings));
  },
  useSettings(
    id: string,
    options = { enabled: true },
  ): Option<ScoreSettings> | null {
    const settings = useLiveQuery<ScoreSettings_[] | null>(async () => {
      await ensureLegacyMigrated();
      return options.enabled
        ? db.settings.where("id").equals(id).toArray()
        : null;
    });
    if (settings == null) {
      return null;
    }
    if (!settings.length) {
      return none();
    }
    const [s] = settings;
    return some(toSettings(s));
  },
  getPen: () => heldPen,
  usePen: () => heldPen,
  getPresence: () => noPresence,
  usePresence: () => noPresence,
  getSeats: () => [],
  useSeats: () => [],
  getSeat: (_clientId: string) => undefined,
  useSeat: (_clientId: string) => undefined,
  acquirePen: () => Promise.resolve({ ok: true }),
  releasePen: () => Promise.resolve(),
  takeOverPen: () => Promise.resolve({ ok: true }),
};
