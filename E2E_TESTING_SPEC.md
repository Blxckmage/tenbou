# E2E Testing Infrastructure & Seat Lobby Tests (Phase 1)

## Problem Statement

Mochiten's seat selection feature (#21, #22) adds critical UI flows: Clients must navigate a Seat Lobby to claim a position before joining a Room. Unit tests validate the protocol layer, but end-to-end tests are missing to verify the complete user journey: entering a Room code → seeing the Lobby → selecting a free Seat → joining the Room. Without E2E tests, UI routing bugs, WebSocket integration issues, and multiplayer state conflicts go undetected until production.

## Solution

Implement Playwright E2E testing infrastructure with Phase 1 focused on the Seat Lobby flow:
1. Create `playwright.config.ts` with multi-browser support (Chromium, Firefox), headed/headless modes for local/CI
2. Build a mock WebSocket server in test fixtures to simulate Room state without real backend
3. Write 6 test cases covering happy paths (join Room → see Lobby → select Seat → join) and error cases (invalid code, occupied Seat, seat-taken rejection)
4. Integrate into CI/CD: run on every PR, fail merge if tests break
5. Provide Bun scripts for local development: `test:e2e`, `test:e2e:watch`, `test:e2e:debug`

Phased rollout: Phase 1 (Seat Lobby) → Phase 2 (Room join flows) → Phase 3 (full Compass mutations).

## User Stories

1. As a developer, I want to run E2E tests locally in headed mode, so that I can watch the browser interact with the app and debug visually
2. As a developer, I want to run E2E tests in watch mode, so that I can iterate on tests quickly without restarting
3. As a developer, I want to run E2E tests in debug mode, so that I can step through tests and inspect state
4. As a CI system, I want E2E tests to run automatically on PR, so that regressions are caught before merge
5. As a developer, I want test failures to block merges to main, so that broken features don't ship
6. As a tester, I want to verify a Client can enter a Room code and see the Seat Lobby, so that the UI renders correctly
7. As a tester, I want to verify clicking a free Seat triggers a proposal, so that seat selection works end-to-end
8. As a tester, I want to verify clicking an occupied Seat does nothing, so that the UI prevents conflicts
9. As a tester, I want to verify an invalid Room code shows an error, so that bad inputs are handled gracefully
10. As a tester, I want to verify a seat-taken error (conflict rejection) is displayed and allows retry, so that failed proposals don't break the flow
11. As a tester, I want to verify the Back button returns to home without creating a Room, so that cancellation works
12. As a developer, I want to mock WebSocket responses in tests, so that I can test multiplayer scenarios without a real backend
13. As a developer, I want test screenshots captured on failure, so that I can debug what the app looked like when it failed
14. As a developer, I want test videos retained on failure, so that I can see the sequence of actions leading to the bug
15. As a developer, I want to defer edge cases and accessibility tests to Phase 2, so that Phase 1 ships fast and validates the approach

## Implementation Decisions

**E2E Framework & Browser Support:**
- Use Playwright (multi-browser, fast, strong API) over Cypress or Puppeteer
- Test on Chromium and Firefox (Safari deferred; can add later if needed)
- Headed mode locally (visual feedback for developers), headless in CI

**Test Organization:**
- Tests live in `tests/e2e/` at repo root (separate from `src/`, clear intent)
- Phase 1: One file `tests/e2e/seat-lobby.spec.ts` covering all Seat Lobby scenarios
- Phase 2 & 3: Additional files as scope grows (e.g., `room-join.spec.ts`, `compass.spec.ts`)

**Mock Server for Multiplayer Testing:**
- Build mock WebSocket server in `tests/e2e/fixtures/mock-server.ts`
- Mock responds to `hello` messages with welcome + initial Room state
- Mock tracks Seat occupancy and rejects duplicate seat proposals with `seat-taken` error
- Deterministic, fast, eliminates backend flakiness in CI

**Test Seam (Highest Point):**
- Seam is Playwright's browser automation of the full app stack (highest integration point)
- No test-specific code in `src/` — mocking happens only in test fixtures
- WebSocket interception via mock server responder (not monkey-patching the client)

