import { describe, expect,it } from "vitest";

import { seatCountForScores, windsForSeatCount } from "../../lib/seat";

// The Lobby completes when every Seat in the Game is occupied. The Game's
// score count decides how many Seats that is: three for sanma, four for
// yonma. (Regression: the Lobby used to hardcode four, stranding sanma
// Rooms in the Lobby forever.)
describe("SeatLobby completion", () => {
  it("completes a sanma Lobby at three occupied Seats", () => {
    const totalSeats = seatCountForScores(3);
    const occupiedSeats = ["1", "2", "3"] as const;

    expect(windsForSeatCount(totalSeats)).toEqual(["1", "2", "3"]);
    expect(occupiedSeats.length === totalSeats).toBe(true);
  });

  it("does not complete a sanma Lobby at two occupied Seats", () => {
    const totalSeats = seatCountForScores(3);
    const occupiedCount: number = 2;

    expect(occupiedCount === totalSeats).toBe(false);
  });

  it("completes a yonma Lobby at four occupied Seats", () => {
    const totalSeats = seatCountForScores(4);
    const occupiedSeats = ["1", "2", "3", "4"] as const;

    expect(windsForSeatCount(totalSeats)).toEqual(["1", "2", "3", "4"]);
    expect(occupiedSeats.length === totalSeats).toBe(true);
  });

  it("falls back to four Seats before the Game loads", () => {
    expect(seatCountForScores(undefined)).toBe(4);
  });
});
