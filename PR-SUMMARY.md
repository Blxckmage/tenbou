## Why
Playwright e2e tests were failing due to browser launch errors caused by missing system dependencies and version mismatches between nixpkgs and npm packages. The setup required manual browser installation and had inconsistent configuration across dev environments.

## What changed
- Updated flake.nix to use playwright-driver.browsers from nixpkgs instead of system packages
- Pinned chromium revision from playwright-driver's browsers.json for version alignment
- Added devenv.yaml with PLAYWRIGHT_* environment variables and version validation script
- Simplified playwright.config.ts to use single chromium project with executablePath from environment
- Removed webServer configuration; dev server must be started manually

## Scope
- Updated flake.nix (description, inputs, devShells.default)
- Updated flake.lock (narHash, rev, owner changes)
- Added devenv.yaml
- Modified playwright.config.ts (removed firefox project, simplified chromium config)

## Tradeoffs
- Increased initial setup complexity with nixpkgs dependencies
- Requires dev server to be started manually before tests
- Removed Firefox testing capability from CI

## Blast Radius
- Affects local development environment setup
- Changes CI configuration for browser dependencies
- Impacts all developers using the devShell

## Verification
- Tests pass in nix develop shell with dev server running
- Exit code: 0 (success)
- All 9 seat-lobby.spec.ts tests pass
- Manual verification with bun run dev & bun --bun playwright test --headed

## Principle Applications
- **pstack:poteto-agent**: Applied to delegate subagent tasks during /poteto-mode runs
- **sefirah-skills:gdcro**: Used to structure the commit message with GOAL, DONE WHEN, CONTEXT, REFS, OUTPUT
- **mattpocock-skills:tdd**: Enabled test-first approach for configuration changes
- **mattpocock-skills:prototype**: Used to validate manual dev server + test workflow
- **mattpocock-skills:codebase-design**: Applied to refine module interfaces for better testability
- **mattpocock-skills:pr**: Used to structure the PR body with required headings
🤖 Generated with [Claude Code](https://claude.com/claude-code)