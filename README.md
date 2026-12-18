# Spotify

Spotify is a responsive, community-focused music discovery app. It pairs a React + TypeScript web client with a JavaScript API, MongoDB persistence, Redis-backed session revocation, ImageKit audio/poster storage, and Socket.IO chat.

The interface takes inspiration from modern music-streaming layouts without using Spotify assets or branding. Remix Icon is used for the iconography. Responsive layouts cover desktop, tablet, and phone widths.

## What’s here

- Email or username login, account creation, artist applications, password reset by emailed, expiring token, and device-session limits.
- Search by track title or artist; follow/unfollow and block artists; artist pages; music playback, seek, skip, repeat, sleep timer, saved volume, and a floating/restore player. Keyboard shortcuts: Space toggles playback and the left/right arrows seek five seconds.
- Shareable song links with best-effort autoplay, plus optional synchronized listening parties with host-controlled playback and seek.
- Song uploads with audio, title, artist, up to 10 searchable tags, duration, and optional cover art. Artists and admins can edit release details and replace audio from the upload form; play/pause controls are available beside each release. MP3 ID3v2 title, artist, and embedded cover tags are prefilled when available; duration is read from the audio file when supported.
- Profiles, listening history, likes, saved songs, playlists, comments, artist reports and moderation, admin content review and CRUD, artist approvals, announcements, notification inbox, and direct messages.
- System/light/dark appearance, role-based community background colors, feed preferences, account/device settings, and sign out.

Artist profiles, songs, search results, admin records, notifications, and chat contacts are loaded from the API and MongoDB; there are no bundled sample artists or songs. The catalog stays empty and reports an API error until the backend is available and the database contains records. Theme and feed preferences stay in browser storage. Guest likes, follows, and playlists are local until the user signs in; signed-in account data is stored by the API.

## Project layout

```text
sportify/
├── clint/                         # React + TypeScript web client (folder name as requested)
│   └── src/
│       ├── app/                   # App composition and shared application state
│       ├── components/            # Shared navigation, cards, and player shell
│       ├── features/<feature>/    # Feature screens: auth, search, library, artist, etc.
│       ├── services/              # API and media URL helpers
│       └── styles.css
├── server/
│   └── src/
│       ├── config/                # Environment loading
│       ├── middleware/            # Authentication and role checks
│       ├── models/                # MongoDB schemas
│       ├── routes/                # REST endpoints
│       ├── scripts/               # Administrator bootstrap
│       └── services/              # Redis and email services
├── .env                           # Local configuration (ignored by Git)
├── example.env                    # Safe environment template
└── readme.md
```

## Requirements

- Node.js 20.19+ (Node 22+ recommended)
- npm 10+
- MongoDB
- Redis
- ImageKit account and `IMAGEKIT_PRIVATE_KEY` for song uploads
- Optional: SMTP credentials for password-reset email

## Run locally

1. Copy `example.env` to `.env` and set `MONGODB_URI`, `REDIS_URL`, and a long random `JWT_SECRET`.
2. Set `CLIENT_URL=http://localhost:5173`. Configure `IMAGEKIT_PRIVATE_KEY` for song audio and poster uploads, and SMTP values for password-reset email.
3. Install dependencies from the repository root:

   ```sh
   npm install
   ```

4. Start MongoDB and Redis, then run both applications:

   ```sh
   npm run dev
   ```

   The client is at `http://localhost:5173`; the API is at `http://localhost:4000`. To run one side, use `npm run dev --workspace clint` or `npm run dev --workspace server`.

5. To enable the admin dashboard, set `ADMIN_USERNAME`, `ADMIN_EMAIL`, and a unique `ADMIN_PASSWORD` (at least 12 characters) in `.env`, then run:

   ```sh
   npm run seed:admin --workspace server
   ```

   Log in with that email/username and password. Never use example credentials in a deployed environment.

The client defaults to `http://localhost:4000/api`. Override this with `VITE_API_URL` in `clint/.env` when the API is hosted elsewhere.

## Sharing songs and listening parties

