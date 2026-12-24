import { type Wind } from "../../shared/room";
import { remoteRepository, type RoomRepository } from "./remote";

// Compass and Calculator are separate routes, but they are the same Client
// in the same Room. Each used to open its own socket; returning from
// Calculator then raced the previous close, rebind was refused, and the
// saved Seat hello landed as seat-taken (#74). One live repository is
// shared across those routes so the scoring Client never drops its Seat.
type HeldRoom = {
  code: string;
  proposedSeat: Wind | undefined;
  repository: RoomRepository;
};

let held: HeldRoom | null = null;
let closeScheduled = false;

function cancelScheduledClose(): void {
  closeScheduled = false;
}

function scheduleClose(repository: RoomRepository): void {
  closeScheduled = true;
  queueMicrotask(() => {
    if (!closeScheduled || held?.repository !== repository) {
      return;
    }
    closeScheduled = false;
    repository.close();
    held = null;
  });
}

export function acquireRoomRepository(
  code: string,
  proposedSeat?: Wind,
): RoomRepository {
  cancelScheduledClose();
  if (
    held != null &&
    held.code === code &&
    (proposedSeat === undefined || proposedSeat === held.proposedSeat)
  ) {
    return held.repository;
  }
  held?.repository.close();
  const repository = remoteRepository(code, proposedSeat);
  held = { code, proposedSeat, repository };
  return repository;
}

export function retainRoomRepository(repository: RoomRepository): void {
  if (held?.repository === repository) {
    cancelScheduledClose();
  }
}

export function releaseRoomRepository(repository: RoomRepository): void {
  if (held?.repository !== repository) {
    repository.close();
    return;
  }
  scheduleClose(repository);
}

export function closeRoomRepository(repository: RoomRepository): void {
  cancelScheduledClose();
  repository.close();
  if (held?.repository === repository) {
    held = null;
  }
}

export function resetRoomSession(): void {
  cancelScheduledClose();
  held?.repository.close();
  held = null;
}
