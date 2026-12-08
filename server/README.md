# Jam It Server

Real-time collaborative music room backend for **Jam It**. Powers room state, synchronized playback, collaborative queues, chat, playlists, and audio resolution across JioSaavn + YouTube. Built with Hono, Drizzle ORM (PostgreSQL / PGlite), `better-auth`, and WebSockets (`ws`).

## Quick Start

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run dev:single
```

Server runs on `http://localhost:8000`. Health: `/healthz`. Readiness: `/readyz`.
