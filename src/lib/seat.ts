import type { Wind } from "../../shared/room";

// A Game has three Seats (sanma) or four (yonma); Wind labels run "1".."4"
// in Seat order, and a sanma Game simply has no fourth Seat.
export const ALL_SEATS: Wind[] = ["1", "2", "3", "4"];

export function windsForSeatCount(totalSeats: number): Wind[] {
  return ALL_SEATS.slice(0, totalSeats);
}

// The authoritative Seat count is the Game's score count. Before the Game
// arrives (still connecting), fall back to four so the Lobby never shows a
// three-Seat Lobby for a yonma Room mid-connect.
export function seatCountForScores(scoreCount: number | undefined): 3 | 4 {
  return scoreCount === 3 ? 3 : 4;
}

// Maps a display position to a game Seat index for this viewer. Display
// positions run clockwise from the viewer's own Seat: 0 is the bottom /
// first slot, then 1, 2, 3. So position 0 is always the viewer's Seat
// (when they have one), and `gameIndex = (position + playerSeatIndex)
// mod seatCount`. With no viewer Seat (the local Compass) the mapping is
// the identity.
export function seatIndexAtDisplayPosition(
  displayPosition: number,
  playerSeat: Wind | undefined,
  seatCount: 3 | 4,
): number {
  if (!playerSeat) {
    return displayPosition;
  }
  const playerSeatIndex = Number(playerSeat) - 1;
  return (displayPosition + playerSeatIndex) % seatCount;
}

// The Seat is one player position in a Game, with a wind and a score
// (GLOSSARY.md, `Seat`). Each device remembers its own chosen seat in
// localStorage so a reload, a leave, or a rejoin lands on the same position.
// The key is deliberately distinct from the Nickname key so a pre-#19
// nickname value can never collide with a seat.
export const SEAT_STORAGE_KEY = "tenbou.seat";
// Pre-rename key (#31): read as a fallback so an existing seat
// preference survives the Mochiten -> Tenbou rename.
const LEGACY_SEAT_STORAGE_KEY = "mochiten.seat";

export function readDeviceSeat(): string | null {
  for (const key of [SEAT_STORAGE_KEY, LEGACY_SEAT_STORAGE_KEY]) {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw != null && raw.trim() !== "") {
      return raw.trim();
    }
  }
  return null;
}

export function writeDeviceSeat(seat: string | null): void {
  if (seat === null || seat.trim() === "") {
    return;
  }
  globalThis.localStorage?.setItem(SEAT_STORAGE_KEY, seat.trim());
}

export function isValidWind(value: string): value is "1" | "2" | "3" | "4" {
  return value === "1" || value === "2" || value === "3" || value === "4";
}

export function clearDeviceSeat(): void {
  globalThis.localStorage?.removeItem(SEAT_STORAGE_KEY);
  globalThis.localStorage?.removeItem(LEGACY_SEAT_STORAGE_KEY);
}
