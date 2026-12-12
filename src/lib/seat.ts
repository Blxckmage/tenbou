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

// The Seat is one player position in a Game, with a wind and a score
// (GLOSSARY.md, `Seat`). Each device remembers its own chosen seat in
// localStorage so a reload, a leave, or a rejoin lands on the same position.
// The key is deliberately distinct from the Nickname key so a pre-#19
// nickname value can never collide with a seat.
export const SEAT_STORAGE_KEY = "mochiten.seat";

export function readDeviceSeat(): string | null {
  const raw = globalThis.localStorage?.getItem(SEAT_STORAGE_KEY);
  if (raw === null || raw.trim() === "") {
    return null;
  }
  return raw.trim();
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
}
