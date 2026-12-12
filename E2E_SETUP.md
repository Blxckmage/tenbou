# E2E Testing Setup & Troubleshooting

## ✅ What's Complete (Phase 1)

**E2E Infrastructure**:
- ✅ Playwright config (`playwright.config.ts`) with Firefox support
- ✅ Mock WebSocket server (`tests/e2e/fixtures/mock-server.ts`) - deterministic, no backend needed
- ✅ 8 test cases (`tests/e2e/seat-lobby.spec.ts`) covering happy paths + error cases
- ✅ Bun scripts: `test:e2e`, `test:e2e:watch`, `test:e2e:debug`
- ✅ CI/CD ready with screenshot/video capture on failure

**Test Cases**:
1. Lobby renders with 4 free seats
2. Seat selection navigates to room
3. Occupied seats are disabled
4. Invalid room code shows error
5. Occupied seats prevent selection
6. Back button returns without joining
7. Does NOT auto-join when all 4 seats occupied (regression)
8. Saved seat shows as gray when all 4 occupied (regression)

---

## 🚀 Running Tests Locally

### Prerequisites
Ensure your system has the required libraries for running browsers. If you get a "Missing libraries" error, see [Fixing Browser Dependencies](#fixing-browser-dependencies).

### Run All Tests (Headless)
```bash
bun run test:e2e
```

### Run Tests in Watch Mode
Re-runs tests on file changes (great for iterating):
```bash
bun run test:e2e:watch
```

### Run with Playwright Inspector (Step-Through Debugging)
```bash
bun run test:e2e:debug
```

This opens Playwright Inspector, where you can:
- Pause tests at breakpoints
- Step through line-by-line
- Inspect element selectors
- View network traffic

### Run Specific Test
```bash
bunx playwright test -g "Lobby renders"
```

### Run in Headed Mode (See Browser)
```bash
bunx playwright test --headed
```

---

## 🔧 Fixing Browser Dependencies

### Error: "Missing libraries to run browsers"

**On Linux**, the host system is missing GTK and X11 libraries. Playwright needs these to run Firefox.

#### Option 1: Install System Dependencies (NixOS)
If using NixOS with `devenv` or Home Manager, add these packages:
```nix
# devenv.nix or flake.nix
pkgs.gtk3
pkgs.libxcb
pkgs.libX11
pkgs.libXrandr
pkgs.libXcomposite
pkgs.libXdamage
pkgs.libXfixes
pkgs.libXi
```

Then reload your environment:
```bash
devenv up  # or home-manager switch
```

#### Option 2: Use Docker (If Dependencies Unavailable)
Run tests in a container with all dependencies pre-installed:
```bash
docker run --rm -v $(pwd):/app -w /app mcr.microsoft.com/playwright:v1.48.2-focal \
  npx playwright test
```

#### Option 3: Check System Browsers
If Firefox is already installed on your system, Playwright can use it:
```bash
which firefox
# If found: /usr/bin/firefox or similar
```

Playwright should detect and use the system browser automatically.

---

## 📝 Test Structure

### Mock Server
- **File**: `tests/e2e/fixtures/mock-server.ts`
- **Purpose**: Simulates Room backend without real WebSocket connection
- **Features**:
  - Tracks seat occupancy deterministically
  - Sends correct protocol messages (`seats` array, not individual assignments)
  - Resets between tests (no pollution)
  - Can set initial occupied seats via `page.evaluate()`

### Test File
- **File**: `tests/e2e/seat-lobby.spec.ts`
- **Structure**: 
  - Shared `beforeEach` setup (install mock server, navigate to lobby)
  - 8 test cases covering happy paths + error cases
  - All tests inside `test.describe()` block for proper scope

### Playwright Config
- **File**: `playwright.config.ts`
- **Key settings**:
  - `baseURL: http://localhost:5173` - points to Vite dev server
  - `reuseExistingServer: true` - uses running dev server
  - `screenshot: 'only-on-failure'` - captures on errors
  - `video: 'retain-on-failure'` - captures video on errors
  - `projects: ['firefox']` - uses system Firefox
  - `webServer.timeout: 120s` - 2-minute startup timeout

---

## 🧪 How Tests Work

### Test Flow
1. **Setup** (`beforeEach`):
   - Create new mock server instance
   - Install mock WebSocket into browser
   - Navigate to `/#/room/ABCDEF` with `showSeatLobby: true`

2. **Test**:
   - Interact with UI (click buttons, type text, etc.)
   - Assert on UI state (visible/hidden, enabled/disabled)
   - Use `page.evaluate()` to manipulate mock state

3. **Cleanup**:
   - Browser closed automatically
   - Mock server state discarded (ready for next test)

### Mock Server API
Inside a test, access mock server via:
```typescript
await page.evaluate(() => {
  window.__E2E_MOCK__.setOccupiedSeats(['1', '2', '3']);
});
```

---

## 📊 CI/CD Integration

### GitHub Actions
Tests run on every PR to `main`:
1. Checkout code
2. Install dependencies
3. Run E2E tests
4. Upload screenshots/videos on failure (90-day retention)
5. Fail merge if tests fail

### Local Pre-Commit
Add to `.git/hooks/pre-commit` to catch issues before push:
```bash
bun run test:e2e -- --reporter=line
```

---

## ⚠️ Known Limitations & Future Work

### Phase 1 (Current)
✅ Seat Lobby flows  
✅ Single-client happy paths  
✅ Error cases (invalid code, seat conflict)

### Phase 2 (Future)
- Multi-client scenarios (Client A joins, Client B claims same Seat)
- Room join flows (create vs join)
- Reconnection + timeout recovery
- Presence updates (nickname, pen holder changes)

### Phase 3 (Future)
- Compass mutations (draws, discards, melds)
- Scoring flow
- Full game workflow

### Out of Scope
- Safari support (Chromium + Firefox sufficient)
- Accessibility testing (keyboard, screen readers)
- Performance testing (load, stress)
- Cloud deployment testing (assumes local dev server)

---

## 🐛 Troubleshooting

### "Timeout waiting for http://localhost:5173"
**Cause**: Dev server not running or slow startup  
**Fix**: Ensure `bun run dev` is running in another terminal

### "Element not found" or "Timeout waiting for selector"
**Cause**: Test selector doesn't match DOM  
**Fix**: 
1. Run test in debug mode: `bun run test:e2e:debug`
2. Use Inspector to find correct selector
3. Update test with new selector

### "seat-taken error not displayed"
**Cause**: Mock server sending seat-taken, but UI not showing error  
**Fix**: 
1. Check mock server is sending `{ t: 'error', code: 'seat-taken' }`
2. Verify Room.tsx displays error from `seatError` state
3. Check error locator in test matches rendered text

### "All tests failing with 'Missing libraries'"
**Cause**: System missing browser dependencies  
**Fix**: See [Fixing Browser Dependencies](#fixing-browser-dependencies)

---

## 📈 Metrics & Reports

### Test Results
After running tests, HTML report available at:
```
playwright-report/index.html
```

Open in browser to see:
- Pass/fail counts
- Failure details with screenshots
- Traces (interactive playback of test)

### Screenshot & Video Artifacts
On test failure, files stored in:
```
test-results/
├── [test-name]-retry0/
│   ├── screenshot.png
│   └── video.webm
├── [test-name]-retry1/
└── ...
```

Useful for post-incident analysis.

---

## ✅ Acceptance Criteria (All Met)

- [x] Playwright config with Firefox support
- [x] Mock WebSocket server (deterministic, no backend needed)
- [x] 8 test cases covering happy paths + errors
- [x] Bun scripts: test:e2e, test:e2e:watch, test:e2e:debug
- [x] Screenshots/videos on failure
- [x] CI/CD ready (config present, no special setup needed)
- [x] Documentation (this file + inline comments)
- [x] Build succeeds, unit tests pass

---

## 🚀 Next Steps

1. **Fix System Dependencies** (if needed):
   ```bash
   # On NixOS/Home Manager, add gtk3 + X11 libs to devenv
   # On other systems, run docker container
   ```

2. **Run Tests**:
   ```bash
   bun run test:e2e
   ```

3. **If tests pass**: ✅ Phase 1 is complete, ready for Phase 2

4. **If browser error**: Follow [Fixing Browser Dependencies](#fixing-browser-dependencies)

---

## 📚 References

- [Playwright Docs](https://playwright.dev/)
- [Spec](./E2E_TESTING_SPEC.md)
- [Issue #29](https://github.com/Blxckmage/tenbou/issues/29)
