import { Effect } from "effect";
import clsx from "clsx";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { HiArrowLeft, HiArrowUp, HiCog } from "react-icons/hi";
import { useLocation, useNavigate } from "react-router-dom";

import { type Game } from "../../shared/game";
import { nicknameOf, type Wind } from "../../shared/room";
import Button from "../components/Button";
import TileButton from "../components/calculator/TileButton";
import CircleButton from "../components/CircleButton";
import { AdvancedDialog } from "../components/compass/AdvancedDialog";
import { DrawDialog } from "../components/compass/DrawDialog";
import ScoreDisplay from "../components/compass/ScoreDisplay";
import { ScoreUpdateDialog } from "../components/compass/ScoreUpdateDialog";
import { ShareRoomDialog } from "../components/compass/ShareRoomDialog";
import { WinnerDialog } from "../components/compass/WinnerDialog";
import { NewCompassDialog } from "../components/home/NewCompassDialog";
import BlocksShuffleThree from "../components/loading/react-svg-spinners/BlocksShuffleThree";
import useLocalStorage from "../hooks/useLocalStorage";
import { getWindNameTranslated, nextWind } from "../lib/hand";
import { seatCountForScores, seatIndexAtDisplayPosition } from "../lib/seat";
import { type CompassState } from "../lib/states";
import { useDb } from "../providers/DbProvider";

export default function Compass({
  gameId,
  roomCode,
  playerSeat,
  onLeave,
}: {
  gameId?: string;
  roomCode?: string;
  playerSeat?: Wind;
  onLeave?: () => void;
} = {}) {
  const { t } = useTranslation();
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();

  const locState: CompassState = (location.state as CompassState | null) ?? {
    t: "load",
    id: "$tools",
  };
  const id = gameId ?? locState.id;
  const game = db.useGame(id);

  useEffect(() => {
    if (game == null || game.ok || roomCode) {
      return;
    }
    void navigate("/", { replace: true });
  }, [game, navigate, roomCode]);

  return (
    <div className="h-screen w-screen bg-slate-200 text-black dark:bg-gray-900 dark:text-white">
      {game == null ? (
        <div className="flex h-screen w-screen flex-col items-center justify-center">
          <div className="h-24 w-24 fill-black dark:fill-white">
            <BlocksShuffleThree />
          </div>
        </div>
      ) : game.ok ? (
        <CompassWithGame
          id={id}
          locState={locState}
          game={game.value}
          roomCode={roomCode}
          playerSeat={playerSeat}
          onLeave={onLeave}
        />
      ) : (
        <div className="flex h-screen w-screen flex-col items-center justify-center">
          <div className="font-mono">
            {roomCode
              ? t("compass.roomDoesNotExist", "Room {{code}} does not exist.", {
                  code: roomCode,
                })
              : t(
                  "compass.gameIdDoesNotExist",
                  "Error: Game {{id}} does not exist.",
                  { id: locState.id },
                )}
          </div>
        </div>
      )}
    </div>
  );
}

