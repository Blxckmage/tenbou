import { Effect } from "effect";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import {
  DEFAULT_INITIAL_SCORE,
  DEFAULT_SANMA_INITIAL_SCORE,
  DefaultSettings,
  newGame,
  type ScoreSettings,
  type Wind,
} from "../../../shared/game";
import { createRoom } from "../../data/remote";
import useLocalStorage from "../../hooks/useLocalStorage";
import { NICKNAME_STORAGE_KEY } from "../../lib/nickname";
import { type CompassState } from "../../lib/states";
import { useDb } from "../../providers/DbProvider";
import Button from "../Button";
import WindSelect from "../calculator/WindSelect";
import CustomDialog from "../layout/CustomDialog";
import SettingsDialog from "../settings/SettingsDialog";
import ToggleOnOff from "../ToggleOnOff";

export function NewCompassDialog({
  room = false,
  settings = DefaultSettings,
  onClose,
}: {
  room?: boolean;
  settings?: ScoreSettings;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const db = useDb();

  const [openedSettings, setOpenedSettings] = useState(false);
  const [newCompassInitialScore, setNewCompassInitialScore] = useState(
    settings.sanma ? DEFAULT_SANMA_INITIAL_SCORE : DEFAULT_INITIAL_SCORE,
  );
  const [newCompassBottomWind, setNewCompassBottomWind] = useState<Wind>("1");
  const [newCompassSettings, setNewCompassSettings] = useState(settings);
  const [creationFailed, setCreationFailed] = useState(false);
  const initialScoreInputRef = useRef<HTMLInputElement | null>(null);

  const [useFourWayCompass, setUseFourWayCompass] =
    useLocalStorage("useFourWayCompass");
  const [prefersQuick, setPrefersQuick] = useLocalStorage("prefersQuick");
  // Creating a Room joins it too, so this device can set the same optional
  // label here as in the Join Room dialog. Blank keeps "Phone N".
  const [nickname, setNickname] = useLocalStorage(NICKNAME_STORAGE_KEY);

  const submitNewCompass = async () => {
    const game = newGame(newCompassSettings, {
      initialScore: newCompassInitialScore,
      bottomWind: newCompassBottomWind,
    });
    if (room) {
      const label = nickname?.trim();
      if (!label) {
        setCreationFailed(true);
        return;
      }
      setNickname(label);
      try {
        const code = await Effect.runPromise(createRoom(game));
        void navigate(`/room/${code}`, {
          state: { created: true, showSeatLobby: true },
          replace: true,
        });
      } catch {
        setCreationFailed(true);
      }
      return;
    }
    await Effect.runPromise(db.setGame("$tools", game));
    const state: CompassState = { t: "load", id: "$tools" };
    void navigate("/compass", { state, replace: true });
  };

  return (
    <CustomDialog
      initialFocus={initialScoreInputRef}
      onClose={onClose}
      title={t(room ? "home.newRoom" : "home.newGame")}
    >
      <div className="flex flex-col items-center justify-center gap-y-8">
        <form
          className="flex flex-col items-center justify-center gap-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitNewCompass();
          }}
        >
          <p className="text-xl lg:text-2xl">{t("home.initialScore")}</p>
          <input
            ref={initialScoreInputRef}
            key="scoreInput"
            type="text"
            inputMode="numeric"
            className="h-10 w-52 rounded-xl bg-slate-300 p-1 text-center text-2xl font-bold text-amber-700 lg:h-14 lg:w-80 lg:text-4xl dark:bg-sky-900 dark:text-amber-500"
            value={newCompassInitialScore}
            onChange={(e) => {
              const n = Number(e.target.value.match(/^\d+/)?.[0] ?? 0);
              if (!isNaN(n)) {
                setNewCompassInitialScore(n);
              }
            }}
          />
          {room && (
            <label className="flex flex-col items-center justify-center gap-y-1">
              <span className="text-lg">{t("home.nickname")}</span>
              <input
                value={nickname ?? ""}
                maxLength={32}
                placeholder={t("home.nicknamePlaceholder")}
                className="h-10 w-52 rounded-xl bg-slate-300 p-1 text-center text-xl lg:h-14 lg:w-80 dark:bg-sky-900"
                onChange={(e) => setNickname(e.target.value || null)}
              />
            </label>
          )}
          <p className="text-xl lg:text-2xl">{t("home.yourSeatWind")}</p>
          <div>
            <WindSelect
              value={newCompassBottomWind}
              redEast
              sanma={newCompassSettings.sanma != null}
              onChange={(w) => setNewCompassBottomWind(w)}
            />
          </div>
          <ToggleOnOff
            toggled={useFourWayCompass !== "false"}
            onToggle={() =>
              setUseFourWayCompass(
                useFourWayCompass === "false" ? "true" : "false",
              )
            }
          >
            {t("home.fourwayCompass")}
          </ToggleOnOff>
          <ToggleOnOff
            toggled={prefersQuick === "true"}
            onToggle={() =>
              setPrefersQuick(prefersQuick === "true" ? "false" : "true")
            }
          >
            {t("home.preferHanAndFuInput")}
          </ToggleOnOff>
          <ToggleOnOff
            toggled={openedSettings}
            onToggle={() => setOpenedSettings(true)}
          >
            {t("home.settings")}
          </ToggleOnOff>
          {openedSettings && (
            <SettingsDialog
              allowCopy
              inCalculator={false}
              settings={newCompassSettings}
              onSettingsChange={(s) => {
                setNewCompassSettings(s);
                setNewCompassInitialScore(
                  s.sanma == null
                    ? DEFAULT_INITIAL_SCORE
                    : DEFAULT_SANMA_INITIAL_SCORE,
                );
              }}
              onClose={() => {
                setOpenedSettings(false);
              }}
            />
          )}
        </form>
        {creationFailed && (
          <div className="text-red-500">{t("home.createRoomFailed")}</div>
        )}
        <Button
          onClick={() => {
            void submitNewCompass();
          }}
        >
          {t("common.start")}
        </Button>
      </div>
    </CustomDialog>
  );
}
