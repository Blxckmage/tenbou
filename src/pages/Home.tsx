import { Effect, Option } from "effect";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HiCog } from "react-icons/hi";
import { useNavigate } from "react-router-dom";

import { DefaultSettings } from "../../shared/game";
import { JoinRoomDialog } from "../components/home/JoinRoomDialog";
import { NewCompassDialog } from "../components/home/NewCompassDialog";
import PreferencesDialog from "../components/home/PreferencesDialog";
import CustomDialog from "../components/layout/CustomDialog";
import { HTrans } from "../components/text/Localized";
import { type CalculatorState, type CompassState } from "../lib/states";
import { useDb } from "../providers/DbProvider";

export default function App() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const db = useDb();
  const toolsGame = db.useGame("$tools");
  const hasSavedGame = toolsGame != null && toolsGame.ok;

  const [openNewCompassDialog, setOpenNewCompassDialog] = useState(false);
  const [openNewRoomDialog, setOpenNewRoomDialog] = useState(false);
  const [openJoinRoomDialog, setOpenJoinRoomDialog] = useState(false);
  const [openPreferencesDialog, setOpenPreferencesDialog] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <div className="fixed top-0 right-0 z-10">
        <a
          href="https://github.com/Blxckmage/tenbou"
          title="Tenbou source code (AGPL-3.0)"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img
            src={`${import.meta.env.BASE_URL}github/github-corner-right.svg`}
            alt="View source code on GitHub"
            className="github-corner opacity-100"
          />
        </a>
      </div>
      <div className="mx-auto flex h-dvh min-h-dvh w-full max-w-[420px] flex-col border-x border-grid">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pr-24">
          <h1 className="text-[34px] leading-none font-bold text-ink">
            {t("home.tenbou")}
          </h1>
          <button
            type="button"
            aria-label={t("home.preferences")}
            className="flex h-11 w-11 min-h-11 min-w-11 items-center justify-center border border-rule bg-surface text-ink"
            onClick={() => setOpenPreferencesDialog(true)}
          >
            <HiCog className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          disabled={!hasSavedGame}
          className={
            hasSavedGame
              ? "mx-4 mt-4 flex min-h-12 items-center justify-between border border-rule bg-surface px-3 text-left text-base font-medium text-ink"
              : "mx-4 mt-4 flex min-h-12 items-center justify-between border border-grid bg-disabled px-3 text-left text-base font-medium text-disabled-ink"
          }
          onClick={() => {
            const state: CompassState = { t: "load", id: "$tools" };
            void navigate("/compass", { state, replace: true });
          }}
        >
          <span>{t("home.lastGame")}</span>
          <span>{t("common.continue")}</span>
        </button>

        <p className="mt-3 px-4 text-base leading-snug text-muted">
          {t("home.tip")}
        </p>
        <button
          type="button"
          className="mx-4 mt-1 inline-flex min-h-11 items-center self-start text-base font-medium text-ink underline"
          aria-expanded={helpOpen}
          aria-haspopup="dialog"
          onClick={() => setHelpOpen(true)}
        >
          {t("home.howToUse")}
        </button>

        <div className="mt-auto flex flex-col px-4 pt-6 pb-3">
          <button
            type="button"
            className="flex h-16 min-h-16 w-full items-center justify-center border border-rule bg-accent text-xl text-accent-ink"
            onClick={() => setOpenNewCompassDialog(true)}
          >
            {t("home.newGame")}
          </button>
          <button
            type="button"
            className="mt-2 flex h-[52px] min-h-[52px] w-full items-center justify-center border border-rule bg-surface text-xl text-ink"
            onClick={() => setOpenNewRoomDialog(true)}
          >
            {t("home.newRoom")}
          </button>
          <button
            type="button"
            aria-label={t("home.joinRoom")}
            className="mt-2 flex h-[52px] min-h-[52px] w-full items-center justify-between border border-rule bg-surface px-4 text-xl text-ink"
            onClick={() => setOpenJoinRoomDialog(true)}
          >
            <span>{t("home.joinRoom")}</span>
            <span className="text-sm text-muted" aria-hidden="true">{t("home.roomCodeHelper")}</span>
          </button>
          <div className="mt-2 grid grid-cols-2 border border-rule">
            <button
              type="button"
              className="flex h-[52px] min-h-[52px] items-center justify-center border-r border-rule bg-surface text-xl text-ink"
              onClick={async () => {
                const res = await Effect.runPromise(db.getSettings("$global"));
                if (Option.isNone(res)) {
                  await Effect.runPromise(
                    db.setSettings("$global", DefaultSettings),
                  );
                }
                const state: CalculatorState = { t: "load", id: "$global" };
                void navigate("/calculator", { state, replace: true });
              }}
            >
              {t("home.calculator")}
            </button>
            <button
              type="button"
              className="flex h-[52px] min-h-[52px] items-center justify-center bg-surface text-xl text-ink"
              onClick={() => {
                void navigate("/reference", { replace: true });
              }}
            >
              {t("home.reference")}
            </button>
          </div>
          <p className="mt-3 text-center text-sm text-muted">
            <a
              href="https://github.com/Blxckmage/tenbou"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline"
            >
              Tenbou
            </a>
            {" — "}
            <a
              href="https://www.gnu.org/licenses/agpl-3.0.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline"
            >
              AGPL-3.0 License
            </a>
          </p>
        </div>
      </div>
      {openNewCompassDialog && (
        <NewCompassDialog onClose={() => setOpenNewCompassDialog(false)} />
      )}
      {openNewRoomDialog && (
        <NewCompassDialog
          room
          onClose={() => setOpenNewRoomDialog(false)}
        />
      )}
      {openJoinRoomDialog && (
        <JoinRoomDialog onClose={() => setOpenJoinRoomDialog(false)} />
      )}
      {openPreferencesDialog && (
        <PreferencesDialog onClose={() => setOpenPreferencesDialog(false)} />
      )}
      {helpOpen && (
        <CustomDialog
          title={t("home.howToUse")}
          onClose={() => setHelpOpen(false)}
        >
          <ul className="flex max-h-[85dvh] list-disc flex-col gap-y-2 overflow-y-auto px-4 text-sm text-ink">
            <li>
              <HTrans i18nKey="home.help.createCompass" />
            </li>
            <li>
              <HTrans i18nKey="home.help.addRiichiSticks" />
            </li>
            <li>
              <HTrans i18nKey="home.help.transferScores" />
            </li>
            <li>
              <HTrans i18nKey="home.help.howToInput" />
            </li>
            <li>
              <HTrans i18nKey="home.help.manuallyEditScores" />
            </li>
            <li>
              <HTrans i18nKey="home.help.manuallyEditRounds" />
            </li>
            <li>
              <HTrans i18nKey="home.help.placePhone" />
            </li>
            <li>
              <HTrans i18nKey="home.help.useCalculator" />
            </li>
            <li>
              <HTrans i18nKey="home.help.useReference" />
            </li>
          </ul>
        </CustomDialog>
      )}
    </div>
  );
}
