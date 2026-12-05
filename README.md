# UNO

![UNO Banner](shared/readme-images/banner.png)

**UNO** is a cozy, real-time 3D multiplayer card room where 2–10 friends gather in a warm living room circle to play, react with live 3D face emotes, and talk over P2P voice chat on both mobile and desktop.

[![React](https://img.shields.io/badge/React-19-blue?logo=react)](https://react.dev/) [![Three.js](https://img.shields.io/badge/Three.js-0.174-black?logo=threedotjs)](https://threejs.org/) [![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socketdotio)](https://socket.io/) [![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-38B2AC?logo=tailwindcss)](https://tailwindcss.com/) [![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite)](https://vite.dev/) [![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs)](https://nodejs.org/)

---

## ✨ Features & Highlights

### 🛋️ Cozy 3D Card Room
- **Floor-Circle Seating**: Up to 10 players sit in a warm, dimly lit 3D living room around a patterned rug and glowing center turn ring, with smooth Bezier card flights straight from your hand to the discard pile.
- **Gaze-Synced Camera & Head Tracking**: Subtle camera parallax follows your pointer on desktop or your phone's gyroscope on mobile (`RelativeOrientationSensor` / `DeviceOrientation`), while your 3D avatar turns its head in real time (`12 Hz` volatile sync) to match where you're looking.
- **Three Graphics Tiers**: Switch seamlessly between **Eco** (minimal geometry for battery life), **Medium** (textured room), and **High** (warm lamp bloom, flickering embers, volumetric moonlight haze, and floating dust motes).
- **Tactile Feedback**: Procedural Web Audio card snaps, mobile haptics, and a shingled hand fan with hover/tap card preview and drag-up-to-throw controls.

### 🎨 Expressive 3D Avatars & Emotes
- **3D Avatar Studio**: Customize skin tones, hairstyles, headwear (beanies, caps, headphones, and rank 1–3 winner crowns), eyewear, masks, outfits, wrist gear, and legwear—or roll a random look paired with one of 200 animal names.
- **Gaze-Anchored 3D Emotes**: Trigger 6 animated face-morph emotes (`laugh`, `sweat`, `smirk`, `angry`, `stare`, `sus`) that animate right on your avatar's face while staying anchored to your live head-gaze direction.

### 🎮 Flexible Rules & Twin Play
- **Classic & Full Freedom Modes**: Play official matching rules with `+2`/`+4` draw stacking, or enable **Full Freedom** for house-rule chaos with free plays, unlimited draws, and room-voted `+2` mistake penalties.
- **Twin Merge (Numbers & Specials)**: Drop matching same-color twin pairs together—including numbers and special action cards (`skip`, `reverse`, `+2`)—to double skip steps, compound draw stacks, or flip direction by parity.
- **UNO Calls & Catching**: Call **UNO** when down to 2 cards or catch opponents who forget before they slip away, with move history grouped by turn and pictorial mini UNO cards.
- **Offline Bot Practice**: Jump straight into a solo match against personality-driven bots anytime without needing a full lobby.

### 🎙️ P2P Voice & Cross-Device Play
- **Zero-Relay WebRTC Audio**: Optional peer-to-peer WebRTC audio mesh (`Perfect Negotiation`, Web Audio VAD speaking glow, and individual mute controls) with STUN built in and optional TURN fallback.
- **Mobile & Desktop PWA**: Installable via `vite-plugin-pwa`, with 5-character room codes, 48-hour persistent rooms with live recent-room quick-join indicators, drag-and-drop lobby seating, and one-tap WhatsApp invite links.

---

## 🎮 Gameplay Preview

<p align="center">
  <img src="shared/readme-images/gameplay-sq.png" alt="UNO 3D Gameplay" width="480" />
</p>

---

## 🛠 Tech Stack

### Frontend
- **Framework**: React 19 + Vite 6 (`vite-plugin-pwa` for installable mobile & desktop support)
- **3D Engine**: Three.js `0.174` (procedural vinyl-clay avatars, single-material card atlas, `InstancedMesh` opponent hands, adaptive DPR)
- **State & Styling**: Zustand 5, Tailwind CSS v4, bundled `@fontsource/fredoka` & `@fontsource/archivo`
- **Networking & Audio**: `socket.io-client` 4.8, native WebRTC P2P audio mesh, procedural Web Audio API SFX

### Backend
- **Runtime & Server**: Node.js 22+, Express 4, Helmet, Compression
- **Real-Time Sync**: Socket.IO 4.8 with authoritative game state (`unoMatch`, `roomCoordinator`, `voteManager`) and WebRTC signaling
- **Persistence & Telemetry**: Optional direct PostgreSQL (`pg`) for 48-hour room recovery, match duration tracking, and daily/total usage rollups

### Shared & Tooling
- **Monorepo**: `pnpm` workspaces (`shared`, `server`, `client`) in plain ESM JavaScript
- **Quality & Testing**: Vitest 3, ESLint 9, Prettier 3

---

## 📂 Project Structure

```text
uno/
├── client/                     # React 19 + Three.js frontend (@uno/client)
│   ├── public/                 # PWA icons, favicon, and inline SVGs
│   └── src/
│       ├── components/         # HUD, modals, icons, layout, and UI primitives
│       ├── game3d/             # 3D engine: core, avatar rig, cards, room, interaction
│       ├── hooks/              # Session, gyro, fullscreen, and tab-lock hooks
│       ├── net/                # Socket.IO client & WebRTC P2P voice mesh
│       ├── pages/              # Home, Avatar, Create, Join, Lobby, Game
│       └── store/              # Zustand stores (profile, room, game, voice)
├── server/                     # Express + Socket.IO backend (@uno/server)
│   └── src/                    # Room coordinator, 48h Postgres store, telemetry, voice signaling
├── shared/                     # Shared game rules & constants (@uno/shared)
│   ├── readme-images/          # Banner and square 8-player gameplay image
│   └── src/                    # Card catalog, UNO match engine, emotes, data JSONs
├── scripts/                    # Render build, asset size check, and env verification
├── tests/                      # Vitest unit & integration test suites
├── render.yaml                 # Single-service Render deployment blueprint
└── package.json                # pnpm workspace scripts and dev tooling
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: `v22+`
- **pnpm**: `v9+` (`corepack enable`)

### 1️⃣ Clone & Install

```bash
git clone https://github.com/yashthorat7/uno.git
cd uno
pnpm install
```

### 2️⃣ Configure Environment

Optionally copy `.env.example` to `.env` to customize your server port or WebRTC TURN relay:

```env
PORT=3001
DATABASE_URL=
STATS_TZ=Asia/Kolkata
```

### 3️⃣ Run Locally

Starts both the Vite client (`:5173`) and Express/Socket.IO server (`:3001`) in parallel:

```bash
pnpm dev
```

### 📜 Available Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run client and server in parallel for local development |
| `pnpm build` | Build the production client bundle (`client/dist`) |
| `pnpm start` | Serve the production app via Express |
| `pnpm test` | Run the full Vitest test suite |
| `pnpm lint` | Check code quality and formatting rules with ESLint |
| `pnpm format` | Format codebase with Prettier |

---

## 🧩 Detailed System Overview

### 🎯 Authoritative Game Engine
- **`@uno/shared` Single Source of Truth**: Both server multiplayer matches and client offline bot matches run on the same pure `unoMatch.js` engine—handling 1–2 deck shoe scaling (`2–5` vs `6–10` players), Twin Merge for numbers and special cards, `+2`/`+4` draw stacking, UNO call/catch windows, and turn-grouped move logs.
- **Reconnect, 48h Rooms & Host Grace**: Disconnected players retain their seats during grace windows, rooms stay valid for 48 hours (surviving empty lobbies and server restarts via PostgreSQL), and `Join Room` surfaces the 3 most recently active rooms with live empty/lobby/playing status indicators.

### ⚡ 60–120 FPS WebGL Architecture
- **Zero-GC Render Loop**: Pre-allocated scratch vectors/matrices, single-atlas card UV mapping, `InstancedMesh` opponent card fans, and merged static room geometries keep draw calls minimal across mobile GPUs.
- **Adaptive DPR & Disposal**: Dynamically steps down device pixel ratio under frame-time pressure and cleanly disposes WebGL geometries, materials, and textures on route transitions.

### 🔊 Zero-Relay P2P Voice Mesh
- **Perfect Negotiation**: Uses polite/impolite peer roles with pre-SDP ICE candidate queueing and rollback safety so audio connects cleanly even under React StrictMode or simultaneous joins.

---

## ☁️ Deployment

The repository includes a [`render.yaml`](render.yaml) blueprint for single-service Node hosting (`pnpm install --frozen-lockfile && pnpm build` → `pnpm start`, health check at `/health`).

For players behind strict NATs or mobile carrier networks, optionally configure `METERED_TURN_DOMAIN` and `METERED_TURN_API_KEY` (or `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`) for WebRTC voice fallback.

---

## ❤️ Developed By

👨‍💻 **Yash Thorat**

Feel free to suggest improvements, or report issues!

⭐ Don't forget to star this repository if you find it useful!
