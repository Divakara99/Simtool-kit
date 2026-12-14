# SIM Toolkit — Secret Messaging & Calling

A **mobile-first web app styled identically to the classic Android "SIM Toolkit"** system
utility that hides a full-featured, real-time secret messaging and live audio/video
calling platform (WhatsApp-style) powered by **Supabase** (Auth · Postgres · Realtime ·
Storage) and **WebRTC**.

Built with **React + Vite + TypeScript + Tailwind CSS + Lucide icons**.

---

## 🔒 The disguise

Opening the app shows a plain, utilitarian classic Android **SIM Toolkit** screen:

> Local Phonebook · Carrier Services · Roaming · **SIM Info** · **PIN Management** ·
> Call Settings · Cell Broadcast

### Secret triggers (either one unlocks the hidden app)

| Trigger | How |
| --- | --- |
| **5-tap** | Tap **"SIM Info"** — the page does **not** open immediately: the app waits **4 s** (inside the requested 3–5 s window). **5 taps within that window → unlock** (the page never opens). Fewer than 5 taps → the **SIM Info page opens** when the window ends. Once the page is open, 5 taps on it (within 4 s) also unlock. |
| **Secret PIN** | Open **PIN Management** and enter the PIN — default **`1234`** (change it in *Settings → Change secret PIN* inside the app) |

### Always back to the main home screen

- **Browser back button** while unlocked → immediately wipes the chat and returns to
  the **main SIM Toolkit home screen** (it never navigates away from the app mid-work;
  one more back press from the locked home screen leaves the page normally).
- **Switching to another tab/app and returning** (`visibilitychange`, `pagehide`,
  `pageshow`) → always lands on the **main SIM Toolkit home screen**.
- There is **no `window blur` lock**: clicking around the surrounding page while
  working never kicks you out of the session.

> **Exception:** during an **active live audio/video call** (ringing / connecting /
> connected) the lock is skipped, so a screen-lock during a call can't kill the session.

> **Exception:** during an **active live audio/video call** (ringing / connecting /
> connected) the lock is skipped, so a screen-lock during a call can't kill the session.

Auth sessions **persist on the device** (`persistSession: true`) — after a panic-lock
only the secret trigger is needed to re-enter; no re-login.

---

## ✨ Features

### Authentication & privacy
- One-time **Email + Password** login/signup (Supabase Auth, auto-confirm enabled)
- Public **`profiles`** table (`id, username, display_name, avatar_url, about, last_seen`) —
  **never contains email addresses**
- Your email is visible **only to you**, inside *Settings → Account (private)*
- Strict **Row Level Security** on every table

### Messaging (Supabase Realtime + Storage)
- Home tabs: **Chats · Status/Updates · Call History**, search bar, **New Chat** button
- **Two-person user search** (never email): type **`F`** to find **female** accounts
  or **`M`** to find **male** accounts (gender chosen at signup / in Settings);
  any other search must be **at least 3 characters** (display name or username)
- **1-on-1 and group chats** with realtime `postgres_changes`
- Text, **emojis**, **reply-to**, **edit**, **delete for me / for everyone**,
  **forward**, **starred messages**
- **Message actions via press & hold**: long-press a message to select it, then use
  the **⋮ (top right)** menu → **Delete · Edit · Forward · See status
  (sent / delivered / seen)** · Reply · Copy · Star. Plain taps do nothing;
  tap again to adjust an existing selection, ✕ to exit.
- Attachments: **photos, videos, documents** and **voice notes** (MediaRecorder)
  stored in the private **`chat-media`** Storage bucket (signed URLs)
- **Typing indicators**, **online / last-seen** (Supabase Presence),
  **ticks**: ✓ sent → ✓✓ delivered → ✓✓ blue read
- Chat controls: **archive · pin · mute · clear · export chat** (.txt)
  *(account blocking was removed by request)*

### Two-person privacy
Designed as a private app for **exactly two people** (one account each):
- **Once a chat is open, no names and no emails are shown** — the header, contact
  info, call screens and reply quotes use a neutral *Chat / Contact* label with
  only the avatar, presence and message content visible
- Emails are never displayed to the other person anywhere in the app (your own
  email only inside your private Settings)
- Each account picks **Male / Female** at signup (editable in Settings) — that
  powers the **F / M** people-search shortcuts

