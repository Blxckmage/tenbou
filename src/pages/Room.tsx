import { Effect } from "effect";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { isRoomCode, type Wind } from "../../shared/room";
import Button from "../components/Button";
import { SeatLobby } from "../components/home/SeatLobby";
import { remoteRepository } from "../data/remote";
import { readDeviceNickname } from "../lib/nickname";
import { isValidWind, readDeviceSeat, seatCountForScores,writeDeviceSeat } from "../lib/seat";
import { type CompassState } from "../lib/states";
import { DbContext } from "../providers/DbProvider";
import Compass from "./Compass";

export default function Room() {
  const { code = "" } = useParams();
  if (!isRoomCode(code)) {
    return <RoomError code={code} message="compass.roomDoesNotExist" />;
  }
  return <RoomView code={code} />;
}

function RoomView({ code }: { code: string }) {
  const [seatError, setSeatError] = useState<string | null>(null);
  
  // Initialize proposedSeat from localStorage (issue #19)
  const [proposedSeat, setProposedSeat] = useState<Wind | undefined>(() => {
    const saved = readDeviceSeat();
    return saved && isValidWind(saved) ? saved : undefined;
  });
  const repository = useMemo(() => remoteRepository(code, proposedSeat), [code, proposedSeat]);
  useEffect(() => () => repository.close(), [repository]);
  const status = repository.useStatus();
  const seatAssignments = repository.useSeats();
  const presence = repository.usePresence();
  const game = repository.useGame(`room:${code}`);
  // A sanma Game has three Seats, so its Lobby must complete at three —
  // hardcoding four would strand a sanma Room in the Lobby forever.
  const totalSeats = seatCountForScores(game?.ok ? game.value.scores.length : undefined);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const created = (location.state as { created?: boolean } | null)?.created;

  // Clear seat error when status changes
  useEffect(() => {
    if (status.t === "seat-taken") {
      setSeatError(t("home.seatTaken"));
    } else {
      setSeatError(null);
    }
  }, [status.t, t]);

  if (
    status.t === "not-found" ||
    status.t === "expired" ||
    status.t === "error"
  ) {
    return (
      <RoomError
        code={code}
        message={
          status.t === "not-found"
            ? "compass.roomDoesNotExist"
            : status.t === "expired"
              ? "compass.roomExpired"
              : "compass.roomUnavailable"
        }
      />
    );
  }
  // Show SeatLobby if any seats are empty; show Compass once every Seat in
  // this Game (three for sanma, four for yonma) is occupied.
  const showSeatLobby = seatAssignments.length < totalSeats;

  // Derive isPenHolder: check if current client holds the Pen
  const pen = repository.usePen();
  const isPenHolder = pen.clientId != null && pen.holder === pen.clientId && pen.holder != null;

  // Load device nickname from localStorage; default to empty string
  const deviceNickname = readDeviceNickname() ?? "";

  // Find the current client's seat assignment (for Compass playerSeat prop)
  const playerSeat = seatAssignments.find(
    (assignment) => assignment.clientId === pen.clientId
  )?.seat;

  if (showSeatLobby) {
    const occupiedSeats = seatAssignments.map((assignment) => ({
      seat: assignment.seat,
      nickname:
        presence.find((entry) => entry.clientId === assignment.clientId)
          ?.nickname ?? null,
    }));

    return (
      <SeatLobby
        code={code}
        occupiedSeats={occupiedSeats}
        deviceNickname={deviceNickname}
        isPenHolder={isPenHolder}
        totalSeats={totalSeats}
        error={seatError}
        onSeatSelected={(seat: Wind) => {
          setSeatError(null);
          setProposedSeat(seat);
          writeDeviceSeat(seat); // issue #19: persist seat to localStorage
          void Effect.runPromise(repository.acquirePen()); // issue #24: auto-acquire pen on seat selection
        }}
        onGameReady={() => {
          void navigate(`/room/${code}`, {
            state: { created },
          });
        }}
      />
    );
  }

  return (
    <DbContext.Provider value={repository}>
      <Compass
        gameId={`room:${code}`}
        roomCode={code}
        playerSeat={playerSeat}
        initialShare={created}
        onLeave={() => {
          repository.close();
          const state: CompassState = { t: "load", id: "$tools" };
          void navigate("/compass", { state, replace: true });
        }}
      />
      {status.t === "reconnecting" ? (
        <>
          {/* A dropped Client is a Viewer: the stale board stays visible but
              nothing on it can be tapped until the server resyncs. */}
          <div className="fixed inset-0 z-20 cursor-wait" aria-hidden="true" />
          <div className="fixed top-2 left-1/2 z-30 -translate-x-1/2 rounded-lg bg-amber-300 px-3 py-1 text-sm text-black shadow">
            {t("compass.reconnecting")}
          </div>
        </>
      ) : null}
    </DbContext.Provider>
  );
}

function RoomError({
  code,
  message,
}: {
  code: string;
  message:
    | "compass.roomDoesNotExist"
    | "compass.roomExpired"
    | "compass.roomUnavailable";
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const expired = message === "compass.roomExpired";
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-y-4 bg-slate-200 text-black dark:bg-gray-900 dark:text-white">
      <div className="font-mono">{t(message, { code })}</div>
      <Button
        onClick={() => {
          if (expired) {
            const state: CompassState = { t: "load", id: "$tools" };
            void navigate("/compass", { state, replace: true });
          } else {
            void navigate("/", { replace: true });
          }
        }}
      >
        {expired ? t("compass.backToCompass") : t("common.continue")}
      </Button>
    </div>
  );
}

