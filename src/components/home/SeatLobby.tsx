import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { HiCheck, HiClipboardCopy } from "react-icons/hi";
import { useNavigate } from "react-router-dom";

import { type Wind } from "../../../shared/room";
import { getWindSymbolTranslated } from "../../lib/hand";
import { windsForSeatCount } from "../../lib/seat";
import Button from "../Button";

export interface SeatLobbyProps {
  code: string;
  occupiedSeats: Array<{
    seat: Wind;
    clientId: string;
    nickname: string | null;
  }>;
  ownClientId: string | null;
  deviceNickname: string;
  isPenHolder: boolean;
  penHolderName: string | null;
  onSeatSelected: (seat: Wind) => void | Promise<void>;
  error?: string | null;
  // Seats in this Game: three for sanma, four for yonma (GLOSSARY.md, `Seat`).
  totalSeats?: 3 | 4;
}

export function SeatLobby({
  code,
  occupiedSeats,
  ownClientId,
  deviceNickname,
  isPenHolder,
  penHolderName,
  onSeatSelected,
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

  const handleBack = () => {
    navigate(-1);
  };

  const handleCopyCode = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shownError = externalError ?? error;
  // Own Seat is by ClientId, never by Nickname: two phones may share one.
  const userSeat = occupiedSeats.find(
    (s) => ownClientId != null && s.clientId === ownClientId,
  );

  const getStatusMessage = () => {
    if (allSeatsOccupied) {
      return t("home.gameReady");
    }
    return t("home.waitingForPlayers", { count: remainingSeats });
  };

  return (
    <div className="flex min-h-screen flex-col items-center bg-bg px-4 py-8 text-ink">
      <div className="flex w-full max-w-xl flex-col">
        <div className="flex flex-col items-center gap-y-2 border-b border-rule pb-4">
          <p className="text-sm text-muted">{t("home.roomCode")}</p>
          <div className="flex items-center gap-x-3">
            <code className="border border-rule bg-surface px-4 py-2 font-mono text-3xl font-bold tabular-nums text-ink">
              {code}
            </code>
            <button
              onClick={handleCopyCode}
              aria-label={t("home.copyCode")}
              className="min-h-11 min-w-11 border border-rule bg-surface px-3 py-2 text-ink"
              title={t("home.copyCode")}
            >
              {copied ? (
                <HiCheck aria-hidden="true" className="text-xl" />
              ) : (
                <HiClipboardCopy aria-hidden="true" className="text-xl" />
              )}
            </button>
          </div>
        </div>

        <div className="border-b border-rule py-4 text-center">
          <p className="text-lg font-semibold tabular-nums text-ink">
            {t("home.joinProgress", { joined: occupiedCount, total: totalSeats })}
          </p>
          {userSeat && (
            <p className="text-sm text-muted">{t("home.youAre", { name: deviceNickname })}</p>
          )}
          {isPenHolder ? (
            <p className="text-sm text-muted">{t("pen.youHold")}</p>
          ) : penHolderName ? (
            <p className="text-sm text-muted">{t("pen.heldBy", { holder: penHolderName })}</p>
          ) : null}
        </div>

        <div className="flex w-full flex-col">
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
                className={`flex min-h-16 w-full flex-row items-center justify-between border-b border-rule px-4 ${
                  isUserSeat
                    ? "cursor-default border-l-[3px] border-l-accent bg-own-seat text-ink"
                    : isOccupied
                      ? "cursor-not-allowed bg-disabled text-disabled-ink"
                      : isSelected
                        ? "cursor-wait bg-own-seat text-ink"
                        : "cursor-pointer bg-surface text-ink"
                }`}
              >
                <div className="text-3xl font-bold">{getWindSymbolTranslated(seat)(t)}</div>
                <div className="text-base">
                  {isOccupied ? occupant.nickname || t("home.occupied") : t("home.free")}
                </div>
                {loading && isSelected && (
                  <div className="loading-spinner text-2xl">⟳</div>
                )}
              </button>
            );
          })}
        </div>

        <div className="py-4 text-center">
          <p className="text-sm font-medium text-muted">{getStatusMessage()}</p>
        </div>

        {shownError && (
          <div className="border border-rule bg-surface px-4 py-2 text-sm text-danger">
            {shownError}
          </div>
        )}

        <div className="mt-4 flex gap-x-3">
          <Button onClick={handleBack}>
            {t("common.back")}
          </Button>
        </div>
      </div>
    </div>
  );
}
