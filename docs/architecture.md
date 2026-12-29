# Architecture

## Runtime

```mermaid
flowchart LR
  B([Browser]) -->|HTTPS| G[Nginx gateway<br/>infra repo]
  G -->|/| F[frontend container<br/>Nginx + static React app]
  G -->|/api/*  prefix removed| BE[Spring Boot backend]
  BE --> DB[(MySQL / AWS RDS)]
  BE -->|movie data| T[(TMDB API)]
```

The React app is a static SPA. All API calls go to `/api/...` on the same origin; the gateway forwards
them to the backend. In development Vite's proxy does the same (`vite.config.js`, `BACKEND_URL`).

## Room flow

```mermaid
stateDiagram-v2
  [*] --> LOBBY: POST /rooms (host)
  LOBBY --> LOBBY: POST /rooms/{code}/join (guests, max 5)
  LOBBY --> VOTING: POST /rooms/{code}/start (host, 2+ people, 20 movies picked)
  VOTING --> VOTING: POST /rooms/{code}/votes (like / skip)
  VOTING --> FINISHED: last vote of the last person
  FINISHED --> [*]: GET /rooms/{code}/results
```

`/room/:code` is one route: `RoomPage` reads the room and shows

| Status     | Host                                                | Guest        |
| ---------- | --------------------------------------------------- | ------------ |
| `LOBBY`    | Lobby (invite link, QR, Start session)              | Waiting room |
| `VOTING`   | Swipe page, then "You're done!" with group progress | same         |
| `FINISHED` | Results with the roulette when there is a tie       | Results      |

Leaving (`POST /rooms/{code}/leave`) passes the host role to the next person; a host who is alone
deletes the room. Everybody else notices it with the next room update and sees a toast.

Start session: the backend picks 20 movies from its own catalogue (up to 2 minutes per attempt).
Meanwhile the room stays `LOBBY` with `deckBuildStatus: BUILDING`, so the host (even after a
reload) and the guests see "Picking 20 movies…". `FAILED` (or `START_FAILED` from the request)
lets the host press Start again; the room keeps the reason (`deckBuildError`: `NOT_ENOUGH_TITLES`,
`TIMEOUT`, `START_FAILED`), so the host sees the right message also after a reload. Guests never
see it. `NOT_ENOUGH_TITLES`: a room's filters cannot be changed, so the
host gets "Create new room", which opens the form with the same filters
(`CreateRoomPage/prefill.ts`); the guests get the new link from the host.

Profile photos (`avatarUrl` in the room, the history and `/me`) are signed S3 links for a plain
`<img src>`, valid for about an hour. The backend signs them again in every answer, so
`useSignedImageUrl` keeps the link it shows while the file is the same (no download on every room
update) and, when a photo does not load, reads the data again once for a fresh link.

## Identity

There are no accounts. Creating or joining a room returns a participant token, kept per tab in
`sessionStorage` (`api/roomSession.ts`) and sent as `X-Participant-Token`. The participant id tells
the app which person in the list is "me".

## Accounts

Signing up is optional. An account is a session cookie set by the backend (HttpOnly, 24 hours of
inactivity), so the frontend stores nothing: after a reload `useAccount()` asks `GET /me` who is
signed in (401 = guest). Every change under `/auth` and `/me` carries a CSRF token: `accountPost()`
asks for it once (`GET /auth/csrf`) and keeps it in memory until the session changes (sign in, sign
up, sign out, a new password, a deleted account). A refused token (403 `ACCESS_DENIED`) is replaced
and the request sent once more.

Sign-in is by the unique account name and password (`POST /auth/login`); registration takes name,
email and password (`POST /auth/register`). The forms use the same rules as the backend, and its
errors (`EMAIL_TAKEN`, `USERNAME_TAKEN`, `INVALID_CREDENTIALS`) are shown in the form.

