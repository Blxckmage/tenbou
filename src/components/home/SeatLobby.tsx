import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { type Wind } from "../../../shared/room";
import { getWindSymbolTranslated } from "../../lib/hand";
import { windsForSeatCount } from "../../lib/seat";
import Button from "../Button";

export interface SeatLobbyProps {
  code: string;
  occupiedSeats: Array<{ seat: Wind; nickname: string | null }>;
  deviceNickname: string;
  isPenHolder: boolean;
  onSeatSelected: (seat: Wind) => void | Promise<void>;
  onGameReady: () => void;
  error?: string | null;
  // Seats in this Game: three for sanma, four for yonma (GLOSSARY.md, `Seat`).
  totalSeats?: 3 | 4;
}

export function SeatLobby({
  code,
  occupiedSeats,
  deviceNickname,
  isPenHolder,
  onSeatSelected,
  onGameReady,
  error: externalError,
  totalSeats = 4,
}: SeatLobbyProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState<Wind | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const seats = windsForSeatCount(totalSeats);
  const occupiedCount = occupiedSeats.length;
  const allSeatsOccupied = occupiedCount === totalSeats;
  const remainingSeats = totalSeats - occupiedCount;

  // Clear error when externalError changes
  useEffect(() => {
    if (externalError) {
      setLoading(false);
    }
  }, [externalError]);

  const handleSeatClick = async (seat: Wind) => {
    if (loading || occupiedSeats.some((s) => s.seat === seat)) {
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedSeat(seat);
    try {
      await onSeatSelected(seat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setLoading(false);
    }
  };

  const handleGameReady = () => {
    if (allSeatsOccupied && isPenHolder) {
      onGameReady();
    }
  };

  const handleBack = () => {
    navigate(-1);
  };

  const handleCopyCode = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shownError = externalError ?? error;
  const userSeat = occupiedSeats.find(
    (s) => s.nickname === deviceNickname
  );

  const getStatusMessage = () => {
    if (allSeatsOccupied) {
      return t("home.gameReady");
    }
    return t("home.waitingForPlayers", { count: remainingSeats });
  };

  const getStartButtonLabel = () => {
    if (!allSeatsOccupied) {
      return t("common.waiting");
    }
    if (!isPenHolder) {
      return t("home.hostWillStart");
    }
    return t("home.startGame");
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-y-6 bg-slate-100 px-4 py-8 dark:bg-gray-900">
      {/* Room Code Section */}
      <div className="flex flex-col items-center gap-y-2">
        <p className="text-sm text-gray-700 dark:text-gray-300">{t("home.roomCode")}</p>
        <div className="flex items-center gap-x-3">
          <code className="rounded bg-white px-4 py-2 font-mono text-2xl font-bold text-gray-900 dark:bg-gray-800 dark:text-gray-100">
            {code}
          </code>
          <button
            onClick={handleCopyCode}
            className={`rounded px-3 py-2 text-white transition-colors ${
              copied
                ? "bg-green-500 dark:bg-green-600"
                : "bg-blue-500 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700"
            }`}
            title={t("home.copyCode")}
          >
            {copied ? "✓" : "📋"}
          </button>
        </div>
      </div>

      {/* Join Progress */}
      <div className="text-center">
        <p className="text-lg font-semibold text-gray-900 dark:text-white">{t("home.joinProgress", { joined: occupiedCount, total: totalSeats })}</p>
        {userSeat && (
          <p className="text-sm text-gray-700 dark:text-gray-300">{t("home.youAre", { name: deviceNickname })}</p>
        )}
      </div>

      {/* Seat Grid */}
      <div className="grid grid-cols-2 gap-6">
        {seats.map((seat) => {
          const occupant = occupiedSeats.find((assignment) => assignment.seat === seat);
          const isOccupied = occupant !== undefined;
          const isSelected = selectedSeat === seat;
          const isUserSeat = userSeat?.seat === seat || (selectedSeat === seat && loading);

          return (
            <button
              key={seat}
              onClick={() => void handleSeatClick(seat)}
              disabled={isOccupied || loading}
              className={`flex h-28 w-28 flex-col items-center justify-center rounded-xl transition-all ${
                isOccupied
                  ? "cursor-not-allowed bg-gray-400 text-gray-700 dark:bg-gray-700 dark:text-gray-300"
                  : isSelected
                    ? "cursor-wait border-4 border-blue-500 bg-blue-100 dark:border-blue-400 dark:bg-blue-900"
                    : isUserSeat
                      ? "cursor-pointer border-2 border-green-500 bg-green-50 dark:border-green-400 dark:bg-green-900"
                      : "cursor-pointer bg-slate-200 hover:bg-slate-300 dark:bg-sky-800 dark:hover:bg-sky-700"
              }`}
            >
              <div className="text-4xl font-bold">{getWindSymbolTranslated(seat)(t)}</div>
              <div className="mt-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
                {isOccupied ? occupant.nickname || t("home.occupied") : t("home.free")}
              </div>
              {loading && isSelected && <div className="animate-spin text-2xl">⟳</div>}
            </button>
          );
        })}
      </div>

      {/* Status Message */}
      <div className="text-center">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{getStatusMessage()}</p>
        {!isPenHolder && allSeatsOccupied && (
          <p className="text-xs text-amber-600 dark:text-amber-400">{t("home.hostWillStart")}</p>
        )}
      </div>

      {/* Error Message */}
      {shownError && (
        <div className="rounded bg-red-100 px-4 py-2 text-sm text-red-700 dark:bg-red-900 dark:text-red-200">
          {shownError}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex gap-x-3">
        <Button
          onClick={handleGameReady}
          disabled={!allSeatsOccupied || !isPenHolder || loading}
        >
          {getStartButtonLabel()}
        </Button>
        <Button onClick={handleBack}>
          {t("common.back")}
        </Button>
      </div>
    </div>
  );
}
