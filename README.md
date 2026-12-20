# Keep the Fire Alive: Lost in Taipei 🔥❄️

A story-driven, real-time co-op Taipei mountain survival adventure built on **AWS API Gateway (WebSocket + HTTP), AWS Lambda, Amazon DynamoDB, and AWS Amplify**.

Flight TP-204 crashes into a freezing mountain forest outside Taipei. Explore the wreckage, establish shelter, gather resources, repel wolves & bears, restore radio contact, ignite an emergency red flare, defeat Bigfoot, and board the rescue helicopter — solo (with AI companions) or online with up to **4 players**.

---

## Story & Mission Progression

1. **Prologue — The Plane Crash:** Animated opening sequence of Flight TP-204 descending through severe fog & turbulence over Taipei.
2. **Day 1 — Survive the First Night:** Explore the wreckage, collect firewood, locate rations, deploy the **Survival Tent**, build/stoke the campfire, and hold out until morning (`06:00`).
3. **Day 2 — Explore the Forest:** Find the **Survival Blade**, gather spring water at the **Frozen Stream**, scout **Bear Hollow Woods**, and survive **Wolf & Bear** encounters (fight with `F`, flee, or hide inside the tent to skip `+1` simulated hour).
4. **Mission 3 — Restore Radio Contact:** Recover the **Emergency Radio Battery**, install it at camp, and complete the interactive **Mayday ↔ Rescue Control** dialogue cinematic.
5. **Mission 4 — Find the Emergency Flare:** Search for the **Emergency Flare**, reach the **North Ridge Clearing (LZ)**, and ignite the crimson beacon through dense fog.
6. **Final Mission — The Rescue:** Survive a **3-hour simulated countdown** through the final severe blizzard, wait for the helicopter arrival sequence, and board at the LZ!

---

## Controls
* **Move:** `WASD` / Arrow keys (or click anywhere)
* **Smart Interact (`E` / Enter):** Grab wood, collect items, deploy tent, rest `+1 hr` in tent, install battery, activate radio, ignite flare, revive downed teammates, or board the helicopter!
* **Defend (`F`):** Slash/shove nearby wolves & bears (stronger with Survival Blade)
* **Shield (`Space`):** Block incoming wind gusts on the glowing windward arc
* **Quick Use:** `1` Food · `2` Water · `3` Medkit · Inventory strip supports **Drop (retrievable)** and **Share** with teammates!

---

## AWS Architecture

```mermaid
flowchart LR
  P1["Browser / Mobile Survivors (1–4)"] <-->|"WSS Real-Time Sync"| WS["API Gateway WebSocket API"]
  P1 -->|"GET /leaderboard"| HTTP["API Gateway HTTP API"]
  WS --> LWS["Lambda (Game State & Locking)"]
  LWS -->|"Optimistic Lock + TTL"| DDB_R["DynamoDB: Rooms & Connections"]
  LWS -->|"Server-Validated Scores"| DDB_LB["DynamoDB: Individual & Team Leaderboards"]
  HTTP --> LLB["Lambda (Read Leaderboards)"]
  LLB --> DDB_LB
  AMP["AWS Amplify Hosting"] --> P1
```

---

## Run Locally

```bash
# 1. Run deterministic game-engine tests
npm test

# 2. Start frontend (http://localhost:5173)
npm run dev

# 3. Optional: Start local WebSocket + Leaderboard server (ws://localhost:8787)
npm run dev:server
```

---

## Deploy to AWS (SAM CLI + Amplify Hosting)

```bash
# 1. Bundle Lambda TypeScript + shared engine into backend/dist/handlers.js
npm run build:backend

# 2. Deploy DynamoDB tables, WebSocket API, HTTP API & Lambdas
cd backend
sam build
sam deploy --guided
```

Set the two `sam deploy` Outputs in **AWS Amplify Hosting** (which auto-reads `amplify.yml`) or `frontend/.env` (see `frontend/.env.example`):
```env
VITE_WS_URL=wss://YOUR-WS-ID.execute-api.REGION.amazonaws.com/prod
VITE_LEADERBOARD_URL=https://YOUR-HTTP-ID.execute-api.REGION.amazonaws.com/leaderboard
```