**Minimal Abstraction:**
- Selectors inline in tests (simple, readable, avoid premature Page Object Model)
- Extract to page objects only if selectors repeat or become fragile (defer to Phase 2 if needed)
- Test helpers for setup: `beforeEach(async () => server.reset().withRoom(code))`

**Bun Scripts:**
- `bun run test:e2e` — Run E2E tests once (headless in CI, headed locally)
- `bun run test:e2e:watch` — Re-run tests on file changes
- `bun run test:e2e:debug` — Run with Playwright Inspector (pausable, step-through)

**Playwright Config:**
- `baseURL: http://localhost:5173` (points to local dev server)
- Timeout: 30s default (can tune per test if needed)
- Screenshot on failure, video on failure (debugging aids)
- `webServer` auto-starts dev server if not running (`reuseExistingServer` for local dev)

**CI/CD Integration:**
- Run Playwright tests on every PR to main
- Fail merge if tests fail (required gate via GitHub Actions)
- Retries: 0 locally, 2 in CI (handle transient flakiness)
- Workers: 1 in CI (sequential, stable), auto-detect locally

**Phase 1 Test Cases (6 tests):**
1. **Happy path - Lobby renders:** Client enters code, sees Lobby with 4 free Seats
2. **Happy path - Seat selection:** Client clicks free Seat, proposed to server, navigates to Room
3. **Error handling - Occupied Seat:** Client clicks occupied Seat, no action (disabled)
4. **Error handling - Invalid code:** Client enters invalid code, error shown
5. **Error handling - Seat conflict:** Client's seat proposal rejected (seat-taken), error displayed, can retry
6. **Back action - Cancel without joining:** Client clicks Back, returns to home, no Room created

## Testing Decisions

**What Makes a Good Test:**
- Tests external behavior (user actions, state changes visible in UI), not implementation details
- Tests are fast enough for iteration (Playwright: ~5-10s per test locally)
- Tests are deterministic (mock server ensures consistent state, no flakiness)
- Tests are readable (inline selectors, clear assertions, semantic test names)

**Modules Under Test:**
- `src/pages/Room.tsx` — displays Lobby or Compass based on connection state
- `src/components/home/SeatLobby.tsx` — renders seat grid, handles clicks, back button
- `src/components/home/JoinRoomDialog.tsx` — passes `showSeatLobby` state flag
- `src/data/remote.ts` — connects to Room, sends seat proposal in hello message

**Prior Art:**
- Similar E2E patterns exist in `shared/room.test.ts` (protocol validation with harnesses)
- Mock server pattern mirrors `memoryStore` in `room.test.ts` (in-memory state for testing)
- Tests follow Playwright best practices: page fixtures, beforeEach setup, semantic locators

## Out of Scope

- **Phase 2 & 3:** Room join flows, Compass mutations, Pen mechanics, presence updates
- **Accessibility testing:** Keyboard navigation, screen reader compatibility (Phase 2)
- **Edge cases:** Reconnection, timeout recovery, multiple rapid seat proposals (Phase 2)
- **Performance testing:** Load testing, stress testing (future, if needed)
- **Safari support:** Deferred pending demand (Chromium + Firefox sufficient for now)
- **Deployment/e-commerce flows:** Assumes local dev server running (not cloud deploy testing)

## Further Notes

- **Playwright Inspector:** `bunx playwright test --debug` opens Playwright Inspector for step-through debugging; invaluable for troubleshooting flaky tests
- **Fixture cleanup:** Mock server resets in `beforeEach` to isolate test state; no test pollution
- **CI artifact storage:** GitHub Actions can retain screenshots/videos for 90 days; sufficient for post-incident analysis
- **Future extensibility:** Mock server design allows easy simulation of multi-Client scenarios (e.g., Client A joins, Client B claims same Seat, A's proposal rejected)
- **Phase 1 validation:** If this Phase 1 proves sound, Phase 2 & 3 can expand test count and scope with minimal rework