### Real two-way calling (WebRTC + Supabase signaling)
- Real `getUserMedia({ audio: true, video: true })` / `{ audio: true, video: false }`
  streams — both sides transmit and receive **live mic audio and camera video**
- Signaling over Supabase Realtime Broadcast on **`call-signaling:<userId>`** with events:
  `incoming-call`, `offer`, `answer`, `call-accepted`, `call-rejected`, `ice-candidate`,
  `end-call`
- STUN: `stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`
  + optional TURN via `VITE_TURN_URL` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL`
  for strict mobile-carrier NAT traversal
- **Incoming call overlay**: full-screen ringing, ringtone (WebAudio), green Accept /
  red Decline
- **Video call screen**: full-screen remote feed (`<video autoPlay playsInline>`),
  **draggable muted local PiP**, live timer, mute, camera on/off, **flip front/back**,
  speaker toggle (best-effort `setSinkId`), red end-call
- **Voice call screen**: clean audio UI with `<audio autoPlay>`, timer, mute, end-call
- Every call persisted to **`call_logs`** (incoming/outgoing, audio/video, missed/
  declined, duration) and shown in the Call History tab

---

## 🚀 Quick start

```bash
# 1. install
npm install

# 2. configure (already set for this deployment — see .env.example)
cp .env.example .env      # then fill in your Supabase URL + anon/publishable key

# 3. run
npm run dev               # http://localhost:5173
```

### Apply the database schema

The complete schema (tables, RLS policies, triggers, indexes, realtime publication,
storage bucket + policies, RPCs) lives in [`supabase/schema.sql`](supabase/schema.sql).
Run it in the Supabase **SQL Editor** (or `supabase db push` if you use the CLI).

### Demo accounts (seeded in this project)

| Email | Password | Username |
| --- | --- | --- |
| `alice.demo@simtool.test` | `DemoPass123!` | `alice` |
| `bob.demo@simtool.test` | `DemoPass123!` | `bob` |

Open the app in **two browsers/windows** (or one normal + one private window), sign in
as Alice and Bob, unlock with the secret trigger, find each other by **username**, and
try messaging + audio/video calls live.

---

## ☁️ Deploy to Netlify

The repo ships with [`netlify.toml`](netlify.toml) (build command, publish dir,
Node 20, SPA fallback) plus a committed `.env`, so a deploy needs **zero extra
configuration** — the Supabase URL + anon key are public client values that Vite
bakes into the bundle anyway.

**Option A — Git integration (recommended; auto-deploys on every push):**

1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site** →
   **Import an existing project** → **GitHub**
2. Authorize Netlify and pick **`Divakara99/Simtool-kit`**
3. Pick the branch: `main` (merge PR #1 first) — or
   `arena/e18fd89c-simtool-kit` to deploy this branch as-is
4. Build command & publish directory are pre-filled from `netlify.toml`
   (`npm run build` / `dist`) — leave them as-is
5. **Deploy** → live at `https://<site-name>.netlify.app` in about a minute

**Option B — drag & drop (instant, no GitHub needed):**

