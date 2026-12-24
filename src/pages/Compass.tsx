import { Effect } from "effect";
import clsx from "clsx";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { HiArrowLeft, HiCog } from "react-icons/hi";
import { useLocation, useNavigate } from "react-router-dom";

import { type Game } from "../../shared/game";
import { nicknameOf, type Wind } from "../../shared/room";
import Button from "../components/Button";
import Tile from "../components/Tile";
import CircleButton from "../components/CircleButton";
import { AdvancedDialog } from "../components/compass/AdvancedDialog";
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
    <div className="h-dvh min-h-dvh w-screen bg-bg text-ink">
      {game == null ? (
        <div className="flex h-screen w-screen flex-col items-center justify-center">
          <div className="loading-spinner h-24 w-24 fill-ink">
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
  const fourWay = useFourWayCompass === "true";
  const [openShareDialog, setOpenShareDialog] = useState(false);

  const leave = () => {
    if (onLeave) {
      onLeave();
    } else {
      void navigate("/", { replace: true });
    }
  };

  const shareBadge = roomCode ? (
    <button
      type="button"
      className="min-h-11 shrink-0 border border-rule bg-surface px-2 font-mono text-sm tabular-nums text-ink"
      onClick={() => setOpenShareDialog(true)}
    >
      {roomCode}
    </button>
  ) : null;
  const { roundWind, round, repeats, scores, riichi, riichiSticks, settings } =
    game;

  const [oldScores, setOldScores] = useState<number[] | undefined>(
    locState.oldScores,
  );
  const [scoreUpdater, setScoreUpdater] = useState<number | null>(null);
  const [winner, setWinner] = useState<number | null>(null);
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
  const seats = db.useSeats();
  const shareDialog =
    openShareDialog && roomCode ? (
      <ShareRoomDialog
        code={roomCode}
        phones={presence}
        penHolder={pen.holder}
        onClose={() => setOpenShareDialog(false)}
      />
    ) : null;
  const nicknameForSeat = (ix: number) => {
    if (!roomCode) {
      return undefined;
    }
    const seat = String(ix + 1);
    const assignment = seats.find((entry) => entry.seat === seat);
    if (!assignment) {
      return undefined;
    }
    return (
      presence.find((entry) => entry.clientId === assignment.clientId)
        ?.nickname ?? undefined
    );
  };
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
      <div
        data-pen-banner
        className={clsx(
          "flex shrink-0 items-center justify-between gap-2 bg-surface px-3 text-sm text-ink",
          fourWay ? "h-11 w-full py-0" : "border-b border-rule py-1",
        )}
      >
        <span className="min-w-0 truncate">{penBannerLabel}</span>
        <Button
          small
          className="!h-11 !max-h-11 !min-h-11 !w-auto shrink-0 !px-3 !py-0 !text-base whitespace-nowrap lg:!min-h-11 lg:!text-base"
          onClick={handleTakeOver}
        >
          {t("pen.takeOver")}
        </Button>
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
  const displaySlots = (
    [
      {
        position: 0,
        outerClass: "absolute bottom-0 left-1/2 -translate-x-1/2",
        innerClass: "h-fit w-[min(70vh,calc(100vw-1rem))]",
        vertical: false,
      },
      {
        position: 1,
        outerClass: "absolute top-1/2 right-2 -translate-y-1/2",
        innerClass: "h-[min(70vh,70vw)] w-fit rotate-180",
        vertical: true,
      },
      {
        position: 2,
        outerClass: "absolute top-0 left-1/2 -translate-x-1/2",
        innerClass: "h-fit w-[min(70vh,calc(100vw-1rem))] rotate-180",
        vertical: false,
      },
      {
        position: 3,
        outerClass: "absolute top-1/2 left-2 -translate-y-1/2",
        innerClass: "h-[min(70vh,70vw)] w-fit",
        vertical: true,
      },
    ] as const
  ).map((slot) => ({
    ...slot,
    ix: seatIndexAtDisplayPosition(slot.position, playerSeat, seatCount),
  }));

  const roundHead = (
    <div className="flex h-16 w-full items-center justify-between gap-2 border-b border-rule bg-surface px-2">
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex h-12 w-12 items-center justify-center overflow-hidden border border-grid bg-surface p-0.5">
          <Tile tile={`${roundWind}z`} fit />
        </div>
        {shareBadge}
      </div>
      <div className="flex min-w-0 flex-col items-center">
        <span className="whitespace-nowrap text-xl font-semibold leading-tight">
          {getWindNameTranslated(roundWind)(t)} {round}
        </span>
        <span className="flex items-center gap-3 font-mono text-base tabular-nums">
          <span className="text-honba">{repeats}</span>
          <span className="riichi-counter-ink">{riichiSticks}</span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <CircleButton aria-label={t("common.back")} onClick={leave}>
          <HiArrowLeft />
        </CircleButton>
        <CircleButton
          aria-label={t("compass.otherActions")}
          onClick={() => setOpenAdvancedDialog(true)}
        >
          <HiCog />
        </CircleButton>
      </div>
    </div>
  );

  return fourWay ? (
    <div className="relative h-dvh min-h-dvh w-screen overflow-hidden" data-compass-layout="four-way">
      {penBanner ? (
        <div className="absolute top-0 right-0 left-0 z-10 flex h-12 items-center gap-2 border-b border-rule bg-surface px-1">
          {shareBadge}
          <div className="flex h-11 min-w-0 flex-1 items-center">{penBanner}</div>
        </div>
      ) : (
        shareBadge && (
          <div className="absolute top-1 left-1 z-10">{shareBadge}</div>
        )
      )}
      {displaySlots.map((slot) =>
        slot.position === 3 && settings.sanma != null ? null : (
          <div
            key={slot.position}
            className={
              slot.position === 0
                ? "pointer-events-none absolute right-0 bottom-0 left-0 flex justify-center"
                : slot.position === 2
                  ? clsx(
                      "pointer-events-none absolute right-0 left-0 flex justify-center",
                      penBanner ? "top-12" : "top-0",
                      roomCode && !penBanner && "portrait:pl-[4.75rem]",
                    )
                  : slot.position === 1
                    ? clsx(
                        "pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 portrait:translate-y-0",
                        penBanner
                          ? "portrait:top-36 portrait:bottom-32"
                          : "portrait:top-32 portrait:bottom-32",
                      )
                    : clsx(
                        "pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 portrait:translate-y-0",
                        penBanner
                          ? "portrait:top-36 portrait:bottom-32"
                          : "portrait:top-32 portrait:bottom-32",
                      )
            }
          >
            <div
              className={clsx(
                "pointer-events-auto",
                slot.vertical
                  ? "w-fit portrait:h-full landscape:h-[min(70vh,70vw)]"
                  : "w-full max-w-[28rem]",
              )}
            >
              <div
                className={clsx(
                  slot.vertical && "portrait:h-full",
                  (slot.position === 1 || slot.position === 2) && "rotate-180",
                )}
              >
                <ScoreDisplayInCompass
                  vertical={slot.vertical}
                  tileFirst={slot.vertical && slot.position === 3}
                  ix={slot.ix}
                  oldScores={oldScores}
                  game={game}
                  ownSeat={slot.position === 0}
                  markOwnSeat={slot.position === 0}
                  compact={Boolean(roomCode) && slot.position === 2}
                  playerLabel={nicknameForSeat(slot.ix)}
                  onScoreClick={() => setScoreUpdater(slot.ix)}
                  onTileClick={() => setWinner(slot.ix)}
                  onRiichiClick={() => void toggleRiichiStick(slot.ix)}
                />
              </div>
            </div>
          </div>
        ),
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
          "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border border-rule bg-surface",
          "portrait:flex portrait:w-[136px] portrait:flex-col portrait:items-center portrait:gap-1.5 portrait:p-2",
          "landscape:w-[min(min(70vw,70vh),calc(100vw-16rem))] landscape:p-1.5 landscape:lg:w-[min(min(70vw,70vh),calc(100vw-24rem))] landscape:lg:px-2 landscape:lg:py-2",
        )}
      >
        <div className="hidden w-full flex-col items-center gap-1.5 portrait:flex">
          <div className="flex h-12 w-12 items-center justify-center overflow-hidden border border-grid bg-surface p-0.5">
            <Tile tile={`${roundWind}z`} fit />
          </div>
          <span className="text-xl font-semibold leading-tight">
            {getWindNameTranslated(roundWind)(t)} {round}
          </span>
          <span className="flex items-center gap-3 font-mono text-base tabular-nums">
            <span className="text-honba">{repeats}</span>
            <span className="riichi-counter-ink">{riichiSticks}</span>
          </span>
          <div className="flex flex-row gap-2">
            <CircleButton aria-label={t("common.back")} onClick={leave}>
              <HiArrowLeft />
            </CircleButton>
            <CircleButton
              aria-label={t("compass.otherActions")}
              onClick={() => setOpenAdvancedDialog(true)}
            >
              <HiCog />
            </CircleButton>
          </div>
        </div>
        <div className="hidden w-full items-center justify-between gap-4 landscape:flex">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden border border-grid bg-surface p-1.5">
            <Tile tile={`${roundWind}z`} fit />
          </div>
          <span className="flex flex-col items-center justify-between gap-y-2 text-xl lg:text-4xl">
            <span>
              {getWindNameTranslated(roundWind)(t)} {round}
            </span>
            <span className="flex flex-row items-center justify-center gap-x-4 font-mono tabular-nums">
              <span className="flex flex-row items-center justify-center gap-x-2 text-honba">
                <span className="mt-2 rotate-90">⠿</span>
                <span>{repeats}</span>
              </span>
              <span className="riichi-counter-ink flex flex-row items-center justify-center gap-x-2">
                <span>●</span>
                <span>{riichiSticks}</span>
              </span>
            </span>
          </span>
          <div className="flex flex-col gap-2">
            <CircleButton aria-label={t("common.back")} onClick={leave}>
              <HiArrowLeft />
            </CircleButton>
            <CircleButton
              aria-label={t("compass.otherActions")}
              onClick={() => setOpenAdvancedDialog(true)}
            >
              <HiCog />
            </CircleButton>
          </div>
        </div>
      </div>
    </div>
  ) : (
    <div className="flex h-dvh min-h-dvh flex-col" data-compass-layout="stacked">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
        {roundHead}
        {penBanner}
        <div className="flex min-h-0 flex-[3] flex-col">
          {displaySlots
            .filter((slot) => slot.position !== 0)
            .filter((slot) => !(slot.position === 3 && settings.sanma != null))
            .map((slot) => (
              <div key={slot.position} className="flex min-h-0 flex-1 flex-col">
                <ScoreDisplayInCompass
                  ix={slot.ix}
                  oldScores={oldScores}
                  game={game}
                  playerLabel={nicknameForSeat(slot.ix)}
                  onScoreClick={() => setScoreUpdater(slot.ix)}
                  onTileClick={() => setWinner(slot.ix)}
                  onRiichiClick={() => void toggleRiichiStick(slot.ix)}
                />
              </div>
            ))}
        </div>
        <div className="flex min-h-0 flex-[2] flex-col border-t-2 border-t-rule bg-own-seat">
          <ScoreDisplayInCompass
            ix={displaySlots[0].ix}
            oldScores={oldScores}
            game={game}
            ownSeat
            markOwnSeat
            playerLabel={nicknameForSeat(displaySlots[0].ix)}
            onScoreClick={() => setScoreUpdater(displaySlots[0].ix)}
            onTileClick={() => setWinner(displaySlots[0].ix)}
            onRiichiClick={() => void toggleRiichiStick(displaySlots[0].ix)}
          />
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
  tileFirst = false,
  ownSeat = false,
  markOwnSeat = false,
  compact = false,
  onScoreClick,
  onTileClick,
  onRiichiClick,
  playerLabel,
}: {
  game: Game;
  ix: number;
  oldScores?: number[];
  vertical?: boolean;
  tileFirst?: boolean;
  ownSeat?: boolean;
  markOwnSeat?: boolean;
  compact?: boolean;
  onScoreClick?: () => void;
  onTileClick?: () => void;
  onRiichiClick?: () => void;
  playerLabel?: string;
}) {
  const { bottomWind, scores, riichi, settings } = game;
  return (
    <ScoreDisplay
      vertical={vertical}
      tileFirst={tileFirst}
      score={scores[ix]}
      oldScore={oldScores?.[ix]}
      riichi={riichi[ix]}
      isSanma={settings.sanma != null}
      seatWind={nextWind(bottomWind, ix, settings.sanma != null)}
      ownSeat={ownSeat}
      markOwnSeat={markOwnSeat}
      compact={compact}
      onScoreClick={onScoreClick}
      onTileClick={onTileClick}
      onRiichiClick={onRiichiClick}
      playerLabel={playerLabel}
    />
  );
}
