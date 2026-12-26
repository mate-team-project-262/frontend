# AGENTS.md — W2W (What to Watch) frontend

Guide for AI coding agents and new teammates. Read it before changing code.

## Commands

Node.js 20.19+ is required (20 is what CI and the Dockerfile use). Before upgrading Vitest, jsdom,
lint-staged or jest-dom to a new major version, check its `engines.node`: the newest majors need Node 22.

| Command             | What it does                                                            |
| ------------------- | ----------------------------------------------------------------------- |
| `npm install`       | install dependencies                                                    |
| `npm run dev`       | dev server on http://localhost:5173, `/api/*` is proxied to the backend |
| `npm run lint`      | ESLint (React hooks, accessibility, TypeScript rules)                   |
| `npm run format`    | Prettier over the whole project (`format:check` only checks)            |
| `npm run typecheck` | TypeScript (strict) for the whole `src/`                                |
| `npm test`          | Vitest + React Testing Library (`npm run test:watch` while coding)      |
| `npm run build`     | production bundle in `dist/`                                            |
| `npm run check`     | format:check + lint + typecheck + test + build — run it before every PR |

A pre-commit hook (Husky + lint-staged) formats and lints the staged files; it is installed by
`npm install`.

## Folder map

```
src/
  features/     one folder per feature: its pages, components, hooks and API together
    room/         create / join a room, lobby, swipe, results
      api/          rooms.ts (create, join, read, leave, start), game.ts (deck, votes, progress,
                    results), roomEvents.ts (the lobby's server-sent events)
      components/   RoomLive (RoomLiveProvider + useRoomLive: the room's live data, the one place
                    that knows how it is kept up to date), MovieCard, WinnerCard, VotingDone ...
      hooks/        useDeck, useRoundResults, useRoulette, useSwipeDrag, useRoomAvatar ...
      pages/        RoomPage picks Lobby / Waiting / Swipe / Results by room status; CreateRoom,
                    JoinRoom, Invite
    account/      sign in / up, password reset, My account, the signed-in person
      api/          auth.ts: accounts, avatar, password reset (cookie session + CSRF, accountPost)
      components/   AuthLayout + LightField + SocialButtons (cream account cards), UserMenu,
                    RequireAccount, FormModal, LogoutModal
      hooks/        useAccount, useFinishSignIn, useLinkRoomToAccount
    history/      the signed-in pages under /home: dashboard, sessions, movie identity
      api/          history.ts: session history, session details, movie identity (GET /me/...)
      components/   AccountLayout (greeting + tabs + cream panel), GenreDonut, AccountStats ...
      hooks/        useHistory (useSessionList, useSessionDetails, useMovieIdentity)
    landing/      the landing page (its big blocks are in sections/)
  api/          shared plumbing of the backend calls
    http.ts       fetch wrapper (base /api, X-Participant-Token, 10 s timeout, AbortSignal)
    client.ts     call() + requireSession(); errors.ts: AppError, backend codes -> user messages
    types.ts      Room, MovieCard, RoundResults ... and the backend JSON shapes (*Dto)
    queryClient.ts  TanStack Query settings, query keys, POLL_INTERVAL_MS (3 s)
    roomSession.ts  the participant token per room (sessionStorage)
  analytics/    Google Analytics 4 (track, only after cookie consent: consent.ts) and the
                analyst's product events to our backend (logEvent)
  components/   shared UI: Brand* = the W2W UI kit (buttons, fields, chips ...), headers,
                ConfirmModal, CookieBanner, PageLoading, PosterStack, StepsCarousel
  hooks/        shared hooks: usePageMeta, useFormFields, useMediaQuery, useAnalyticsConsent ...
  sections/     big landing blocks, also reused on the results page
  utils/        pure functions (formatting, validation, links) — easy to unit-test
  config/       feature flags (FEATURES)
  data/         static content (genres with backend ids, texts); seo.ts = titles, descriptions
                and share images of the public pages
  styles/       base.css, landing.css (theme tokens --l-*), cinema.css (photo backgrounds)
  test/         Vitest setup, fixtures (mockBackend, backendCard, signIn), renderWithQuery
design/         Figma exports — the source of truth for sizes and colours
docs/           architecture, Docker and deployment notes, screenshots
```

