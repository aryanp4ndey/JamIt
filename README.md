# JamIt

Real-time collaborative music rooms and solo streaming PWA — synced playback with NTP RTT telemetry, equal-power audio crossfade, live room reactions, persistent listening stats, and dual-source audio resolution.

[![CI](https://github.com/aryanp4ndey/JamIt/actions/workflows/ci.yml/badge.svg)](https://github.com/aryanp4ndey/JamIt/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20App-jamm--it.vercel.app-111827?style=flat&logo=vercel)](https://jamm-it.vercel.app)

<p align="center">
  <img src="./docs/demo.gif" alt="JamIt Walkthrough — Browse Home, Synced Lyrics, Crossfade & Live Jam Room Reactions" width="900" />
</p>

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/browse-home.png" alt="Solo Browse Home & Quick Vibe Mixes" /><br />
      <sub><strong>Music Home</strong> — Album-themed hero card, Liked collection & Spotify Quick Vibe Mixes</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/player-lyrics.png" alt="Expanded Player with Synced Lyrics & Autoplay Radio" /><br />
      <sub><strong>Expanded Player</strong> — Time-synced lyrics, equal-power crossfade & Autoplay Radio queue</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/jam-room.png" alt="Real-time Jam Room with Reactions and RTT Telemetry" /><br />
      <sub><strong>Real-Time Jam Room</strong> — NTP sync telemetry (<code>Synced · ms</code>) & floating emoji reactions</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/mobile-pwa.png" alt="Mobile PWA & Background Playback Experience" /><br />
      <sub><strong>Mobile PWA</strong> — iOS/Android safe-area responsive layout, mini-player & lock-screen MediaSession</sub>
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Client PWA (Next.js 16 · React 19 · Tailwind v4)"]
        UI["Browse / Room / Profile UI"]
        Player["Global Player + Dual-Element Crossfade"]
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
- **Equal-Power Dual-Element Crossfade:** Dual `HTMLAudioElement` pipelines using equal-power `cos` / `sin` gain curves (`crossfadeSec`) with pre-resolution, inactive element preloading, and `AbortController` guards to deliver smooth transitions without Web Audio background suspension on iOS/Android.
- **Strict Multi-Source Audio Resolution:** Scores candidate studio streams on JioSaavn using title normalization, unwanted version-tag filtering (mashup/slowed/remix protection), artist-overlap matching, and 3s duration bounds — falling back seamlessly to YouTube audio streams via an `Accept-Ranges` HTTP proxy (`/api/audio/:videoId`).
- **Solo-to-Room Continuity (`seedRoomState`):** Users can browse, queue curated Spotify Quick Vibe Mixes (`/api/vibes`), and listen with continuous YouTube Music Autoplay Radio (`/api/radio`), then launch a live synced Jam Room pre-seeded with their active track and queue in one click.
- **Listening Analytics & Live Room Reactions:** Records qualifying plays (>5s) to PostgreSQL `listening_history` (`/api/stats/play`, `/api/stats/summary`) for cross-device Recent Plays and Top Tracks/Artists insights, alongside rate-capped real-time emoji reactions over WebSockets (`reaction:send` / `room:reaction`).
- **Installable PWA & Background Playback:** Configured with `manifest.json` shortcuts, iOS safe-area alignment, MediaSession lock-screen metadata/controls, and Android TWA verification support (`assetlinks.json`).

---

## Capacity & Scaling Profile

Realistic capacity for JamIt's current architecture across free-tier hosting vs. dedicated single-node deployment:

| Dimension | Current Free Tier (`Vercel Hobby` + `Render Free` + `Neon Free` + `Upstash Free`) | Dedicated Single Node (`Render Standard` 1 vCPU / 2 GB + `Neon Launch` + `Upstash PAYG`) | Bottleneck & Scaling Path |
| :--- | :--- | :--- | :--- |
| **Concurrent Listeners & Jam Rooms** | **~100 – 250 concurrent** | **~2,000 – 4,000+ concurrent** | Node `ws` connections & in-memory `RoomManager` — add Redis Pub/Sub to scale horizontally across instances. |
| **Registered Users & Listening History** | **~10K – 50K users** / **~1.5M – 2M plays** (~500 MB–1 GB Neon free storage) | **100K+ users** / **10M+ plays** (usage-based storage & compute) | Postgres row writes stay small (~200–300B/play); Neon connection pooler handles concurrency. |
| **Streamed Songs / Month** | **Millions of resolves** on JioSaavn direct CDN (~2 KB JSON vs proxied audio); proxy fallback only for YouTube/fallback | Effectively bounded by DB/Redis rather than Render audio egress | `/api/audio/:videoId` automatically serves as proxy fallback & download stream while direct JioSaavn CDN offloads ~90%+ audio bytes. |
| **API Rate & Sync Overhead** | **500K Upstash Redis cmds/mo** (~100K–125K rate-limited checks; fails open if exceeded) | Scales cleanly on Pay-As-You-Go ($0.20 / 100K commands) | Enforces sliding-window limits (`30–60 req/min` per IP on `/api/search`, `/api/resolve`, `/api/radio`, `/api/vibes`, `/api/lyrics`). |
| **Cold Starts** | ~30–60s after 15 min idle (Render Free + Neon scale-to-zero) | **Always-on / 0s cold start** on API; optional disabled scale-to-zero on Neon | Eliminated immediately on paid compute tiers. |

### Architecture Optimizations & Next Scaling Levers
1. **Direct CDN Audio + Proxy Fallback (Implemented):** `/api/resolve` serves CORS-enabled JioSaavn CDN streams (`Access-Control-Allow-Origin: *`, `HTTP 206` Range) directly to clients with automatic fallback to `/api/audio/:videoId` on error, alongside preloaded inactive `<audio>` swapping for sub-50ms background track transitions.
2. **Distributed WebSocket Rooms:** Moving `advanceTimers` and `room:*` broadcasts onto Redis Pub/Sub enables multi-instance horizontal scaling beyond a single Node heap.
3. **Shared Upstream Cache:** Moving per-process `audioCache`, `/api/radio`, and `/api/lyrics` caches into Redis reduces duplicate calls to YouTube Music and JioSaavn across active users.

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
