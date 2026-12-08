# Jam It Client

Real-time collaborative music listening frontend built with Next.js 16, React 19, Tailwind CSS v4, and `better-auth`.

## Commands

Run from the repository root (`npm run dev`) or inside `client/`:

```bash
npm install
npm run dev        # http://localhost:3000
npm run build
npm run start
npm run typecheck
```

## Environment Variables (`client/.env.local`)

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_WS_URL=ws://localhost:8000
NEXT_PUBLIC_APP_URL=http://localhost:3000
```
