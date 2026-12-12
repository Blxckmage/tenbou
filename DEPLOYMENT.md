# Deployment

Riichi Tracker deploys to Cloudflare as two pieces, from the CLI:

1. **Room server** — a Worker (`worker/index.ts`) with Durable Objects,
   deployed with `wrangler deploy`. Live at
   `https://mochiten-rooms.<account>.workers.dev`.
2. **Frontend** — the built PWA (`dist/`) on Cloudflare Pages, deployed
   with `wrangler pages deploy`. Live at
   `https://mochiten.<account>.pages.dev`.

The frontend finds the Room server via `VITE_ROOM_SERVER_URL`, which is
**baked in at build time** (`src/data/remote.ts`). A Pages build without
it talks to its own origin, where there is no Room server. The Worker
sends CORS headers so the cross-origin calls work.

No custom domain is required. (With one, you can instead route
`/rooms/*` on the same zone to the Worker and build without the env
var.)

## Prerequisites

- Cloudflare account; be logged in:

  ```bash
  npx wrangler login
  npx wrangler whoami   # confirm
  ```

- Node 26 (matches `.github/workflows/build.yaml`).

## 1. Rate-limit KV namespace

Room creation is limited to 10 rooms/IP/hour via a KV namespace bound
as `RATE_LIMIT` in `wrangler.jsonc`. The IDs committed there belong to
the project account; on a **new** Cloudflare account, recreate the
namespaces and paste the new IDs in:

```bash
npx wrangler kv namespace create RATE_LIMIT
npx wrangler kv namespace create RATE_LIMIT --preview
```

(If `wrangler.jsonc` still has empty IDs it will refuse to run any
command — move it aside temporarily, create the namespaces, then
restore it with the printed IDs filled in.)

## 2. Deploy the Room server

```bash
npm test                # sanity: 117 tests
npx wrangler deploy     # prints the workers.dev URL
```

## 3. Deploy the frontend

```bash
VITE_ROOM_SERVER_URL=https://mochiten-rooms.<account>.workers.dev npm run build
npx wrangler pages project create mochiten --production-branch=main  # once only
npx wrangler pages deploy dist --project-name mochiten
```

Redeploys: repeat the build (with the env var) and `pages deploy`.
Frontend and Worker must be deployed from the same commit — the
protocol version (`ROOM_PROTOCOL_VERSION` in `shared/room.ts`, currently
3) must match on both sides.

## 4. Verify

```bash
# Create a room (expect HTTP 200 with a room code):
curl -i -X POST https://mochiten-rooms.<account>.workers.dev/rooms \
  -H 'content-type: application/json' \
  -d '{"bottomWind":"2","round":2,"roundWind":"1","repeats":0,"scores":[25000,25000,25000,25000],"riichiSticks":0,"riichi":[false,false,false,false],"settings":{"noYakuFu":false,"noYakuDora":false,"openTanyao":true,"ryuuiisouHatsu":false,"multiYakuman":true,"doubleYakuman":true,"kiriageMangan":false,"kazoeYakuman":true,"doubleWindFu":true,"rinshanFu":true,"sanma":null,"northYakuhai":false,"akadora":true,"usePao":false,"otherScoring":false,"disabledYaku":[],"enabledLocalYaku":[]}}'
```

Then open the Pages URL on two phones on **separate networks**, create
a room on one, join it on the other, pick Seats until the Lobby
completes (3 Seats for sanma, 4 for yonma), and confirm the Pen holder
can start the game and both Compass views stay in sync.

## Notes

- **Rate limiting:** 10 room creations per IP per hour (`429` after
  that), counted in KV under `rl:<ip>`.
- **Protocol mismatch:** a Client whose protocol version differs from
  the server's is refused with `{ "t": "error", "code": "protocol-mismatch" }`.
- **AGPL:** the app header/footer link to the GitHub source and the
  AGPL-3.0 license text; keep both in any deployment.
- **Rooms expire** after `ROOM_TTL_MS` of inactivity; an expired Room
  code tells joining Clients to start a new room.
- **Local dev:** `npm run dev` for the frontend; `npx wrangler dev`
  for the Worker (uses the preview KV namespace). Point the frontend
  at it with `VITE_ROOM_SERVER_URL=http://localhost:8787 npm run dev`.