- Use the Share song control in the player to share or copy a link such as `/?song=<songId>`. Opening it loads that published song and attempts to play it; browser autoplay restrictions may require pressing Play.
- Signed-in users can start a synchronized listening party from the player. The invite link adds `&jam=<roomId>`; invitees must sign in to join, and the host controls playback and seeking for everyone in the room.
- Listening rooms are temporary, held in server memory, and end when the host disconnects or changes songs. A room supports up to 20 connected participants. Regular song links do not require a sign-in.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | API port (default `4000`) |
| `CLIENT_URL` | Allowed client origin and password-reset link origin; set to the deployed client URL in production |
| `MONGODB_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string; used for revoked JWTs |
| `JWT_SECRET` | Secret used to sign access tokens; use a long random value |
| `JWT_EXPIRES_IN` | JWT lifetime (default `7d`) |
| `IMAGEKIT_PRIVATE_KEY` | Required server-side ImageKit credential for song audio and poster uploads |
| `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_URL_ENDPOINT` | Optional ImageKit client configuration values |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Nodemailer SMTP transport and sender |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | One-time admin seed input; the seed command hashes the password |
| `VITE_API_URL` | Optional Vite client API base URL; configure in `clint/.env` |

Keep `.env` private. `example.env` contains placeholders only.

## Web pages

| Path | Page |
| --- | --- |
| `/` | Home, database-backed songs and artists, and recent listening |
| `/search` | Search songs and artists; query parameters `q` and `type` are supported |
| `/library` | Liked songs and listening history |
| `/artist/:artistId` | Artist profile, releases, posts, likes, comments, sharing, and reporting |
| `/upload` | Audio and optional cover upload |
| `/artist-signup` | Create an account and submit an artist application |
| `/signup`, `/login` | Listener account creation and sign-in |
| `/reset-password?token=...` | Complete an emailed password reset |
| `/?song=<songId>` | Load and attempt to play a shared song |
| `/?song=<songId>&jam=<roomId>` | Join a synchronized listening party (sign-in required) |
| `/settings` | Theme, feed, account, devices, and sign-out controls |
| `/notifications` | Notification inbox |
| `/chat` | Direct messages |
| `/admin` | Admin overview, song CRUD, artist review and moderation, and announcements (admin role required by the API) |

## REST API

All REST endpoints use the `/api` prefix. Protected endpoints require `Authorization: Bearer <JWT>`. JSON errors use `{ "error": "..." }`. Upload `POST /api/songs` as multipart form data.

### Health and authentication

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/signup` | Public | Create listener account (`username`, `email`, `password`) |
| `POST` | `/api/auth/login` | Public | Login with `identity` (email or username), password, and device ID; returns JWT and enforces device caps |
| `POST` | `/api/auth/logout` | Signed in | Revoke current JWT in Redis and remove the current device |
| `GET` | `/api/auth/devices` | Signed in | List active devices and account limit |
| `DELETE` | `/api/auth/devices/:deviceId` | Signed in | Remove a device session |
| `POST` | `/api/auth/forgot-password` | Public | Email a one-time reset link (SMTP required) |
| `POST` | `/api/auth/reset-password` | Public | Set a new password with an unexpired email token |

Device limits are 2 for listeners, 4 for approved artists, and 2 for admins. Signing in on a new device over the cap returns HTTP `409`; sign out another device before retrying.

### Profile, artists, notifications

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/users/me` | Signed in | Read current profile |
| `PATCH` | `/api/users/me` | Signed in | Update username, artist name, bio, or profile image URL |
| `POST` | `/api/users/artist/apply` | Signed in | Apply for artist approval |
| `GET` | `/api/users/community-settings` | Public | Read listener and artist background colors |
| `GET` | `/api/users/artists?q=...` | Public | Search approved artists |
| `GET` | `/api/users/artists/:id` | Public | Artist profile and published songs |
| `POST` | `/api/users/artists/:id/reports` | Signed in | Report an artist (`category`, `details`, max 1000 characters) |
| `POST` | `/api/users/artists/:id/follow` | Signed in | Toggle follow/unfollow |
| `POST` | `/api/users/artists/:id/block` | Signed in | Toggle block/unblock and remove follow |
| `GET` | `/api/users/following` | Signed in | List followed artists |
| `GET` | `/api/users/history` | Signed in | Listening history |
| `GET` | `/api/users/notifications` | Signed in | List personal and role-wide notifications |
| `PATCH` | `/api/users/notifications/:id/read` | Signed in | Mark a notification read |

Admin artist review:

- `GET /api/users/admin/artist-applications`
- `POST /api/users/admin/artist-applications/:id/approve`
- `POST /api/users/admin/artist-applications/:id/reject`

Artist applications remain pending until an administrator approves or rejects them in `/admin`. Pending applicants cannot upload songs; approval changes the account role to `artist`.

### Songs and community actions

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/songs?q=...` | Public | Search/list published songs by title, artist, or tag |
| `GET` | `/api/songs/:id` | Public | Song, comments, tags, and artist |
| `POST` | `/api/songs/:id/play` | Signed in | Add song to listening history |
| `POST` | `/api/songs` | Approved artist or admin | Upload `audio` (up to 26 MB), `title`, `artistName`, `duration` in seconds, optional `poster` |
| `PATCH` | `/api/songs/:id` | Owner or admin | Edit track details or publication state; multipart requests may replace audio and poster |
| `DELETE` | `/api/songs/:id` | Owner or admin | Delete a track |
| `POST` | `/api/songs/:id/like` | Signed in | Toggle like |
| `POST` | `/api/songs/:id/save` | Signed in | Toggle save to library |
| `POST` | `/api/songs/:id/comments` | Signed in | Add a comment (`body`, max 1000 characters) |
| `GET` | `/api/songs/me/liked` | Signed in | List liked songs |
| `GET` | `/api/songs/me/posts` | Approved artist or admin | List own posts, or all posts for admin |

