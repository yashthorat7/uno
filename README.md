# Uno

Multiplayer 3D Uno web app with a cozy Three.js tabletop room, custom 3D avatars, authoritative Socket.IO gameplay, bot practice mode, and P2P WebRTC voice chat.

## Features

- **3D Table & Avatars:** Cozy Three.js room for 2–10 seated players, avatar studio, head-gaze/gyro camera, and 3D face emotes
- **Game Modes:** Authoritative Socket.IO multiplayer, Classic & Full Freedom rules, twin play, UNO/caught calls, and offline bots
- **Voice & PWA:** Optional WebRTC P2P audio mesh (`STUN` / optional `TURN`), passcode access gate, and installable PWA

## Stack

- **Monorepo:** `pnpm` workspaces (`shared`, `server`, `client`) in plain ESM JavaScript
- **Client:** React 19, Vite, Tailwind CSS v4, Zustand, Three.js, `vite-plugin-pwa`
- **Server:** Node.js 22+, Express, Socket.IO

## Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Copy `.env.example` to `.env` and set `FAMILY_PASSCODE` and `SESSION_SECRET`:

   ```env
   PORT=3001
   FAMILY_PASSCODE=changeme
   SESSION_SECRET=replace-with-random-secret
   ```

3. Run client (`:5173`) and server (`:3001`) in development:

   ```bash
   pnpm dev
   ```

## Scripts

- `pnpm lint` — run ESLint
- `pnpm test` — run Vitest suite
- `pnpm build` — build production client bundle
- `pnpm start` — serve production build via Express

## Deploy

Includes `render.yaml` for Node hosting (`pnpm install --frozen-lockfile && pnpm build`, `pnpm start`, health check `/health`). Set `FAMILY_PASSCODE` (and optional `TURN_*` / `METERED_TURN_*` variables for strict NATs) in your environment; `SESSION_SECRET` is auto-generated.
