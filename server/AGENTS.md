<!-- BEGIN:jamit-server-agent-rules -->
# Jam It Server Agent Rules

## Stack
- Runtime: Node.js (>= 20)
- Framework: Hono (@hono/node-server)
- Database: PostgreSQL / PGlite + Drizzle ORM
- Auth: better-auth + drizzle adapter
- WebSocket: ws library + @hono/node-server
- Cache: Upstash Redis (optional, fail-open) + in-memory cache
- Audio: JioSaavn + YouTube (ytmusic-api / yt-dlp)

## Commands
```bash
npm run dev:single      # tsx src/index.ts
npm run dev             # tsx watch src/index.ts
npm run build           # tsc -p tsconfig.json
npm run typecheck       # tsc --noEmit
npm run db:generate     # drizzle-kit generate
npm run db:migrate      # tsx src/db/migrate.ts
npm run start           # node scripts/start.mjs
```

## Code Conventions
- **Imports order**: (1) env.ts, (2) std lib, (3) framework/deps, (4) internal modules, (5) types
- **No console.log debug statements** — use `console.error` for actual errors
- **Error responses**: always return `{ error: string }` with appropriate status codes
- **Env vars**: loaded once via `src/lib/env.ts` — never call `dotenv.config()` elsewhere
- **DB**: import `db` from `../db/index.js` — never create a second connection
- **WS messages**: typed as discriminated unions (`{ type: "...", ... }`)
- **Routes**: each route file exports a Hono instance; mounted in `src/index.ts`
- **File extensions**: use `.js` extension in all relative imports (TypeScript ESM convention with NodeNext)
<!-- END:jamit-server-agent-rules -->
