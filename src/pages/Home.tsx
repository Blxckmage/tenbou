import { Effect, Option } from "effect";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HiCog } from "react-icons/hi";
import { useNavigate } from "react-router-dom";

import { DefaultSettings } from "../../shared/game";
import Button from "../components/Button";
import CircleButton from "../components/CircleButton";
import { JoinRoomDialog } from "../components/home/JoinRoomDialog";
import { NewCompassDialog } from "../components/home/NewCompassDialog";
import PreferencesDialog from "../components/home/PreferencesDialog";
import { HTrans } from "../components/text/Localized";
import { type CalculatorState, type CompassState } from "../lib/states";
import { useDb } from "../providers/DbProvider";

export default function App() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const db = useDb();
  const toolsGame = db.useGame("$tools");

  const [openNewCompassDialog, setOpenNewCompassDialog] = useState(false);
  const [openNewRoomDialog, setOpenNewRoomDialog] = useState(false);
  const [openJoinRoomDialog, setOpenJoinRoomDialog] = useState(false);
  const [openPreferencesDialog, setOpenPreferencesDialog] = useState(false);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <div className="fixed top-0 right-0">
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
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 pt-4 pb-32">
        <div className="flex items-start gap-4 border-b border-rule pb-4 pr-16">
          <CircleButton
            aria-label={t("home.preferences")}
            onClick={() => {
              setOpenPreferencesDialog(true);
            }}
          >
            <HiCog />
          </CircleButton>
          <div>
            <h1 className="text-4xl text-ink lg:text-5xl">{t("home.tenbou")}</h1>
            <h2 className="mt-2 text-xl text-muted lg:text-2xl">
              {t("home.keepTrackOfYourGames")}
            </h2>
          </div>
        </div>
        <div className="flex w-full flex-col">
          <Button
            fullWidth
            primary
            onClick={() => setOpenNewCompassDialog(true)}
          >
            {t("home.newGame")}
          </Button>
          <Button
            fullWidth
            disabled={toolsGame == null || !toolsGame.ok}
            onClick={() => {
              const state: CompassState = { t: "load", id: "$tools" };
              void navigate("/compass", { state, replace: true });
            }}
          >
            {t("common.continue")}
          </Button>
          <Button fullWidth onClick={() => setOpenNewRoomDialog(true)}>
            {t("home.newRoom")}
          </Button>
          <Button fullWidth onClick={() => setOpenJoinRoomDialog(true)}>
            {t("home.joinRoom")}
          </Button>
          <Button
            fullWidth
            onClick={async () => {
              const res = await Effect.runPromise(db.getSettings("$global"));
              if (Option.isNone(res)) {
                await Effect.runPromise(db.setSettings("$global", DefaultSettings));
              }
              const state: CalculatorState = { t: "load", id: "$global" };
              void navigate("/calculator", { state, replace: true });
            }}
          >
            {t("home.calculator")}
          </Button>
          <Button
            fullWidth
            onClick={() => {
              void navigate("/reference", { replace: true });
            }}
          >
            {t("home.reference")}
          </Button>
        </div>
        <ul className="mt-6 flex max-w-[64ch] list-disc flex-col items-start justify-center gap-y-2 px-6 text-base text-ink">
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
            <HTrans i18nKey="home.help.drawsAndRepeats" />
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
      <div className="fixed right-0 bottom-0 left-0 border-t border-rule bg-surface px-4 py-2 text-center text-sm text-muted">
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
      </div>
    </div>
  );
}
