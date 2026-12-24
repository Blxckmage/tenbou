# Deployment

One Cloudflare Worker serves everything:

- the built PWA (`dist/`, via the `ASSETS` binding in `wrangler.jsonc`)
- the Room server API + WebSocket (`worker/index.ts`, routes `/rooms/*`)

Live at `https://tenbou-rooms.<account>.workers.dev`. Same-origin, so
the frontend needs no server URL configured (`VITE_ROOM_SERVER_URL` in
`src/data/remote.ts` exists only as an override for split-origin
deployments; the Worker answers CORS either way).

> **#31 rename note:** the worker was renamed `mochiten-rooms` → `tenbou-rooms`
> and deployed as `tenbou-rooms.…workers.dev`; live-test defaults point there.
> Renaming created a **new** Durable Object namespace, so Rooms alive at
> redeploy time were lost (they expire after 12h regardless). At that
> rename the `RATE_LIMIT` KV namespace id was left unchanged and carried
> over. The old `mochiten-rooms` worker has since been deleted (#54).
> This change (#75) removes the `RATE_LIMIT` KV binding in code and
> replaces it with the `RateLimiter` Durable Object (`RATE_LIMITER`,
> migration `v2`).

## Prerequisites

- Cloudflare account; be logged in:

  ```bash
  bunx wrangler login
  bunx wrangler whoami   # confirm
  ```

- Bun 1.4.4 (the `packageManager` pin in `package.json`; CI reads it via
  `oven-sh/setup-bun`).

## 1. Rate limiting

Room creation is limited to 10 rooms/IP/hour by a `RateLimiter` Durable
Object (`RATE_LIMITER` in `wrangler.jsonc`). The first deploy that adds
this class must apply migration tag `v2`
(`new_sqlite_classes: ["RateLimiter"]`). No KV namespace is required.

After cutover, any leftover `RATE_LIMIT` KV namespace in the Cloudflare
account is unused and can be cleaned up manually.

Rolling back past Durable Object class lifecycle migration `v2` is
blocked: Cloudflare does not allow a rollback to cross a Durable Object
class lifecycle change. A later normal deploy can still delete a class
with a `deleted_classes` migration, which drops that class's stored
data. Keep the `v2` tag in `wrangler.jsonc` on subsequent deploys.

## 2. Build and deploy

`dist/` must exist before deploying — the Worker uploads it as assets.

Preferred path: dispatch the manual **Deploy Worker** GitHub Actions
workflow (below). Local `bun run deploy:worker` remains the fallback.

```bash
bun install          # install with the pinned Bun runtime
bun run test         # sanity check
bun run build        # tsc + vite → dist/
bun run deploy:worker # Worker + assets; prints the workers.dev URL
```

Redeploys repeat these commands. Front- and backend ship
together, so the protocol version (`ROOM_PROTOCOL_VERSION` in
`shared/room.ts`, currently 5) always matches on both sides.

The first deploy of `main` carrying `#75` applies Durable Object
migration `v2` (`new_sqlite_classes: ["RateLimiter"]`).

### GitHub Actions (manual)

Repository secrets (Settings → Secrets and variables → Actions):

- **Required:** `CLOUDFLARE_API_TOKEN`
- **Optional / recommended:** `CLOUDFLARE_ACCOUNT_ID` — required if the
  token can access multiple accounts or does not have Account Settings
  Read.

Minimum Cloudflare API token permissions (Durable Objects have no
separate roles; they inherit access from the Worker that implements
them):

- Account-owned API token (recommended granular model): Workers
  **Editor** scoped to the `tenbou-rooms` Worker, or at the Workers
  product scope.
- Legacy API token: `Account: Workers Scripts: Edit` (plus
  `Account: Account Settings: Read` if omitting `CLOUDFLARE_ACCOUNT_ID`).
- No KV, R2, D1, or Zone Routes permissions are needed for deploying
  `tenbou-rooms` as currently configured.

Trigger: Actions → **Deploy Worker** → **Run workflow** → select branch
`main` (other branches fail fast) → **Run workflow**. The job runs
`bun install --frozen-lockfile`, `bun run test`, `bun run lint`, and
`bun run build` before `bun run deploy:worker`. Concurrency uses
`cancel-in-progress: false` so an in-flight Durable Object migration is
never canceled mid-deploy. **Live Gate** stays a separate manual step
so deploys do not spend the 10/IP/hour room quota automatically.

## 3. Verify

```bash
# Homepage serves the app:
curl -i https://tenbou-rooms.<account>.workers.dev/

# Create a room (expect HTTP 200 with a room code):
curl -i -X POST https://tenbou-rooms.<account>.workers.dev/rooms \
  -H 'content-type: application/json' \
  -d '{"bottomWind":"2","round":2,"roundWind":"1","repeats":0,"scores":[25000,25000,25000,25000],"riichiSticks":0,"riichi":[false,false,false,false],"settings":{"noYakuFu":false,"noYakuDora":false,"openTanyao":true,"ryuuiisouHatsu":false,"multiYakuman":true,"doubleYakuman":true,"kiriageMangan":false,"kazoeYakuman":true,"doubleWindFu":true,"rinshanFu":true,"sanma":null,"northYakuhai":false,"akadora":true,"usePao":false,"otherScoring":false,"disabledYaku":[],"enabledLocalYaku":[]}}'
```

Then run the live multi-client gate — several browser contexts act as
separate phones against the deployment (yonma created through the UI,
sanma seeded via API, Lobby → Compass sync, a Pen-holder write landing
on every Client, plus the protocol refusals):

```bash
bun run test:live    # or dispatch the "Live Gate (manual)" workflow
                   # override target with LIVE_BASE_URL=...
```

Each run creates ~3 rooms against production (well under the
10/IP/hour limit); rooms expire on their own by TTL. The gate is
manual-only by design — PR CI keeps the mock-server E2E as its
blocking suite. A solo smoke test on a real phone (open the URL,
create a room, claim a seat) is a welcome extra, not a requirement.

- **Message ordering:** `welcome` rides the first `hello` and precedes
  that hello's own deliveries. A prior socket's disconnect broadcasts
  (`presence`/`seats`, plus `pen` if it held the Pen) go to every live
  socket, including one that has not helloed yet, so they may land
  before `welcome` (#64) — assert welcome precedes that hello's error
  with only those types allowed before it. The first socket on a fresh
  Room has no prior disconnect and may assert first-message `welcome`.
- **Iterating:** a full run spends ~3 of the 10/IP/hour room budget
  (see Rate limiting below). While iterating, run a single test, e.g.
  `nix develop --command bunx playwright test --config playwright.live.config.ts -g "protocol refusals"`,
  from a `main`-equivalent tree (see CLAUDE.md, live gate target), and
  run the full gate once.

## Notes

- **Rate limiting:** 10 room creations per IP per hour (`429` after
  that), counted in a per-IP `RateLimiter` Durable Object. A leftover
  `RATE_LIMIT` KV namespace is unused after cutover and can be deleted
  manually.
- **Protocol mismatch:** a Client whose protocol version differs from
  the server's is refused with `{ "t": "error", "code": "protocol-mismatch" }`.
  Protocol 5 (#55) adds a per-Client rebind token on `hello`/`welcome`.
  After this deploy, a saved ClientId from protocol 4 (id only, no token)
  is refused once; the Client stores the newly welcomed pair and later
  reloads rebind normally.
- **AGPL:** the app header/footer link to the GitHub source and the
  AGPL-3.0 license text; keep both in any deployment.
- **Rooms expire** after `ROOM_TTL_MS` of inactivity; an expired Room
  code tells joining Clients to start a new room.
- **Local dev:** `bun run dev` for the frontend; `bun run dev:worker`
  for the Worker (serves `dist/` — rebuild after frontend changes, or
  point the dev frontend at the Worker with
  `VITE_ROOM_SERVER_URL=http://localhost:8787 bun run dev`).
- **Custom domain:** add one to the Worker in the dashboard
  (Workers & Pages → tenbou-rooms → Settings → Domains & Routes);
  frontend and API move together since they share the origin.
