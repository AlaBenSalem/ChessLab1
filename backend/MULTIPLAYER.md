# ChessLab Multiplayer: Phase 1

Room creation, invitation joins, game state, connections and results are stored in `multiplayerRooms`. The existing Firestore rules deny direct browser reads and writes; all room operations go through the authenticated Express API or authenticated Socket.IO connection.

## Local setup

1. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`. Set the frontend web API key and app ID from the `cheab-3a39e` Firebase project, and place its Admin service account JSON at the ignored `backend/secrets/firebase-service-account.json` path.
2. Install dependencies in both `backend` and `frontend` with `npm install`.
3. Start the backend with `npm run dev` from `backend`, and Vite with `npm run dev` from `frontend`.
4. Sign in with an existing Firebase account. Local multiplayer recovery is disabled by default to keep server startup from processing stored room deadlines; set `MULTIPLAYER_RECOVERY_ENABLED=true` only when you intend to run that processing.

`MULTIPLAYER_ROOM_TTL_MINUTES` controls waiting-room expiry. Values are clamped to 5 minutes through 24 hours; the default is 30 minutes. Waiting rooms are marked `expired` by the backend sweep. No Firestore TTL deletion is configured because expiry changes a room's lifecycle state instead of deleting its record.

## API

All endpoints require `Authorization: Bearer <Firebase ID token>`:

- `POST /api/multiplayer/rooms` creates a private room. The body accepts `matchType`, `initialTime`, `increment` and `hostColor`.
- `GET /api/multiplayer/rooms/:roomId` returns a room only to its assigned players.
- `POST /api/multiplayer/rooms/:roomId/join` atomically assigns the second seat and opposite color.
- `POST /api/multiplayer/rooms/:roomId/cancel` lets the host cancel a waiting room.

Socket.IO authenticates the Firebase token in the handshake and revalidates room membership on `room:join`, `player:heartbeat`, `game:move`, `game:resign`, `game:draw-offer` and `room:leave`.

Server events include `room:state`, `room:player-joined`, `player:disconnected`, `player:reconnected`, `player:reconnect-countdown`, `game:finished` and `room:error`.

## Firestore and results

`multiplayerRooms/{roomId}` stores participant UIDs and display names, status, settings, server-validated FEN/PGN, clock state, socket IDs, disconnection timestamps/deadlines and the terminal result. The room ID is generated from cryptographically secure random bytes. Only the backend writes the collection. The added composite index supports waiting-room expiration sweeps.

At finish, a Firestore transaction changes the room to `finished`, creates one per-player record in the existing `games` collection, updates account counters, and (for rated matches) updates a separate `users/{uid}.ratings.multiplayer.{bullet|blitz|rapid}` bucket and rating history. A deterministic game document ID and the room's terminal state make repeated finish processing idempotent. Computer ELO is not read or changed.

## Reconnection deadline

On the last socket disconnect, the backend transaction persists `disconnectedAt` and the room's reconnect policy. Other clients receive the absolute deadline when applicable; countdown events are emitted by the backend. Browser countdowns are display-only. Reconnect requires a valid Firebase token and the original UID for that seat; the transaction clears the deadline only if it has not passed. The backend refuses late reconnects.

Rooms default to `legacy-pause`, preserving the previous fixed 30-second deadline and active-turn clock pause. New rooms use `turn-aware-grace` only when `MULTIPLAYER_DISCONNECT_POLICY=turn-aware-grace` is set at creation. Under that policy clocks continue running and the time-control-based grace begins when the disconnected player's turn starts. The grace is `min(180, max(30, 0.1 × (base seconds + 40 × increment seconds)))` seconds. When both seats are offline, both receive a persisted 15-second mutual-disconnect deadline that resolves to a draw unless the active clock expires first. Existing rooms retain the policy stored on the room; rooms created before this setting existed continue legacy behavior.

Persisted deadlines are reloaded at startup and swept while the process runs. Firestore transactions gate finalization so duplicate timers cannot write duplicate games or ratings. The server validates all chess moves, increments and clock expirations. A move accepted at or after the server timeout boundary loses on time.

## Deployment notes and current limits

- Deploy the updated Firestore index configuration, then deploy the backend and frontend. Set `FRONTEND_ORIGIN`, `MULTIPLAYER_ROOM_TTL_MINUTES`, Firebase Admin credentials and the frontend's `VITE_API_BASE_URL` for the deployed domains.
- Configure the frontend host to rewrite `/play/friend` and `/room/*` to the SPA entry (`index.html`) so direct invitation links reach the React route.
- Allow HTTP long polling and WebSocket upgrades through the backend proxy. Configure Socket.IO CORS for the frontend origin.
- Run one backend instance for Phase 1. Firestore holds durable room and deadline state, but Socket.IO event fan-out between multiple backend instances needs a shared adapter; Redis is intentionally not added here.
- Disconnect is detected when Socket.IO reports the connection closed. A network failure that is not yet detected by TCP/Socket.IO cannot start the persisted deadline until the transport reports it.
- `legacy-pause` rooms pause a disconnected active player's clock and resume it on reconnect. `turn-aware-grace` rooms keep the active clock running. Both policies remain available for migration safety.
- Clock snapshots are calculated on the backend and are persisted only on meaningful transitions; display ticks are local. Move retries use per-room request records for idempotency. Those request records currently have no scheduled cleanup.