```bash
npm run build        # produces dist/ (already contains _redirects)
```
Then drop the **`dist`** folder onto [app.netlify.com/drop](https://app.netlify.com/drop).

**Option C — Netlify CLI (from your own machine):**

```bash
npm i -g netlify-cli
netlify init                          # link this repository
netlify deploy --prod --dir=dist      # build + publish
```

> Demo logins work immediately on the deployed site (email auto-confirm is on).
> For calls across strict mobile-carrier NATs, set the optional `VITE_TURN_*`
> values under **Site settings → Environment variables** on Netlify and redeploy.

---

## 📱 PWA install (Android / browser)

The app ships a full install setup — open it in Chrome on Android and you get
an **"Install SIM Toolkit"** banner inside the unlocked chat home (plus an
**Install app** row in Settings); the browser's own add-to-home-screen prompt
works too. Installed, it opens in its own window as a normal-looking
**SIM Toolkit** app icon.

- `public/manifest.webmanifest` — name/icon/start_url, `display: standalone`,
  theme `#e8e8e8` (matches the carrier-utility look)
- `public/sw.js` — offline shell (network-first pages, cache-first build
  assets); registered from `src/main.tsx`
- `public/icon-192.png` / `icon-512.png` / `icon-180.png` — SIM-card icons
  (maskable-safe)
- `src/hooks/useInstallPrompt.ts` — captures `beforeinstallprompt` and drives
  the banner / Settings row

### Android scroll & keyboard behaviour
- The **document itself never scrolls** (`overscroll-behavior: none`, fixed
  `100dvh` frame with `100vh` fallback) — only the message list scrolls, so
  the chat header stays pinned up top and the composer stays pinned at the
  bottom while you swipe
- `interactive-widget=resizes-content` in the viewport meta makes the layout
  shrink when the on-screen keyboard opens — the type box rises above the
  keyboard instead of the page panning the header off-screen
- The message list uses `overscroll-y-contain`, so swipes never chain into
  pull-to-refresh or rubber-banding

---

## 🗄 Database schema (Supabase)

| Table | Purpose |
| --- | --- |
| `profiles` | Public profiles — **no emails**, username-unique |
| `chats` | `direct` / `group` chat rows, `last_message_at` |
| `chat_members` | Membership + per-user **mute / pin / archived** flags, roles |
| `messages` | Text & media messages, reply/forward/star, edit & delete-for-everyone |
| `message_receipts` | Per-user `delivered` / `read` receipts (the ticks) |
| `call_logs` | Every call: direction, type, status, duration |
| `statuses` + `status_views` | 24 h Status/Updates stories |

**RLS highlights**

- `profiles`: everyone signed-in can read (no email column exists); only the owner writes.
- `chats` / `chat_members` / `messages`: readable **only by chat members**
  (`is_chat_member()` security-definer helper).
- `messages` updates guarded by a trigger — only the **sender** can edit /
  delete-for-everyone; other members may only toggle their own star flag.
- `message_receipts`: only rows for your own messages in your own chats; you can only
  write receipts **as yourself**.
- `call_logs`: only caller/callee can read or write.
- `storage.objects` (`chat-media` bucket, **private**): signed-in read, signed-in
  write, owner-only delete.

---

## 📁 Project layout

```
supabase/schema.sql        ← complete SQL schema (run once in Supabase)
src/
├── App.tsx                ← disguise ↔ secret switch + auto-lock wiring
├── hooks/useAutoLock.ts   ← visibility/pagehide lock + back-button trap → main home
├── lib/
│   ├── supabase.ts        ← client with persistSession: true
│   ├── webrtc.ts          ← STUN/TURN config + signaling events + ringtone
│   └── storage.ts         ← chat-media uploads + signed URLs
├── store/
│   ├── useAppStore.ts     ← locked/unlocked stealth state
│   ├── useAuthStore.ts    ← Supabase Auth + own profile
│   ├── useChatStore.ts    ← chats, messages, receipts, typing, presence, realtime
│   └── useCallStore.ts    ← WebRTC peer connection + call signaling state machine
└── components/
    ├── simtoolkit/        ← the fake SIM Toolkit screens (disguise)
    ├── auth/              ← one-time login/signup
    ├── chat/              ← home tabs, chat window, composer, status, calls, settings
    └── call/              ← incoming overlay + active audio/video call screens
```

---

## ⚙️ Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | ✅ | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | ✅ | Anon / publishable key |
| `VITE_TURN_URL` | optional | TURN URL for strict NAT traversal |
| `VITE_TURN_USERNAME` | optional | TURN username |
| `VITE_TURN_CREDENTIAL` | optional | TURN credential |

---

## 🧪 Testing tips

- **Two accounts, two windows**: unlock in both, open each other's chat, send messages —
  ticks progress grey → grey → blue as the other window receives/reads.
- **Calls**: camera/mic permission prompts appear once per origin; both sides must be
  unlocked (the signaling channel only runs while unlocked).
- **Panic test**: switch tabs mid-chat → everything disappears back to SIM Toolkit;
  unlock again with 5 taps — no re-login (session persists).
- People search: `F` → all female accounts, `M` → all male accounts; names need
  ≥ 3 characters (case-insensitive contains).

## 🛡 Notes

- "Delete for me" and "clear chat (others' messages)" are stored locally per device
  (ids only) — exactly like the real thing: it never touches other people's copies.
- The app title, tab title and favicon intentionally stay **"SIM Toolkit"**.
