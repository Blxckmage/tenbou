# 🧪 Multi-Client SeatLobby Testing Guide

## Why This Matters

With one device, you can't truly test the redesigned SeatLobby because the whole point is **real-time multi-player synchronization**. This guide shows how to manually test it with multiple browser tabs simulating multiple clients.

---

## Quick Start (5 minutes)

### Setup
1. Terminal: `bun run dev` (starts dev server on http://localhost:5173)
2. Open **4 browser tabs** to http://localhost:5173

### Test Flow
1. **Tab 1 (Host/Pen holder)**:
   - Click "Create Room"
   - Enter nickname: "Alice"
   - Copy room code (e.g., "ABCD1234")

2. **Tab 2** (Player 2):
   - Paste room code
   - Enter nickname: "Bob"
   - Click "Join"
   - Pick seat "2"
   - **Tab 1 should update in real-time: 1/4 → 2/4 ✓**

3. **Tab 3** (Player 3):
   - Paste room code
   - Enter nickname: "Charlie"
   - Click "Join"
   - Pick seat "3"
   - **All tabs update: 2/4 → 3/4 ✓**

4. **Tab 4** (Player 4):
   - Paste room code
   - Enter nickname: "Diana"
   - Click "Join"
   - Pick seat "4"
   - **All tabs update: 3/4 → 4/4 ✓**
   - **Status changes to "Game ready" ✓**

5. **Verify Pen Holder Controls**:
   - Tab 1 (Alice): Start button should be **ENABLED** (green, clickable)
   - Tabs 2-4: Start button should be **DISABLED** (gray text: "(Host will start)")
   - **Tab 1 clicks Start → navigates to Compass ✓**
   - **Tabs 2-4 also navigate to Compass automatically ✓**

---

## Detailed Test Scenarios

### Scenario 1: Real-Time Seat Updates
**Goal**: Verify WebSocket connection broadcasts seat assignments to all clients

**Steps**:
1. Create room in Tab 1
2. Open Tabs 2, 3, 4
3. Each tab joins with different nickname
4. Each picks different seat

**Expected**:
- Progress bar updates in real-time on ALL tabs
- Each player's nickname appears in their seat
- Order doesn't matter (should work regardless of join order)

**Success Criteria**:
- ✅ All tabs show synchronized seat assignments
- ✅ No manual refresh needed
- ✅ Progress updates immediately (not 1-2 second delay)

**Failure Modes**:
- ❌ Tabs don't update → WebSocket not broadcasting (server issue)
- ❌ Updates delayed → throttling issue
- ❌ Order matters → race condition

---

### Scenario 2: Pen Holder Control
**Goal**: Only Pen holder (host) can start game

**Steps**:
1. 4 clients seated (all tabs show 4/4)
2. Tab 1 (Pen holder): Try to click Start button
3. Tab 2 (non-Pen holder): Try to click Start button

**Expected**:
- Tab 1: Start button enabled, green, clickable
- Tab 2: Start button disabled, gray, text shows "(Host will start)"

**Success Criteria**:
- ✅ Tab 1 click navigates to Compass
- ✅ Tab 2 click does nothing (button disabled)
- ✅ Tabs 3-4 also navigate when Tab 1 starts

**Failure Modes**:
- ❌ Non-Pen holder can click Start → isPenHolder logic broken (code review fix #2)
- ❌ Pen holder button disabled → pen state timing issue (code review fix #3)
- ❌ No navigation to Compass → onGameReady not called

---

### Scenario 3: Seat Conflict Error Handling
**Goal**: User gets clear error when picking occupied seat

**Steps**:
1. Tab 1 picks seat "1"
2. Tab 2 picks seat "1" (same seat)

**Expected**:
- Tab 2: Red error message appears: "Seat taken" or similar
- Tab 2: Seat button deselected (error state)
- Tab 2: Can try again with different seat

**Success Criteria**:
- ✅ Error message is visible and clear
- ✅ Error clears when user picks different seat
- ✅ No crash or stuck state

**Failure Modes**:
- ❌ No error shown → code review fix #1 not applied
- ❌ Error persists after picking new seat → error not cleared
- ❌ Tab 2 state confused (shows they're in seat "1") → state inconsistency

---

### Scenario 4: Reload Safety (Reload-Safe Derivation)
**Goal**: Reload preserves state, doesn't break lobby flow

**Steps**:
1. Tab 1 creates room, 1 player joins (1/4)
2. Tab 1: Refresh page (F5)
3. Observe: SeatLobby still shows, not empty

**Expected**:
- SeatLobby visible (not reset to home)
- Room code preserved
- Progress shows 1/4 (not reset to 0/4)
- User's nickname restored from localStorage

**Success Criteria**:
- ✅ Reload doesn't reset to empty state
- ✅ State derived from server (seatAssignments.length < 4), not flag
- ✅ Can continue joining

**Failure Modes**:
- ❌ Shows empty SeatLobby or home → showSeatLobby flag still used (old code)
- ❌ Progress reset to 0/4 → not reading server state correctly
- ❌ Nickname lost → localStorage not persisted

---

### Scenario 5: Network Hiccup (Message Queuing)
**Goal**: Seat proposal not lost on reconnection

**Steps**:
1. Dev tools: Open Network tab
2. Tab 2: Throttle connection (Slow 3G)
3. Tab 2: Click seat quickly
4. Dev tools: Disable network for 2 seconds
5. Dev tools: Re-enable network

**Expected**:
- Tab 2 seat selection queued during outage
- Tab 2 seat selected successfully after reconnect
- No error message
- Tab 1 sees Tab 2 join in seat

**Success Criteria**:
- ✅ Seat proposal succeeds after reconnect
- ✅ No duplicate proposals
- ✅ User doesn't see error (message was queued)

**Failure Modes**:
- ❌ Seat proposal lost → code review fix #2 not applied
- ❌ Duplicate proposals sent → queuing logic broken
- ❌ Error shown → error handling issue

---

## Design Flaw Checks

### Check 1: Own Seat Green Highlight
**When**: User clicks their own seat

**Expected**:
- Seat button shows green border (design flaw fix #1)
- Border stays visible during loading (spinner appears)
- Changes to green after confirmed

**Failure**: 
- ❌ No green highlight on own seat

---

### Check 2: Button Label Clarity
**When**: Waiting for players vs. All seated

**Expected**:
- Not all seated: Start button shows "Waiting..." (disabled)
- All seated + Pen holder: Start button shows "Start Game" (enabled)
- All seated + not Pen holder: Start button shows "(Host will start)" (disabled)

**Failure**:
- ❌ Button shows confusing "Waiting for X players" label

---

### Check 3: Loading State Preserves Context
**When**: User clicks seat and waits for server response

**Expected**:
- Selected seat keeps blue border (not grayed out)
- Spinner appears on selected seat
- Other seats remain clickable

**Failure**:
- ❌ All seats turn gray, context lost

---

### Check 4: "You Are" Label Timing
**When**: User first joins vs. After join confirmed

**Expected**:
- Before seated: "You are: Alice" does NOT show
- After seated: "You are: Alice" shows below progress

**Failure**:
- ❌ Shows "You are: Alice" before they've picked a seat

---

### Check 5: Copy Button Feedback
**When**: User clicks copy icon

**Expected**:
- Icon changes from 📋 to ✓
- Button background turns green
- Reverts after 2 seconds

**Failure**:
- ❌ No visual feedback that copy worked

---

## Automated Test Checklist

After manual testing, verify automated tests still pass:

```bash
bun run test          # Should be 117+ tests passing
bun run build     # Should succeed with no errors
```

---

## Common Issues & Troubleshooting

| Issue | Cause | Fix |
|-------|-------|-----|
| Tabs don't sync | WebSocket not set up | Check server logs, restart `bun run dev` |
| Start button always disabled | isPenHolder logic wrong | Check code review fix #3 |
| No error on seat conflict | Error not displayed | Check code review fix #1 |
| Message lost on reconnect | Not queuing | Check code review fix #2 |
| Reload loses state | Still using showSeatLobby flag | Check T2 implementation |
| Own seat no green | isUserSeat logic wrong | Check design flaw fix #1 |

---

## Success Criteria: ALL TESTS PASS

```
✅ Real-time seat updates on all tabs
✅ Only Pen holder can start game
✅ Clear error on seat conflict
✅ Reload preserves state correctly
✅ Reconnection doesn't lose seat proposal
✅ Own seat shows green highlight during join
✅ Button labels clear and consistent
✅ Loading state preserves visual context
✅ Copy feedback visible (green + checkmark)
✅ No stuck or confused states
✅ 117+ automated tests passing
✅ Build succeeds with no errors
```

If all pass: **SeatLobby redesign is production-ready.** ✅

---

## Next Steps

1. Run manual test on 4 tabs
2. Document any failures
3. If failures: Check which code review/design flaw fix wasn't applied
4. Re-run test
5. If all pass: Create PR and deploy