Rooms still work on the participant token for everyone. For a signed-in person: "Create room" has
no name field (the account's name is used), "Join room" offers that name in the field, the room
headers show the user menu, and `RoomPage` ties the person's place in the room to the account
(`useLinkRoomToAccount` -> `POST /me/participants/link`) so the finished session gets into the
history. Linking is silent and never blocks the game.

Signed-in pages live under `/home` (dashboard, `/home/sessions`, `/home/sessions/:sessionId`, `/home/movie-identity`) inside
`AccountLayout` and are wrapped in `RequireAccount`; `/` redirects a signed-in person to `/home`.
Their data comes from `GET /me/history`, `GET /me/history/{sessionId}` and `GET /me/movie-identity`
(`features/history/api/history.ts`). The Sessions page loads ten sessions at a time (`useSessionList`, "Show more").

"My account" (`/account`, `features/account/pages/MyAccountPage`) changes the name and the email (`PATCH /me`; the
email needs the current password), the password (`PUT /me/password`) and deletes the account
(`DELETE /me`). The dialogs are `FormModal`. A password change and a deletion end the session on
the backend: after a password change Sign In opens with `state.signedOut` and forgets the user
there; after a deletion the user is forgotten at once and `RequireAccount` opens the landing page.

Password reset: "Forgot password?" on Sign In -> `/forgot-password` (`POST /auth/forgot-password`,
"Resend email" waits for the minute the backend allows, or for `Retry-After`) -> the email link
`/reset-password?token=...`. The page moves the token from the address into the history state,
checks it first (`GET /auth/reset-password/check`), then sets the password
(`POST /auth/reset-password`) and shows "Password updated" with "Sign In".

## Server data: TanStack Query, live updates by events and polling

Everything that comes from the backend is read through TanStack Query (`@tanstack/react-query`); the
hooks wrap `useQuery` / `useMutation` and the pages never deal with loading state by hand.
Settings and query keys live in `api/queryClient.ts`. Every request has a 10 s timeout
(`api/http.ts`) and gets TanStack Query's `signal`, so leaving a page cancels what it was loading.

| Hook                                  | Resource                     | How it stays fresh                                                       |
| ------------------------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `useRoomLive`                         | `GET /rooms/{code}`          | lobby events; else `refetchInterval` 3 s; stops on an expired pass       |
| `useRoomLive({ withProgress: true })` | `GET /rooms/{code}/progress` | `refetchInterval` 3 s while a screen shows it ("You're done!")           |
| `useRoundResults`                     | `GET /rooms/{code}/results`  | loaded once; `retry` every 3 s while the backend says `RESULT_NOT_READY` |
| `useDeck`                             | `GET /rooms/{code}/deck`     | loaded once; each saved vote (`useMutation`) is written into the cache   |

In the lobby the backend sends server-sent events (`GET /rooms/{code}/events`, read with `fetch`
because `EventSource` cannot send the participant token): `ready` and `room.changed` carry no data,
they only say "read the room again", so `GET /rooms/{code}` stays the source of truth. While the
stream is healthy nothing is polled. Without it (the stream dropped and reconnects with 1 s, 2 s,
4 s … 30 s pauses, a heartbeat was missed for 45 s, voting, `FEATURES.roomEvents` off) the room is
polled every 3 seconds; a failed poll keeps the last known data. A refused pass (401/403/404)
ends both. All of this lives in `RoomLiveProvider` + `useRoomStream`
(`features/room/components/RoomLive`); the screens read the room only with `useRoomLive()`.

Choices worth knowing:

- `retry: false` by default - POST requests are never repeated (no idempotency keys on the backend).
- `gcTime: 0` - room data belongs to one person's pass (token), so nothing is reused after the page
  is closed: after leaving or joining again the data always comes from the backend.

## Code layout

- `features/room`, `features/account`, `features/history` (and `features/landing`) — each holds its
  own `pages/`, `components/`, `hooks/` and `api/`, so one feature is in one place.
- The feature APIs (`features/*/api/`) are the only place that knows backend field names; they
  return frontend shapes (`Room`, `MovieCard`, `RoundResults`) and `AppError` with user-safe
  messages. `api/` holds what they share: `http.ts`, `client.ts`, `errors.ts`, `types.ts`.
- Room logic: `RoomLiveProvider` / `useRoomLive`, `useDeck` (voting), `useSwipeDrag`,
  `useRoundResults`, `useRoulette` (fair random pick among tied winners), `useHostChange`.
- `components/` — shared UI; `Brand*` components implement the UI kit.
- Pages behind an account are split into their own files (`lazy()` in `App.tsx`): a guest who came
  by an invite link does not download the history, the profile or the sign-in forms.

## TypeScript

The whole app is TypeScript in `strict` mode (`npm run typecheck`, also part of `npm run check`):
logic in `.ts` (APIs, hooks, `utils/`, `config/`, `data/`), components and pages in `.tsx`.

- `api/types.ts` holds the shapes the pages use (`Room`, `MovieCard`, `RoundResults` ...) and,
  separately, the backend JSON (`*Dto`). Only the feature APIs (`features/*/api/`) touch the Dto
  types.
- Every component declares its props; wrappers of HTML elements extend the element's own props
  (`ComponentPropsWithoutRef<'button'>`), so `disabled`, `onClick`, `aria-*` are checked too.
- No `any` in the app code (ESLint: `typescript-eslint` recommended rules).

## SEO and link previews

The app is a single `index.html`, so page metadata is handled in two places that share
`src/data/seo.ts` (texts from the marketer):

- in the browser `usePageMeta()` sets the title, description, canonical link and Open Graph tags of
  the current page; rooms and invite links get `noindex` instead;
- at build time `vite.config.js` writes `dist/create-room.html` and `dist/join.html`: copies of
  `index.html` with that page's tags, for crawlers and messengers that do not run JavaScript.
  Nginx serves them when its fallback is `try_files $uri $uri.html $uri/ /index.html;`.

`public/sitemap.xml` lists the three public pages, `public/robots.txt` closes `/room/`, `/join/CODE`
and `/api/`.

## Analytics

Google Analytics 4, loaded by `src/analytics/analytics.ts` only on the real site (not in
development, tests or on localhost; `?ga_debug=1` turns on DebugView). Pages call
`track(name, params)` with a typed list of events: `page_view`, `room_created`, `room_joined`,
`friend_invited`, `movie_swiped`, `movie_matched`, `selection_completed`.

Consent (GDPR): Google Analytics sets cookies, so it is loaded only after "Allow" in the cookie
banner (`components/CookieBanner`, answer kept in `localStorage` by `analytics/consent.ts`). It
starts with Google Consent Mode v2 (`analytics_storage` granted, every ad signal denied). The
answer can be changed on My account ("Analytics cookies"); turning it off stops the events and
removes the `_ga` cookies. The product events below set no cookies and carry no personal data, so
they do not wait for the banner.

Privacy rules built into the module: names are never sent, room codes are cut out of page
addresses (`/room/:code`), and the once-per-room events are not repeated after a reload.
The production CSP (gateway in the infra repo) must allow `googletagmanager.com` and
`google-analytics.com`.

## Product events (the analyst's specification)

Besides Google Analytics, clicks and choices from the analyst's "Event Tracking Specification" go
to our backend: `logEvent('name', params, { roomCode })` from `analytics/productEvents.ts` puts
them in a queue, which is sent to `POST /event` every 5 seconds, at 20 events, and when the page is
hidden or closed (`sendBeacon`). Each event has an `eventId` (the backend stores a retried event
once), the tab's `sessionId` (lives until the tab is closed, nothing is kept between visits), the
time and the page as a route template. Events from room screens are sent separately with the
participant token, so the backend can link them to the room. Swipe session start / end and the
winning movie are recorded by the backend itself. Like GA, this runs only on the real site.
