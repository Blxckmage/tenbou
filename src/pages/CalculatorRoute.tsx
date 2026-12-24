import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";

import {
  acquireRoomRepository,
  releaseRoomRepository,
  retainRoomRepository,
} from "../data/roomSession";
import { type CalculatorState } from "../lib/states";
import { DbContext } from "../providers/DbProvider";
import Calculator from "./Calculator";

export default function CalculatorRoute() {
  const location = useLocation();
  const state = location.state as CalculatorState | null;
  const roomCode = state?.t === "transfer" ? state.roomCode : undefined;
  const repository = useMemo(
    () => (roomCode ? acquireRoomRepository(roomCode) : null),
    [roomCode],
  );
  useEffect(() => {
    if (repository == null) {
      return;
    }
    retainRoomRepository(repository);
    return () => releaseRoomRepository(repository);
  }, [repository]);
  const calculator = <Calculator />;
  return repository ? (
    <DbContext.Provider value={repository}>{calculator}</DbContext.Provider>
  ) : (
    calculator
  );
}
