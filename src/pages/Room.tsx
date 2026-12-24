import { Effect } from "effect";
import { useEffect, useMemo, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { isRoomCode, nicknameOf, type Wind } from "../../shared/room";
import Button from "../components/Button";
import { SeatLobby } from "../components/home/SeatLobby";
import {
  acquireRoomRepository,
  closeRoomRepository,
  releaseRoomRepository,
  retainRoomRepository,
} from "../data/roomSession";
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
  const repository = useMemo(
    () => acquireRoomRepository(code, proposedSeat),
    [code, proposedSeat],
  );
  useEffect(() => {
    retainRoomRepository(repository);
    return () => releaseRoomRepository(repository);
  }, [repository]);
  const status = repository.useStatus();
  const seatAssignments = repository.useSeats();
  const presence = repository.usePresence();
  const game = repository.useGame(`room:${code}`);
  // Hoisted above every early return: usePen is a hook, and calling it only
  // on the non-error path changed the hook count when status flipped (#35).
  const pen = repository.usePen();
  // A sanma Game has three Seats, so its Lobby must complete at three —
  // hardcoding four would strand a sanma Room in the Lobby forever.
  const totalSeats = seatCountForScores(game?.ok ? game.value.scores.length : undefined);
  const { t } = useTranslation();
  const navigate = useNavigate();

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
    status.t === "error" ||
    status.t === "protocol-mismatch"
  ) {
    return (
      <RoomError
        code={code}
        message={
          status.t === "not-found"
            ? "compass.roomDoesNotExist"
            : status.t === "expired"
              ? "compass.roomExpired"
              : status.t === "protocol-mismatch"
                ? "compass.roomProtocolMismatch"
                : "compass.roomUnavailable"
        }
      />
    );
  }

  if (status.t === "nickname-required") {
    return (
      <NicknamePrompt onSubmit={(nickname) => repository.setNickname(nickname)} />
    );
  }
  // Find the current client's seat assignment (for Compass playerSeat prop)
  const playerSeat = seatAssignments.find(
    (assignment) => assignment.clientId === pen.clientId
  )?.seat;

  // Show SeatLobby if any seats are empty; show Compass once every Seat in
  // this Game (three for sanma, four for yonma) is occupied AND this Client
  // holds one of them. A seat-less Client in a full Room waits in the Lobby
  // instead: mounting the Compass with playerSeat undefined would render
  // East at the bottom as if it were theirs, and taps could target East
  // instead of their own Seat (#48).
  const showSeatLobby =
    playerSeat === undefined || seatAssignments.length < totalSeats;

  // Derive isPenHolder: check if current client holds the Pen
  const isPenHolder = pen.clientId != null && pen.holder === pen.clientId && pen.holder != null;

  // Load device nickname from localStorage; default to empty string
  const deviceNickname = readDeviceNickname() ?? "";

  if (showSeatLobby) {
    const occupiedSeats = seatAssignments.map((assignment) => ({
      seat: assignment.seat,
      clientId: assignment.clientId,
      nickname:
        presence.find((entry) => entry.clientId === assignment.clientId)
          ?.nickname ?? null,
    }));

    return (
      <>
        <Toaster position="top-center" />
        <SeatLobby
          code={code}
          occupiedSeats={occupiedSeats}
          ownClientId={pen.clientId}
          deviceNickname={deviceNickname}
          isPenHolder={isPenHolder}
          penHolderName={nicknameOf(presence, pen.holder)}
          totalSeats={totalSeats}
          error={seatError}
          onSeatSelected={(seat: Wind) => {
            setSeatError(null);
            setProposedSeat(seat);
            writeDeviceSeat(seat); // issue #19: persist seat to localStorage
            // issue #24: auto-acquire pen on seat selection; a rapid second
            // selection supersedes this acquire instead of being blocked.
            void Effect.runPromise(repository.acquirePen()).then((result) => {
              if (!result.ok && result.superseded) {
                toast.error(t("pen.superseded"));
              }
            });
          }}
        />
      </>
    );
  }

  return (
    <DbContext.Provider value={repository}>
      <Toaster position="top-center" />
      <Compass
        gameId={`room:${code}`}
        roomCode={code}
        playerSeat={playerSeat}
        onLeave={() => {
          closeRoomRepository(repository);
          const state: CompassState = { t: "load", id: "$tools" };
          void navigate("/compass", { state, replace: true });
        }}
      />
      {status.t === "reconnecting" ? (
        <>
          {/* A dropped Client is a Viewer: the stale board stays visible but
              nothing on it can be tapped until the server resyncs. */}
          <div className="fixed inset-0 z-20 cursor-wait" aria-hidden="true" />
          <div className="fixed top-2 left-1/2 z-30 -translate-x-1/2 border border-rule bg-surface px-3 py-1 text-sm text-ink">
            {t("compass.reconnecting")}
          </div>
        </>
      ) : null}
    </DbContext.Provider>
  );
}

// The in-flow answer to a nickname-required status (#35): the same
// trim-and-require rule as the join dialogs, saved to this device before
// the repository joins.
function NicknamePrompt({ onSubmit }: { onSubmit: (nickname: string) => void }) {
  const { t } = useTranslation();
  const [nickname, setNickname] = useState("");
  const label = nickname.trim();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-y-4 bg-bg text-ink">
      <form
        className="flex w-full max-w-xl flex-col items-center justify-center gap-y-2 border border-rule bg-surface px-4 py-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (label) {
            onSubmit(label);
          }
        }}
      >
        <div className="text-lg">{t("compass.nicknameRequired")}</div>
        <label className="flex flex-col items-center justify-center gap-y-1">
          <span className="text-lg">{t("home.nickname")}</span>
          <input
            autoFocus
            value={nickname}
            maxLength={32}
            placeholder={t("home.nicknamePlaceholder")}
            className="h-12 w-64 border border-rule bg-surface p-2 text-center text-xl text-ink"
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>
        <Button
          small
          disabled={!label}
          onClick={() => {
            if (label) {
              onSubmit(label);
            }
          }}
        >
          {t("common.continue")}
        </Button>
      </form>
    </div>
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
    | "compass.roomUnavailable"
    | "compass.roomProtocolMismatch";
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const expired = message === "compass.roomExpired";
  const reload = message === "compass.roomProtocolMismatch";
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-y-4 bg-bg text-ink">
      <div className="border border-rule bg-surface px-4 py-4 font-mono">{t(message, { code })}</div>
      <Button
        onClick={() => {
          if (reload) {
            window.location.reload();
          } else if (expired) {
            const state: CompassState = { t: "load", id: "$tools" };
            void navigate("/compass", { state, replace: true });
          } else {
            void navigate("/", { replace: true });
          }
        }}
      >
        {reload
          ? t("compass.reload")
          : expired
            ? t("compass.backToCompass")
            : t("common.continue")}
      </Button>
    </div>
  );
}