## Conventions

- One component per folder: `Name/Name.tsx` + `Name/Name.css`, BEM class names (`block__element--modifier`).
- New screens use the `Brand*` components and the tokens from `styles/landing.css`; match the
  1440px Figma frame in `design/` to the pixel (measure, don't guess).
- Typography: Geologica (headings, buttons) and Inter (text), see `design/README.md`.
- Everything is TypeScript in strict mode: logic in `.ts`, components and pages in `.tsx`. No `any`;
  every component types its props (an `interface Props` or an inline type). Imports carry the real
  extension (`'./rooms.ts'`, `'./Name.tsx'`).
- New code goes into its feature (`features/room|account|history`); only what two features share
  lives in `components/`, `hooks/`, `api/`, `utils/`.
- Never call `fetch` from components: add a function to the feature's `api/` (e.g.
  `features/room/api/rooms.ts`) that maps the backend fields (`*Dto` in `api/types.ts`) to the
  frontend shape (e.g. `displayName` -> `name`). Pass TanStack Query's `signal` to it.
- Server data is read through TanStack Query in a hook (`useQuery` with a key from `queryKeys`);
  no `useEffect` + `fetch` + `useState` for loading data.
- Show users `AppError.message` (already user-safe); decide by `error.code`, never by text.
- Do not retry POST requests automatically (no idempotency keys on the backend).
- Accounts: the session is an HttpOnly cookie, nothing is stored in the browser. Read the user with
  `useAccount()`; every change under `/auth` and `/me` goes through `accountPost()` (it adds the
  CSRF token, kept until the session changes and renewed after a 403). Room pages still use the participant token; `useLinkRoomToAccount` in `RoomPage` ties it
  to the account so the session is saved to the history.
- Room screens read the room only with `useRoomLive()` (inside `RoomLiveProvider`, mounted by
  `RoomPage`). How the room stays up to date (lobby events, polling every 3 s as the fallback) is
  decided only in `RoomLiveProvider`.
- Pages behind an account are loaded on demand (`lazy()` in `App.tsx`); keep the guest's way
  (landing, rooms) in the main bundle.
- Respect `prefers-reduced-motion` in animations.
- Analytics: Google Analytics events only through `track()` from `analytics/analytics.ts` (it
  runs only after the cookie banner's "Allow"); the
  analyst's product events (POST /event) only through `logEvent()` from `analytics/productEvents.ts`
  (typed list, pass `{ roomCode }` on room screens). Never send names or room codes; both run only
  on the real site, not on localhost.
- A new public page needs an entry in `data/seo.ts` (+ `usePageMeta(SEO.x)` in the page, a line in
  `public/sitemap.xml`, a picture in `public/og/`); private pages call `usePageMeta()`.
- UI text is English. Comments explain _why_.
- Tests sit next to the code (`*.test.ts` / `*.test.tsx`); mock the backend with `mockBackend()`
  from `src/test/fixtures.ts` (`testRoom()`, `backendCard()`), not by mocking React components. Render anything that loads data
  with `renderWithQuery()` / `renderHookWithQuery()` from `src/test/render.tsx`.

## Backend and environments

- API contract: backend repo `docs/frontend-api.md` and Swagger (`/swagger-ui/index.html`).
- Room flow: `LOBBY` -> `POST /start` -> `VOTING` -> last vote -> `FINISHED` -> `GET /results`.
- Local: `npm run dev` proxies `/api` to `BACKEND_URL` (see `.env.example`).
- Production: the Nginx gateway in the **infra** repo routes `/api/*` to the backend and `/` to this
  container; the compose file and server `.env` live there, not here.

## Don't touch without asking

- `.github/workflows/*`, `Dockerfile`, `nginx.conf` (owned by DevOps).
- `design/` (exports from the designer).
- `src/data/content.ts` genre ids (they must match the backend/TMDB ids).
- `package-lock.json` by hand — use `npm install`.