New song audio and posters are uploaded to ImageKit; only their CDN URLs are stored in MongoDB. Audio files larger than 26 MB are rejected, and the upload form displays each selected file's size. The API stages incoming files in the system temporary directory and removes them after the upload, including on failure. Song uploads are unavailable until `IMAGEKIT_PRIVATE_KEY` is configured.

### Admin

Every `/api/admin/*` route requires the admin role:

- `GET /api/admin/overview` — counts for songs, artists, listeners, and pending approvals.
- `GET /api/admin/songs` — all songs with artist details.
- `GET /api/admin/artist-reports` — recent artist reports and globally blocked artists.
- `GET /api/admin/community-settings` and `PATCH /api/admin/community-settings` — read or customize listener and artist background colors.
- `POST /api/admin/artists/:id/block` and `POST /api/admin/artists/:id/unblock` — globally hide or restore an artist and their releases.
- `PATCH /api/admin/artist-reports/:id` with `{ "status": "resolved" }` — mark a report reviewed.
- `GET /api/admin/users?role=listener|artist|admin` — user list.
- `POST /api/admin/notifications` — create an announcement. `audience` is `user`, `artist`, `all-users`, or `all-artists`; specific notifications also require `recipientId`, and all require `title` and `body`.

Admins can also upload, edit, and delete songs via the song routes and review artist applications via the artist-review routes. Global artist blocks hide artist profiles and songs from community discovery and prevent blocked artists from publishing; personal listener blocks remain separate.

### Chat

- `GET /api/chat/contacts` — signed-in user and artist contacts.
- `GET /api/chat/:userId` — signed-in conversation history.
- Socket.IO connects to the API using `io(url, { auth: { token } })`. Emit `send_message` with `{ recipientId, body }`; receive `new_message`. The event acknowledgement returns `{ message }` or `{ error }`.

### Synchronized listening (Socket.IO)

Listening-party events use the authenticated Socket.IO connection:

- `jam:create` with `{ songId, position, playing }` starts a room; acknowledgement returns `{ roomId, state }`.
- `jam:join` with `{ roomId, songId }` joins a room; acknowledgement returns `{ role, state }`.
- The host emits `jam:update` with `{ roomId, position, playing }`; guests receive the synchronized state as `jam:update`.
- `jam:members` reports the room member count. `jam:leave` leaves as a guest, while `jam:end` ends a room as its host; `jam:ended` informs connected participants.

Rooms exist only in server memory, so a server restart ends active parties. Guests can still open the song link and play it independently if they are not signed in or the room is no longer available.

## Implementation notes

- MongoDB stores accounts, songs, followers, saved/liked songs, history, comments, notifications, and messages.
- Redis stores JWT revocation entries until the token expires. MongoDB and Redis are required for API startup.
- Passwords use bcrypt hashes; password-reset tokens are random, hashed in MongoDB, expire after 30 minutes, and are emailed through SMTP.
- API authorization checks role and song ownership. Admin-only routes are server-enforced; hiding a page in the browser is not a security boundary.
- Authenticated account creation/sign-in, artist applications, password recovery, uploads, song/artist search, artist relationships, profile/device management, playlists, notifications, admin actions, and chat are connected to the API. Artist and song content is database-backed with no bundled demo records. Theme/feed preferences and guest library preferences remain browser-local.

## Build and checks

```sh
npm run build
npm audit
```

The client build includes TypeScript type-checking. Start the server with MongoDB and Redis configured to exercise the API.
