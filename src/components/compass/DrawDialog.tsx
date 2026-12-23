import { Effect } from "effect";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useImmer } from "use-immer";

import { type Game } from "../../../shared/game";
import { nextWind } from "../../lib/hand";
import { applyChombo } from "../../lib/score";
import { replicate } from "../../lib/util";
import { useDb } from "../../providers/DbProvider";
import Button from "../Button";
import TileButton from "../calculator/TileButton";
import CustomDialog from "../layout/CustomDialog";
import HorizontalRow from "../layout/HorizontalRow";
import { HTrans } from "../text/Localized";
import ToggleOnOff from "../ToggleOnOff";
import ToggleThree from "../ToggleThree";

export function DrawDialog({
  gameId,
  game,
  onClose,
  onScoreUpdate,
}: {
  gameId: string;
  game: Game;
  onClose: () => void;
  onScoreUpdate: (oldScores: number[]) => void;
}) {
  const { t } = useTranslation();
  const db = useDb();

  const { bottomWind, roundWind, round, repeats, settings } = game;
  const isSanma = settings.sanma != null;
  const roundCap = isSanma ? 3 : 4;
  const playerIxes = isSanma ? [0, 1, 2] : [0, 1, 2, 3];

  // exhaustive, abortive, chombo
  const [drawType, setDrawType] = useState<0 | 1 | 2>(0);
  const [tenpaiPlayers, updateTenpaiPlayers] = useImmer(
    new Set<number>(game.riichi.flatMap((x, i) => (x ? [i] : []))),
  );
  const [drawRepeat, setDrawRepeat] = useState(
    playerIxes.some(
      (i) => tenpaiPlayers.has(i) && nextWind(bottomWind, i, isSanma) === "1",
    ),
  );
  const [violationPlayer, setViolationPlayer] = useState<number>(0);

  const submitDraw = async () => {
    if (drawType === 0) {
      const scores_ = game.scores.slice();
      const win = (isSanma ? [0, 2000, 1000, 0] : [0, 3000, 1500, 1000, 0])[
        tenpaiPlayers.size
      ];
      const lose = (isSanma ? [0, 1000, 2000, 0] : [0, 1000, 1500, 3000, 0])[
        tenpaiPlayers.size
      ];
      for (const i of isSanma ? [0, 1, 2] : [0, 1, 2, 3]) {
        if (tenpaiPlayers.has(i)) {
          scores_[i] += win;
        } else {
          scores_[i] -= lose;
        }
      }
      const repeat =
        drawRepeat &&
        playerIxes.some(
          (i) =>
            tenpaiPlayers.has(i) && nextWind(bottomWind, i, isSanma) === "1",
        );
      await Effect.runPromise(
        db.setGame(gameId, {
          ...game,
          bottomWind: repeat ? bottomWind : nextWind(bottomWind, -1, isSanma),
          roundWind: repeat
            ? roundWind
            : round === roundCap
              ? nextWind(roundWind, 1, isSanma)
              : roundWind,
          round: repeat ? round : round === roundCap ? 1 : round + 1,
          repeats: repeats + 1,
          scores: scores_,
          riichi: replicate(false, isSanma ? 3 : 4),
        }),
      );
      onScoreUpdate(game.scores);
    } else if (drawType === 1) {
      await Effect.runPromise(
        db.setGame(gameId, {
          ...game,
          repeats: game.repeats + 1,
          riichi: replicate(false, isSanma ? 3 : 4),
        }),
      );
    } else {
      const transferred = applyChombo({
        scores: game.scores,
        riichi: game.riichi,
        riichiSticks: game.riichiSticks,
        bottomWind,
        sanma: settings.sanma,
        violationPlayer,
      });
      await Effect.runPromise(
        db.setGame(gameId, {
          ...game,
          scores: transferred.scores,
          riichi: transferred.riichi,
          riichiSticks: transferred.riichiSticks,
        }),
      );
      onScoreUpdate(game.scores);
    }
    onClose();
  };

  return (
    <CustomDialog onClose={onClose} title={t("compass.handleDraws")}>
      <div className="flex flex-col items-center justify-center gap-y-8">
        <form
          className="flex flex-col items-center justify-center gap-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitDraw();
          }}
        >
          <p className="text-xl lg:text-2xl">{t("compass.drawType")}</p>
          <ToggleThree
            left={t("compass.exhaust")}
            middle={t("compass.abort")}
            right={t("compass.chombo")}
            toggled={drawType}
            onToggle={(b) => setDrawType(b)}
          />
          {drawType === 0 && (
            <>
              <p className="text-xl lg:text-2xl">{t("compass.readyPlayers")}</p>
              <HorizontalRow>
                {playerIxes.map((i) => (
                  <TileButton
                    key={i}
                    tile={`${nextWind(bottomWind, i, isSanma)}z`}
                    dora={tenpaiPlayers.has(i)}
                    forced={game.riichi[i]}
                    onClick={() => {
                      if (nextWind(bottomWind, i, isSanma) === "1") {
                        setDrawRepeat(!tenpaiPlayers.has(i));
                      }
                      updateTenpaiPlayers((s) => {
                        if (s.has(i)) {
                          s.delete(i);
                        } else {
                          s.add(i);
                        }
                      });
                    }}
                  />
                ))}
              </HorizontalRow>
              <ToggleOnOff
                toggled={drawRepeat}
                onToggle={(b) => setDrawRepeat(b)}
              >
                {t("compass.repeatRound")}
              </ToggleOnOff>
            </>
          )}
          {drawType === 2 && (
            <>
              <p className="text-xl lg:text-2xl">
                {t("compass.playerInViolation")}
              </p>
              <HorizontalRow>
                {playerIxes.map((i) => (
                  <TileButton
                    key={i}
                    tile={`${nextWind(bottomWind, i, isSanma)}z`}
                    dora={violationPlayer === i}
                    onClick={() => {
                      setViolationPlayer(i);
                    }}
                  />
                ))}
              </HorizontalRow>
              <ul className="text-base lg:text-xl">
                <li>
                  <HTrans i18nKey="compass.paysOutReverseMangan" />
                </li>
                <li>{t("compass.redoesTheRound")}</li>
              </ul>
            </>
          )}
        </form>
        <Button
          onClick={() => {
            void submitDraw();
          }}
        >
          {t("common.submit")}
        </Button>
      </div>
    </CustomDialog>
  );
}
