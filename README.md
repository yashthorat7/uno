<div align="center">
  <br />
  <img src="client/public/favicon.svg" alt="UNO" width="96" />
  <br /><br />
  <h1>UNO</h1>
  <p><strong>A warm, cozy 3D card room for friends and family to gather, talk, and play UNO together.</strong></p>
</div>

<br />

---

## Cozy by Design

Most online card games feel like sterile spreadsheets. **UNO** drops you and up to nine friends into a warm, dimly lit 3D living room seated in a circle around a glowing center ring.

- **A Living Room Vibe** — Soft lamp light, warm wood tones, a glowing turn ring at the center of the circle, and smooth card flights straight from your hand to the pile.
- **Look Around the Room** — Subtle camera parallax follows your pointer on desktop or your phone's gyroscope on mobile, while your 3D avatar turns its head to match where you're looking.
- **Three Graphics Tiers** — Switch anytime between **Eco** (lightweight and battery-friendly), **Medium** (textured room), and **High** (warm flames, drifting embers, window moonlight haze, and floating dust motes).
- **Tactile Feedback** — Procedural Web Audio card snaps, subtle haptics on mobile, and a drag-up-to-throw card fan that feels natural on both touchscreens and mice.

---

## Expressive 3D Avatars

Step into the **Avatar Studio** before you deal:

- **Mix & Match Style** — Customize skin tones, hairstyles, headwear (beanies, monkey caps, headphones, and winner crowns), eyewear, masks, outfits, wrist gear, and legwear, or roll a random look paired with one of 200 cute animal names.
- **Live Face Emotes** — React to a brutal `+4` right on your 3D character's face (`laugh`, `sweat`, `sus`, `angry`, `stare`, `teeth`) with floating comic stickers above your head.

---

## Ways to Play

| Feature | How It Works |
| :--- | :--- |
| **Classic & Full Freedom** | Play by official matching rules with `+2`/`+4` draw stacking, or flip on **Full Freedom** for house-rule chaos with free plays, unlimited draws, and room-voted `+2` penalties. |
| **2–10 Player Rooms** | Spin up a public or secret room with a 5-character code, share a one-tap WhatsApp invite link, and pick your seat around the lobby circle. |
| **Twin Play & UNO Calls** | Drop matching twin pairs together, call **UNO** when you're down to two cards, or catch someone who forgot before they slip away. |
| **Offline Bot Practice** | Want a quick solo round? Jump into a room with bots anytime without needing a full group online. |
| **P2P Voice Chat** | Optional peer-to-peer WebRTC audio lets everyone talk while playing, with speaking glow around active avatars and individual mute controls. |
| **Private & Installable** | Gated by a shared room passcode with HMAC-signed sessions, and installable as a PWA on mobile and desktop. |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Workspace** | `pnpm` monorepo (`shared`, `server`, `client`) in plain ESM JavaScript |
| **Client** | React 19, Vite, Tailwind CSS v4, Zustand, Three.js, `vite-plugin-pwa` |
| **Server** | Node.js 22+, Express, Socket.IO (authoritative game state & WebRTC signaling) |
| **Voice** | Zero-relay P2P WebRTC audio mesh (`STUN` built in, optional `TURN` fallback) |

---

## Quick Start

1. **Install dependencies**

   ```bash
   pnpm install
   ```

2. **Configure environment**

   Copy `.env.example` to `.env` and set your shared passcode and session secret:

   ```env
   PORT=3001
   FAMILY_PASSCODE=changeme
   SESSION_SECRET=replace-with-random-secret
   ```

3. **Start developing**

   Runs the Vite client (`:5173`) and Express/Socket.IO server (`:3001`) together:

   ```bash
   pnpm dev
   ```

---

## Scripts

| Command | Purpose |
| :--- | :--- |
| `pnpm dev` | Run client and server in parallel for local development |
| `pnpm build` | Build the production client bundle |
| `pnpm start` | Serve the production app via Express |
| `pnpm test` | Run the Vitest test suite |
| `pnpm lint` | Check code formatting and lint rules with ESLint |
| `pnpm format` | Format files with Prettier |

---

## Deployment

The repo includes a `render.yaml` blueprint for single-service Node hosting (`pnpm install --frozen-lockfile && pnpm build` -> `pnpm start`, health check at `/health`).

Set `FAMILY_PASSCODE` in your host environment (`SESSION_SECRET` is auto-generated). For players behind strict NATs or mobile networks, you can optionally configure `METERED_TURN_DOMAIN` and `METERED_TURN_API_KEY` (or `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`) for WebRTC voice fallback.
