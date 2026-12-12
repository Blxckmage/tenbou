# Pair-Verify: SeatLobby Bug Fixes

## Task
Verify three SeatLobby bug fixes against the fixed code (fY) and regression tests:
1. Auto-join waits for all 4 players before proposing seat
2. Display wind symbols (東/南/西/北) instead of "S1"-"S4"
3. Board rotation respects player's actual seat (not always East)

## Fixed State (fY)

### Code Changes
- **src/pages/Compass.tsx**: Added `playerSeat` prop and `getDisplayIndex()` rotation logic
- **src/pages/Room.tsx**: Passes `proposedSeat` to Compass as `playerSeat`
- **src/components/home/SeatLobby.tsx**: Added `readyToStart` state machine, wind symbol display
- **src/lib/hand.ts**: Added `getWindSymbolTranslated()` function
- **public/locales/{en,ja}/translation.json**: Added wind symbol i18n keys

### Regression Tests
- **src/components/home/SeatLobby.logic.test.ts**: 7 tests for auto-join coordination
- **src/lib/rotation.test.ts**: 8 tests for board rotation mapping

## Verification Checklist

### Bug 1: Auto-join Coordination
**Acceptance Criterion:** No auto-join until all 4 seats filled or explicit "start" button clicked

- [ ] **Code Review**
  - Confirm `SeatLobby.tsx` has `readyToStart` state (line ~28)
  - Confirm `useEffect` only calls `onSeatSelected()` when ALL three are true:
    - `readyToStart === true` (player clicked)
    - `occupiedSeats.length === 4` (all seats filled)
    - `selectedSeat !== undefined` (seat selected)
  - Verify error state clears `readyToStart` on rejection (line ~37)

- [ ] **Test Output**
  - Run: `bun run test -- src/components/home/SeatLobby.logic.test.ts`
  - Confirm 7/7 tests pass:
    - Seat occupancy tracking (< 4 seats)
    - Seat occupancy tracking (== 4 seats)
    - Seat selection logic (various combinations)
    - Error handling on rejection

- [ ] **Manual Scenario** (if possible)
  - [ ] Player 1 selects seat 1 → Game does NOT start (3 seats empty)
  - [ ] Player 2 selects seat 2 → Game does NOT start (2 seats empty)
  - [ ] Player 3 selects seat 3 → Game does NOT start (1 seat empty)
  - [ ] Player 4 selects seat 4 → Game STARTS (all 4 seated)

### Bug 2: Wind Symbol Display
**Acceptance Criterion:** Display 東/南/西/北 on seat buttons, not "S1"-"S4"

- [ ] **Code Review**
  - Confirm i18n keys added: `common.windSymbol.{east, south, west, north}` in both locales
  - Confirm `SeatLobby.tsx` line 97 uses: `getWindSymbolTranslated(seat)(t)`
  - Confirm `hand.ts` has `getWindSymbolTranslated()` function (lines ~111-122)

- [ ] **Locale Verification**
  - Run: `jq '.common.windSymbol' public/locales/en/translation.json`
  - Confirm output: `{"east": "東", "south": "南", "west": "西", "north": "北"}`
  - Confirm same in `ja/translation.json`

- [ ] **Visual Inspection**
  - Render SeatLobby component and verify buttons show:
    - 東 (East, seat 1) — NOT "S1"
    - 南 (South, seat 2) — NOT "S2"
    - 西 (West, seat 3) — NOT "S3"
    - 北 (North, seat 4) — NOT "S4"

- [ ] **Manual Check**
  - Inspect HTML: `<div class="text-3xl">東</div>` present on seat button

### Bug 3: Board Rotation
**Acceptance Criterion:** Each player sees their seat at bottom; board rotates to show correct spatial layout

- [ ] **Code Review**
  - Confirm `Compass.tsx` has `playerSeat?: Wind` prop (line ~28)
  - Confirm `CompassWithGame` accepts `playerSeat` parameter (line ~99)
  - Confirm `getDisplayIndex()` function exists (lines ~239-247)
  - Verify rotation formula: `(gameIndex - playerSeatIndex + 4) % 4`
  - Confirm all 4 board positions use `getDisplayIndex()`:
    - Bottom: `ix={getDisplayIndex(0)}` (line ~257)
    - Right: `ix={getDisplayIndex(1)}` (line ~270)
    - Top: `ix={getDisplayIndex(2)}` (line ~282)
    - Left: `ix={getDisplayIndex(3)}` (line ~296)
  - Confirm `Room.tsx` passes prop: `playerSeat={proposedSeat}` (line ~119)

- [ ] **Test Output**
  - Run: `bun run test -- src/lib/rotation.test.ts`
  - Confirm 8/8 tests pass:
    - Display mapping for East player (1)
    - Display mapping for South player (2)
    - Display mapping for West player (3)
    - Display mapping for North player (4)
    - Player always at bottom (index 0)
    - Wind progression (nextWind)
    - Wrapping and offsets

- [ ] **Rotation Logic Validation**
  - For South player (2): `playerSeatIndex = 1`
    - Game index 0 (East) → display index 3 (left) ✓
    - Game index 1 (South) → display index 0 (bottom) ✓
    - Game index 2 (West) → display index 1 (right) ✓
    - Game index 3 (North) → display index 2 (top) ✓
  - For North player (4): `playerSeatIndex = 3`
    - Game index 3 (North) → display index 0 (bottom) ✓

- [ ] **Manual Scenario** (if possible)
  - [ ] Player as East (1) → Sees East at bottom, South right, West top, North left
  - [ ] Player as South (2) → Sees South at bottom, West right, North top, East left
  - [ ] Player as West (3) → Sees West at bottom, North right, East top, South left
  - [ ] Player as North (4) → Sees North at bottom, East right, South top, West left

## Constraint Preservation

### Issue #19 - localStorage Persistence
- [ ] **localStorage still works**
  - Confirm `readDeviceSeat()` still called on mount (SeatLobby.tsx line ~24-26)
  - Confirm `writeDeviceSeat(seat)` still called on selection (SeatLobby.tsx line ~47)
  - Verify no changes to `src/lib/seat.ts`
  - Verify SEAT_STORAGE_KEY unchanged

### Regression Testing
- [ ] **All existing tests pass**
  - Run: `bun run test`
  - Confirm: `Test Files 9 passed (9)` and `Tests 116 passed (116)`
  - No new test failures

### Build & Compilation
- [ ] **TypeScript compiles without errors in source**
  - Run: `bun run build`
  - Confirm: `dist/assets/index-*.js` created
  - Only pre-existing test file errors (shared/seat-lobby.integration.test.ts)

## Verdict

**PASS** if all checks above ✓
- Three bugs independently fixed and tested
- Each has unit tests covering core logic
- No regressions in existing functionality
- localStorage #19 preserved
- Code compiles and ships

**FAIL** if any check ✗
- Document which acceptance criterion failed
- Link to specific code/test

**AMEND** if rotation needs deeper board logic
- If `getDisplayIndex()` doesn't fully solve rotation
- If game-level `bottomWind` conflicts with `playerSeat`
- Document required changes