function CompassWithGame({
  id,
  locState,
  game,
  roomCode,
  playerSeat,
  onLeave,
}: {
  id: string;
  locState: CompassState;
  game: Game;
  roomCode?: string;
  playerSeat?: Wind;
  onLeave?: () => void;
}) {
  const { t } = useTranslation();
  const db = useDb();
  const navigate = useNavigate();

  const [useFourWayCompass] = useLocalStorage("useFourWayCompass");
  const [openShareDialog, setOpenShareDialog] = useState(false);

  const leave = () => {
    if (onLeave) {
      onLeave();
    } else {
      void navigate("/", { replace: true });
    }
  };

  const shareBadge = roomCode ? (
    <div className="fixed top-2 left-2 z-10">
      <Button small onClick={() => setOpenShareDialog(true)}>
        <span className="font-mono text-base lg:text-xl">{roomCode}</span>
      </Button>
    </div>
  ) : null;
  const shareDialog =
    openShareDialog && roomCode ? (
      <ShareRoomDialog
        code={roomCode}
        onClose={() => setOpenShareDialog(false)}
      />
    ) : null;
  const { roundWind, round, repeats, scores, riichi, riichiSticks, settings } =
    game;

  const [oldScores, setOldScores] = useState<number[] | undefined>(
    locState.oldScores,
  );
  const [scoreUpdater, setScoreUpdater] = useState<number | null>(null);
  const [winner, setWinner] = useState<number | null>(null);
  const [openDrawDialog, setOpenDrawDialog] = useState(false);
  const [openAdvancedDialog, setOpenAdvancedDialog] = useState(false);
  const [openNewRoomDialog, setOpenNewRoomDialog] = useState(false);

  // Inside a Room the dialog starts from that Room's house rules; on the local
  // Compass it starts from the defaults.
  const newRoomDialog = (
    <NewCompassDialog
      room
      settings={roomCode ? game.settings : undefined}
      onClose={() => setOpenNewRoomDialog(false)}
    />
  );

  const actionInProgress =
    winner != null ||
    scoreUpdater != null ||
    openDrawDialog ||
    openAdvancedDialog;
  useEffect(() => {
    if (!roomCode || !actionInProgress) {
      return;
    }
    void Effect.runPromise(db.acquirePen());
    return () => {
      void Effect.runPromise(db.releasePen());
    };
  }, [roomCode, actionInProgress, db]);

  const pen = db.usePen();
  const presence = db.usePresence();
  const blockingHolder = roomCode ? (pen.deniedBy ?? pen.holder) : null;
  // The badge names the phone by its Nickname, never by a Seat or an account.
  const holderLabel = nicknameOf(presence, blockingHolder) ?? "";
  const handleTakeOver = () => {
    void Effect.runPromise(db.takeOverPen()).then((result) => {
      if (!result.ok && result.superseded) {
        toast.error(t("pen.superseded"));
      }
    });
  };
  // Losing the Pen to a takeover is told apart from the generic held-by
  // banner, so the previous holder knows what happened (#35).
  const lostLabel =
    roomCode && pen.lostPenTo != null && pen.lostPenTo !== pen.clientId
      ? (nicknameOf(presence, pen.lostPenTo) ?? "")
      : null;
  const penBannerLabel =
    lostLabel != null
      ? t("pen.lostTo", { holder: lostLabel })
      : blockingHolder != null && blockingHolder !== pen.clientId
        ? t("pen.heldBy", { holder: holderLabel })
        : null;
  const penBanner =
    penBannerLabel != null ? (
      <div className="fixed top-2 right-2 z-10 flex items-center gap-2 rounded-lg bg-slate-300 px-2 py-1 text-sm shadow dark:bg-sky-900">
        <span>{penBannerLabel}</span>
        <Button small onClick={handleTakeOver}>
          {t("pen.takeOver")}
        </Button>
      </div>
    ) : null;
  // Presence is keyed by ClientId: phones come and go without ever becoming a
  // Seat. Only a Room shows it; the offline Compass shows no presence UI.
  const presencePanel = roomCode ? (
    <div className="fixed top-14 left-2 z-10 max-w-40 rounded-lg bg-slate-300 px-2 py-1 text-xs shadow dark:bg-sky-900">
      <div>{t("presence.title", { count: presence.length })}</div>
      <ul>
        {presence.map((entry) => (
          <li key={entry.clientId} className="truncate">
            {entry.nickname}
            {entry.clientId === pen.holder ? " ✎" : ""}
          </li>
        ))}
      </ul>
    </div>
  ) : null;

  const toggleRiichiStick = async (ix: number) => {
    if (riichi[ix]) {
      const scores_ = scores.slice();
      scores_[ix] = scores[ix] + 1000;
      const riichi_ = riichi.slice();
      riichi_[ix] = false;
      await Effect.runPromise(db.setGame(id, {
        ...game,
        scores: scores_,
        riichiSticks: riichiSticks - 1,
        riichi: riichi_,
      }));
    } else {
      const scores_ = scores.slice();
      scores_[ix] = scores[ix] - 1000;
      const riichi_ = riichi.slice();
      riichi_[ix] = true;
      await Effect.runPromise(db.setGame(id, {
        ...game,
        scores: scores_,
        riichiSticks: riichiSticks + 1,
        riichi: riichi_,
      }));
    }
  };


  // Each Client sees their own Seat at display position 0 (bottom in the
  // four-way layout, first in the stacked layout), then clockwise. Compute
  // the game Seat index once per display position so the displayed score
  // and the score/winner/riichi handlers for that slot share one index.
  // Without a playerSeat (local Compass) this is the identity mapping.
  const seatCount = seatCountForScores(scores.length);
  const bottomSeatIndex = seatIndexAtDisplayPosition(0, playerSeat, seatCount);
  const rightSeatIndex = seatIndexAtDisplayPosition(1, playerSeat, seatCount);
  const topSeatIndex = seatIndexAtDisplayPosition(2, playerSeat, seatCount);
  const leftSeatIndex = seatIndexAtDisplayPosition(3, playerSeat, seatCount);
  return useFourWayCompass !== "false" ? (
    <div className="relative h-screen w-screen">
      {shareBadge}
      {presencePanel}
      {penBanner}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
        <div className="h-fit w-[min(70vh,70vw)]">
          <ScoreDisplayInCompass
            ix={bottomSeatIndex}
            oldScores={oldScores}
            game={game}
            onScoreClick={() => setScoreUpdater(bottomSeatIndex)}
            onTileClick={() => setWinner(bottomSeatIndex)}
            onRiichiClick={() => void toggleRiichiStick(bottomSeatIndex)}
          />
        </div>
      </div>
      <div className="absolute top-1/2 right-0 -translate-y-1/2">
        <div className="h-[min(70vh,70vw)] w-fit rotate-180">
          <ScoreDisplayInCompass
            vertical
            ix={rightSeatIndex}
            oldScores={oldScores}
            game={game}
            onScoreClick={() => setScoreUpdater(rightSeatIndex)}
            onTileClick={() => setWinner(rightSeatIndex)}
            onRiichiClick={() => void toggleRiichiStick(rightSeatIndex)}
          />
        </div>
      </div>
      <div className="absolute top-0 left-1/2 -translate-x-1/2">
        <div className="h-fit w-[min(70vh,70vw)] rotate-180">
          <ScoreDisplayInCompass
            ix={topSeatIndex}
            oldScores={oldScores}
            game={game}
            onScoreClick={() => setScoreUpdater(topSeatIndex)}
            onTileClick={() => setWinner(topSeatIndex)}
            onRiichiClick={() => void toggleRiichiStick(topSeatIndex)}
          />
        </div>
      </div>
      {settings.sanma == null && (
        <div className="absolute top-1/2 left-0 -translate-y-1/2">
          <div className="h-[min(70vh,70vw)] w-fit">
            <ScoreDisplayInCompass
              vertical
              ix={leftSeatIndex}
              oldScores={oldScores}
              game={game}
              onScoreClick={() => setScoreUpdater(leftSeatIndex)}
              onTileClick={() => setWinner(leftSeatIndex)}
              onRiichiClick={() => void toggleRiichiStick(leftSeatIndex)}
            />
          </div>
        </div>
      )}
      {scoreUpdater != null && (
        <ScoreUpdateDialog
          gameId={id}
          game={game}
          scoreUpdater={scoreUpdater}
          onScoreUpdate={(x) => setOldScores(x)}
          onClose={() => setScoreUpdater(null)}
        />
      )}
      {winner != null && (
        <WinnerDialog
          gameId={id}
          game={game}
          roomCode={roomCode}
          winner={winner}
          onClose={() => setWinner(null)}
        />
      )}
      {openDrawDialog && (
        <DrawDialog
          gameId={id}
          game={game}
          onScoreUpdate={(x) => setOldScores(x)}
          onClose={() => setOpenDrawDialog(false)}
        />
      )}
      {openAdvancedDialog && (
        <AdvancedDialog
          gameId={id}
          game={game}
          onNewRoom={() => setOpenNewRoomDialog(true)}
          onClose={() => setOpenAdvancedDialog(false)}
        />
      )}
      {openNewRoomDialog && newRoomDialog}
      {shareDialog}
      <div
        data-1c1
        className={clsx(
          "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-slate-300 shadow dark:bg-sky-900",
          "portrait:h-[min(min(70vw,70vh),calc(100vh-16rem))] portrait:p-1.5 portrait:lg:h-[min(min(70vw,70vh),calc(100vh-24rem))] portrait:lg:px-2 portrait:lg:py-2",
          "landscape:w-[min(min(70vw,70vh),calc(100vw-16rem))] landscape:p-1.5 landscape:lg:w-[min(min(70vw,70vh),calc(100vw-24rem))] landscape:lg:px-2 landscape:lg:py-2",
        )}
      >
        <div
          className={clsx(
            "flex items-center justify-between gap-4",
            "portrait:h-full portrait:flex-col",
            "landscape:w-full landscape:flex-row",
          )}
        >
          <div
            className={clsx(
              "portrait:mx-2 portrait:-my-2 portrait:rotate-90",
              "flex flex-col items-center justify-center",
            )}
          >
            <TileButton
              onClick={() => {
                setOpenDrawDialog(true);
              }}
              tile={`${roundWind}z`}
            />
          </div>
          <span
            className={clsx(
              "flex items-center justify-between gap-y-2 text-xl lg:text-4xl",
              "portrait:flex-col-reverse portrait:[writing-mode:vertical-lr]",
              "landscape:flex-col",
            )}
          >
            <span>
              {getWindNameTranslated(roundWind)(t)} {round}
            </span>
            <span className="flex flex-row items-center justify-center gap-x-4">
              <span className="flex flex-row items-center justify-center gap-x-2">
                <span
                  className={clsx(
                    "rotate-90 text-slate-900 dark:text-slate-400",
                    "portrait:mr-0.5 portrait:lg:mr-2",
                    "landscape:mt-2 landscape:lg:mt-2",
                  )}
                >
                  ⠿
                </span>
                <span>{repeats}</span>
              </span>
              <span className="flex flex-row items-center justify-center gap-x-2">
                <span
                  className={clsx(
                    "text-red-500 dark:text-red-600",
                    "portrait:mr-0.5 portrait:lg:mr-2",
                  )}
                >
                  ●
                </span>
                <span>{riichiSticks}</span>
              </span>
            </span>
          </span>
          <div
            className={clsx(
              "flex gap-2",
              "portrait:flex-row-reverse",
              "landscape:flex-col",
            )}
          >
            <div className="portrait:hidden">
              <CircleButton
                onClick={() => {
                  leave();
                }}
              >
                <HiArrowLeft />
              </CircleButton>
            </div>
            <div className="landscape:hidden">
              <CircleButton
                onClick={() => {
                  leave();
                }}
              >
                <HiArrowUp />
              </CircleButton>
            </div>
            <CircleButton
              onClick={() => {
                setOpenAdvancedDialog(true);
              }}
            >
              <HiCog />
            </CircleButton>
          </div>
        </div>
      </div>
    </div>
  ) : (
    <div className="flex flex-row justify-center">
      {shareBadge}
      {presencePanel}
      {penBanner}
      <div className="h-screen w-full overflow-y-auto">
        <div className="flex min-h-screen w-full flex-col items-center justify-center gap-y-2 p-2">
          <div
            data-1c1
            className="h-fit w-[min(70vh,70vw)] rounded-xl bg-slate-300 p-1.5 shadow lg:px-2 lg:py-2 dark:bg-sky-900"
          >
            <div className="flex w-full flex-row items-center justify-between gap-4">
              <div className="flex flex-col items-center justify-center">
                <TileButton
                  onClick={() => {
                    setOpenDrawDialog(true);
                  }}
                  tile={`${roundWind}z`}
                />
              </div>
              <span className="flex flex-col items-center justify-between gap-y-2 text-xl lg:text-4xl">
                <span>
                  {getWindNameTranslated(roundWind)(t)} {round}
                </span>
                <span className="flex flex-row items-center justify-center gap-x-4">
                  <span className="flex flex-row items-center justify-center gap-x-2">
                    <span className="mt-2 rotate-90 text-slate-900 lg:mt-2 dark:text-slate-400">
                      ⠿
                    </span>
                    <span>{repeats}</span>
                  </span>
                  <span className="flex flex-row items-center justify-center gap-x-2">
                    <span className="text-red-500 dark:text-red-600">●</span>
                    <span>{riichiSticks}</span>
                  </span>
                </span>
              </span>
              <div className="flex flex-col gap-2">
                <CircleButton
                  onClick={() => {
                    leave();
                  }}
                >
                  <HiArrowLeft />
                </CircleButton>
                <CircleButton
                  onClick={() => {
                    setOpenAdvancedDialog(true);
                  }}
                >
                  <HiCog />
                </CircleButton>
              </div>
            </div>
          </div>
          <div className="h-fit w-[min(70vh,70vw)]">
            <ScoreDisplayInCompass
              ix={bottomSeatIndex}
              oldScores={oldScores}
              game={game}
              onScoreClick={() => setScoreUpdater(bottomSeatIndex)}
              onTileClick={() => setWinner(bottomSeatIndex)}
              onRiichiClick={() => void toggleRiichiStick(bottomSeatIndex)}
              playerLabel={`P${bottomSeatIndex + 1}`}
            />
          </div>
          <div className="h-fit w-[min(70vh,70vw)]">
            <ScoreDisplayInCompass
              ix={rightSeatIndex}
              oldScores={oldScores}
              game={game}
              onScoreClick={() => setScoreUpdater(rightSeatIndex)}
              onTileClick={() => setWinner(rightSeatIndex)}
              onRiichiClick={() => void toggleRiichiStick(rightSeatIndex)}
              playerLabel={`P${rightSeatIndex + 1}`}
            />
          </div>
          <div className="h-fit w-[min(70vh,70vw)]">
            <ScoreDisplayInCompass
              ix={topSeatIndex}
              oldScores={oldScores}
              game={game}
              onScoreClick={() => setScoreUpdater(topSeatIndex)}
              onTileClick={() => setWinner(topSeatIndex)}
              onRiichiClick={() => void toggleRiichiStick(topSeatIndex)}
              playerLabel={`P${topSeatIndex + 1}`}
            />
          </div>
          {settings.sanma == null && (
            <div className="h-fit w-[min(70vh,70vw)]">
              <ScoreDisplayInCompass
                ix={leftSeatIndex}
                oldScores={oldScores}
                game={game}
                onScoreClick={() => setScoreUpdater(leftSeatIndex)}
                onTileClick={() => setWinner(leftSeatIndex)}
                onRiichiClick={() => void toggleRiichiStick(leftSeatIndex)}
                playerLabel={`P${leftSeatIndex + 1}`}
              />
            </div>
          )}
        </div>
      </div>
      {scoreUpdater != null && (
        <ScoreUpdateDialog
          gameId={id}
          game={game}
          scoreUpdater={scoreUpdater}
          onScoreUpdate={(x) => setOldScores(x)}
          onClose={() => setScoreUpdater(null)}
        />
      )}
      {winner != null && (
        <WinnerDialog
          gameId={id}
          game={game}
          roomCode={roomCode}
          winner={winner}
          onClose={() => setWinner(null)}
        />
      )}
      {openDrawDialog && (
        <DrawDialog
          gameId={id}
          game={game}
          onScoreUpdate={(x) => setOldScores(x)}
          onClose={() => setOpenDrawDialog(false)}
        />
      )}
      {openAdvancedDialog && (
        <AdvancedDialog
          gameId={id}
          game={game}
          onNewRoom={() => setOpenNewRoomDialog(true)}
          onClose={() => setOpenAdvancedDialog(false)}
        />
      )}
      {openNewRoomDialog && newRoomDialog}
      {shareDialog}
    </div>
  );
}

function ScoreDisplayInCompass({
  game,
  ix,
  oldScores,
  vertical = false,
  onScoreClick,
  onTileClick,
  onRiichiClick,
  playerLabel,
}: {
  game: Game;
  ix: number;
  oldScores?: number[];
  vertical?: boolean;
  onScoreClick?: () => void;
  onTileClick?: () => void;
  onRiichiClick?: () => void;
  playerLabel?: string;
}) {
  const { bottomWind, scores, riichi, settings } = game;
  return (
    <ScoreDisplay
      vertical={vertical}
      score={scores[ix]}
      oldScore={oldScores?.[ix]}
      riichi={riichi[ix]}
      isSanma={settings.sanma != null}
      seatWind={nextWind(bottomWind, ix, settings.sanma != null)}
      onScoreClick={onScoreClick}
      onTileClick={onTileClick}
      onRiichiClick={onRiichiClick}
      playerLabel={playerLabel}
    />
  );
}
