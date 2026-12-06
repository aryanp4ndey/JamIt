# JamIt

Real-time collaborative music listening rooms. Create rooms, queue tracks together, chat with GIFs, manage playlists, and listen in sync.

## Structure

- `client/` — Next.js 16 + React 19 + Tailwind CSS v4 frontend
- `server/` — Hono + WebSocket (`ws`) + Drizzle ORM (`PGlite` / PostgreSQL) + `better-auth` backend

## Quick Start

```bash
# 1. Install dependencies
npm --prefix server install
npm --prefix client install

# 2. Configure environment (defaults work locally out of the box)
cp server/.env.example server/.env

# 3. Run database migrations
npm run db:migrate

# 4. Start both backend (http://localhost:8000) and frontend (http://localhost:3000)
npm run dev
```

## License & Attribution

Non-Commercial Educational License — see [LICENSE](./LICENSE).
Based on [blu3](https://github.com/bluwwi/blu3) by Heet Vavadiya.
