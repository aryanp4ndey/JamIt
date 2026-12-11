# JamIt

Real-time collaborative music rooms and solo streaming PWA — synced playback with NTP RTT telemetry, equal-power Web Audio crossfade, live room reactions, persistent listening stats, and dual-source audio resolution.

[![CI](https://github.com/aryanp4ndey/JamIt/actions/workflows/ci.yml/badge.svg)](https://github.com/aryanp4ndey/JamIt/actions/workflows/ci.yml)

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Client PWA (Next.js 16 · React 19 · Tailwind v4)"]
        UI["Browse / Room / Profile UI"]
        Player["Global Player + Web Audio Crossfade Engine"]
        WSClient["Room WebSocket Client (clock_sync + reactions)"]
        PWA["Service Worker + MediaSession API"]
    end

    subgraph Server["API & Realtime Server (Hono · ws · Node.js)"]
        REST["REST API (/api/resolve, /api/radio, /api/vibes, /api/stats, /api/lyrics)"]
        Proxy["HTTP Range Audio Proxy (/api/audio/:videoId)"]
        WSHub["WebSocket Room Hub (timeline sync · clock_sync · room:reaction)"]
        Auth["better-auth (Google · Discord · Guest)"]
    end

    subgraph Providers["Upstream Media & Metadata"]
        Jio["JioSaavn (320kbps Primary + Strict Matching)"]
        YT["YouTube Music (ytmusic-api · Radio · Fallback Audio)"]
        Lyrics["Synced Lyrics Provider"]
    end

    subgraph Data["State & Persistence"]
        DB[("PostgreSQL / Neon (prod) or PGlite (local) via Drizzle ORM")]
        Redis[("Upstash Redis (Room State & Rate Limits) / Memory Fallback")]
    end

    UI --> REST
    UI --> WSClient
    Player --> Proxy
    WSClient <-->|WS| WSHub
    REST --> Auth
    REST --> Jio
    REST --> YT
    REST --> Lyrics
    Proxy --> Jio
    Proxy --> YT
    REST --> DB
    Auth --> DB
    WSHub --> Redis
    REST --> Redis
```

---

## Engineering Highlights

- **Authoritative Timeline & NTP Clock Telemetry (`clock_sync`):** Server maintains authoritative room timeline checkpoints (`currentPosition`, `pausedDurationMs`) across play, pause, seek, and track transitions. Connected peers perform WebSocket round-trip clock pings and display live connection latency (`Synced · Xms`).
- **Equal-Power Web Audio Crossfade:** Dual `HTMLAudioElement` pipelines routed through Web Audio `GainNode` cosine/sine curves (`crossfadeSec`) with pre-resolution, inactive element preloading, and `AbortController` guards to prevent overlaps or playback races on manual skips.
- **Strict Multi-Source Audio Resolution:** Scores candidate studio streams on JioSaavn using title normalization, unwanted version-tag filtering (mashup/slowed/remix protection), artist-overlap matching, and 3s duration bounds — falling back seamlessly to YouTube audio streams via an `Accept-Ranges` HTTP proxy (`/api/audio/:videoId`).
- **Solo-to-Room Continuity (`seedRoomState`):** Users can browse, queue curated Spotify Quick Vibe Mixes (`/api/vibes`), and listen with continuous YouTube Music Autoplay Radio (`/api/radio`), then launch a live synced Jam Room pre-seeded with their active track and queue in one click.
- **Listening Analytics & Live Room Reactions:** Records qualifying plays (>5s) to PostgreSQL `listening_history` (`/api/stats/play`, `/api/stats/summary`) for cross-device Recent Plays and Top Tracks/Artists insights, alongside rate-capped real-time emoji reactions over WebSockets (`reaction:send` / `room:reaction`).
- **Installable PWA & Background Playback:** Configured with `manifest.json` shortcuts, iOS safe-area alignment, MediaSession lock-screen metadata/controls, and Android TWA verification support (`assetlinks.json`).

---

## Repository Layout

```text
.
├── client/                  # Next.js 16 + React 19 + Tailwind CSS v4 frontend & PWA
│   ├── public/              # App icons, PWA manifest.json, generated sw.js
│   ├── src/
│   │   ├── app/             # App Router pages (/browse, /room/[code], auth routes)
│   │   ├── components/      # Player, Room, Profile (Listening Stats), Search UI
│   │   ├── hooks/           # useGlobalPlayer, usePlayerEngine, useRoomSocket
│   │   └── lib/             # formatters, timeline interpolation, statsTracker, guestStorage
│   └── tests/               # Client unit tests (node --test via tsx)
├── server/                  # Hono REST + WebSocket server + Drizzle ORM
│   ├── drizzle/             # SQL migrations & Drizzle metadata snapshots
│   ├── src/
│   │   ├── db/              # Postgres / Neon / PGlite connection & Drizzle schema
│   │   ├── lib/             # env (resilient DNS), matching, jiosaavnAudio, ytAudio, roomStore
│   │   ├── routes/          # playlists, rooms, stats routes
│   │   └── ws/              # WebSocket handler & RoomManager
│   └── tests/               # Server matching, timeline, and roomStore tests
├── scripts/
│   ├── dev.mjs              # Standard concurrent dev runner
│   └── dev-lite.mjs         # Low-memory Windows dev runner (512MB API + webpack Next.js)
└── .github/workflows/ci.yml # Automated typecheck, server build, and test workflow
```

---

## Getting Started

### Prerequisites

- **Node.js >= 20** (tested with Node 22)
- Local `PGlite` works out of the box (no external Postgres required locally), or set a Neon/PostgreSQL connection string in `server/.env`.

### 1. Install Dependencies

```bash
npm --prefix server install
npm --prefix client install
```

### 2. Configure Environment

Copy the example environment file and adjust secrets/OAuth keys as needed (see [server/.env.example](./server/.env.example)):

```bash
cp server/.env.example server/.env
```

Optional client override (`client/.env.local`):

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### 3. Run Database Migrations

```bash
npm run db:migrate
```

### 4. Start Development Servers

- **Low-memory dev mode** (recommended on Windows / 8–16GB machines — runs compiled server with a 512MB heap cap + Webpack Next.js dev server):

```bash
npm run dev:lite
```

- **Standard dev mode** (file-watching server + Next.js dev):

```bash
npm run dev
```

Frontend runs at `http://localhost:3000` and API/WebSocket server at `http://localhost:8000` (`/healthz`, `/readyz`).

---

## Verification & CI

Run typechecking across both workspaces, server build verification, and all automated unit tests locally:

```bash
npm run typecheck
npm --prefix server run build
npm test
```

Every push and pull request to `main` automatically runs these checks in [GitHub Actions CI](./.github/workflows/ci.yml).

---

## License & Attribution

Non-Commercial Educational License — see [LICENSE](./LICENSE).
Based on [blu3](https://github.com/bluwwi/blu3) by Heet Vavadiya.
