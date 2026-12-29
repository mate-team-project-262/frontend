/**
 * Shapes the pages work with (camelCase, our own names) and, at the bottom, the raw JSON of the
 * backend (`*Dto`). Only api/rooms.ts and api/game.ts know the Dto types.
 */
export type ContentType = 'MOVIES' | 'TV_SERIES';
export type RoomStatus = 'LOBBY' | 'VOTING' | 'FINISHED';

export interface CreateRoomPayload {
  /** 3-20 characters */
  hostName: string;
  contentType: ContentType;
  /** Backend genre ids for the content type. Empty = any */
  genreIds: number[];
  /**
   * Durations the host ticked (90, 120, 150). Empty = no limit. What they mean:
   * getDurationRanges() in utils/duration.ts. The backend takes ONE number (`maxDurationMinutes`),
   * so the longest time is sent; the exact ranges go out too once FEATURES.durationRanges is on.
   */
  durationsMin: number[];
}

export interface Participant {
  id: number;
  name: string;
  isHost: boolean;
  /** true for the person who is looking at the page */
  isMe: boolean;
  /**
   * Their profile photo, ready for `<img src>` (a signed S3 link that works for about an hour;
   * every room answer brings a fresh one), null for guests and accounts without one.
   */
  photoUrl: string | null;
}

export interface RoomPreferences {
  contentType: ContentType;
  genreIds: number[];
  maxDurationMin: number | null;
}

/**
 * How far "Start session" got while the room is still in LOBBY: IDLE (not started), BUILDING (the
 * backend is picking the 20 movies, up to 2 minutes), FAILED (it did not work, the host may press
 * Start again), READY (the deck exists: VOTING / FINISHED).
 */
export type DeckBuildStatus = 'IDLE' | 'BUILDING' | 'FAILED' | 'READY';

/**
 * Why the last start attempt FAILED (null otherwise): not enough movies for the room's filters,
 * the 2 minutes ran out, or something else went wrong. Cleared when the host starts again.
 */
export type DeckBuildError = 'NOT_ENOUGH_TITLES' | 'TIMEOUT' | 'START_FAILED';

export interface Room {
  code: string;
  status: RoomStatus;
  deckBuildStatus: DeckBuildStatus;
  deckBuildError: DeckBuildError | null;
  /** Everyone in the room, host included, ordered by id */
  participants: Participant[];
  preferences: RoomPreferences;
  maxParticipants: number;
}

/** One movie of the room's 20-card deck */
export interface MovieCard {
  /** roomTitleId - what a vote is sent for */
  id: number;
  /** 0-19, the same order for everyone */
  position: number;
  title: string;
  year: number | null;
  overview: string | null;
  posterUrl: string | null;
  /** for TV shows: the length of an episode */
  runtimeMin: number | null;
  /** names, e.g. ['Action', 'Comedy'] */
  genres: string[];
  /** TMDB vote average, 0-10 */
  rating: number | null;
  director: string | null;
  /** TV shows: "Created by" */
  creators: string[];
  /** in billing order */
  cast: string[];
  /** e.g. 'PG-13' (US) */
  ageRating: string | null;
  /** USD */
  budget: number | null;
  /** USD */
  revenue: number | null;
  /** ISO 639-1 code, e.g. 'en' */
  language: string | null;
  /** true = liked, false = skipped, null = not voted yet */
  myVote: boolean | null;
}

export interface Deck {
  contentType: ContentType;
  /** in position order */
  cards: MovieCard[];
  /** how many of them this person has voted for */
  votedCount: number;
}

export interface ProgressParticipant extends Participant {
  finished: boolean;
}

export interface GameProgress {
  /** people who voted for every movie */
  finished: number;
  /** people in the room */
  total: number;
  allFinished: boolean;
  participants: ProgressParticipant[];
}

export interface ResultCard extends MovieCard {
  likes: number;
  isWinner: boolean;
}

export interface RoundResults {
  /** people in the room at the end of the round */
  total: number;
  /** all 20, most liked first */
  cards: ResultCard[];
  /** the cards tied for the most likes (empty = no match) */
  winners: ResultCard[];
}

export interface VoteResult {
  votedCount: number;
  total: number;
  finished: boolean;
}

/** A registered account. */
export interface User {
  id: number;
  email: string;
  /** unique name, 3-20 characters; the person signs in with it */
  name: string;
  /** the profile photo, ready for <img src>; null = none (the initial is shown) */
  avatarUrl: string | null;
}

/** A movie as the history keeps it (fewer fields than a deck card). */
export interface HistoryTitle {
  id: number;
  title: string;
  year: number | null;
  posterUrl: string | null;
  runtimeMin: number | null;
  /** TMDB vote average, 0-10 */
  rating: number | null;
  /** genre names, e.g. ['Science Fiction', 'Adventure'] */
  genres: string[];
  /** how many participants liked it (sent for the winners of the history list), else null */
  likes: number | null;
}

/** One finished session of the account. */
export interface SessionSummary {
  id: number;
  /** ISO date-time */
  finishedAt: string;
  contentType: ContentType;
  /** everyone who played, the account's owner included */
  participantCount: number;
  /** the movies tied for the most likes (empty = no match) */
  winners: HistoryTitle[];
  /** a few movies of the session for the small posters of the list (up to 3) */
  previews: HistoryTitle[];
  /** how many movies the session had, null when the backend did not say */
  totalCards: number | null;
  /** how many movies this person voted for / liked in the session */
  ratedCount: number;
  likedCount: number;
}

/** Someone who played in a finished session. */
export interface SessionParticipant {
  name: string;
  isHost: boolean;
  /** the account's owner */
  isMe: boolean;
  /** their profile photo, null for guests and accounts without one */
  avatarUrl: string | null;
}

/** One movie of a finished session with the group's reaction. */
export interface SessionCard {
  title: HistoryTitle;
  /** how many participants liked it */
  likes: number;
  isWinner: boolean;
  /** this person's vote: true = liked, false = skipped, null = did not vote */
  myVote: boolean | null;
}

/** Everything the history keeps about one session. */
export interface SessionDetails {
  session: SessionSummary;
  participants: SessionParticipant[];
  /** in the order the deck showed them */
  cards: SessionCard[];
}

export interface SessionHistoryPage {
  items: SessionSummary[];
  page: number;
  size: number;
  /** all sessions of the account, not only this page */
  total: number;
  totalPages: number;
}

export interface GenreShare {
  id: number;
  name: string;
  likes: number;
  /** share of all genre-likes, the list sums to 100 */
  percent: number;
}

/** Taste statistics of the account ("Movie identity"). */
export interface MovieIdentity {
  sessionsCount: number;
  ratedCount: number;
  likedCount: number;
  /** liked genres, most liked first */
  genreMix: GenreShare[];
  favoriteGenre: GenreShare | null;
  leastLikedGenre: { id: number; name: string; dislikePercent: number } | null;
  /** liked movies per decade, oldest first */
  decadeMix: { decade: number; label: string; likes: number; percent: number }[];
  favoriteDecade: { decade: number; label: string } | null;
  /** `photoUrl`: the actor's TMDB photo, null when there is none (then the initials are shown) */
  favoriteActors: { name: string; likedTitles: number; photoUrl: string | null }[];
}

/* ---- Backend JSON (docs/frontend-api.md of the backend repository) ---- */

export interface ParticipantDto {
  id: number;
  displayName: string;
  host: boolean;
  token?: string;
  finished?: boolean;
  /** relative to the API; null for guests and accounts without a photo */
  avatarUrl?: string | null;
}

export interface UserDto {
  id: number;
  email: string;
  displayName: string;
  /** relative to the API base, e.g. "/me/avatar/image?v=3"; the version changes on every upload */
  avatarUrl?: string | null;
}

export interface RoomDto {
  code: string;
  status: RoomStatus;
  deckBuildStatus?: DeckBuildStatus;
  deckBuildError?: DeckBuildError | null;
  maxParticipants: number;
  preferences?: {
    contentType: ContentType;
    genreIds?: number[];
    maxDurationMinutes?: number | null;
  };
  participants: ParticipantDto[];
}

export interface CreateRoomDto {
  code: string;
  participant: ParticipantDto & { token: string };
}

export interface JoinRoomDto {
  code: string;
  currentParticipant: ParticipantDto & { token: string };
}

export interface CardDto {
  roomTitleId: number;
  position: number;
  title: string;
  year?: number | null;
  overview?: string | null;
  posterUrl?: string | null;
  runtimeMinutes?: number | null;
  genres?: { id: number; name: string }[];
  voteAverage?: number | null;
  director?: string | null;
  creators?: string[];
  cast?: string[];
  ageRating?: string | null;
  budget?: number | null;
  revenue?: number | null;
  originalLanguage?: string | null;
  myVote?: boolean | null;
  likesCount?: number;
  winner?: boolean;
}

export interface DeckDto {
  contentType: ContentType;
  cards: CardDto[];
  votedCount: number;
}

export interface ProgressDto {
  finishedParticipants: number;
  totalParticipants: number;
  allFinished: boolean;
  participants: (ParticipantDto & { finished: boolean })[];
}

export interface ResultsDto {
  totalParticipants: number;
  cards: CardDto[];
}

export interface VoteDto {
  votedCount: number;
  totalCards: number;
  participantFinished: boolean;
}

export interface HistoryTitleDto {
  id: number;
  title: string;
  year?: number | null;
  posterUrl?: string | null;
  runtimeMinutes?: number | null;
  voteAverage?: number | null;
  genres?: { id: number; name: string }[];
  likesCount?: number | null;
}

export interface SessionSummaryDto {
  sessionId: number;
  finishedAt: string;
  contentType: ContentType;
  participantCount: number;
  winnerTitles?: HistoryTitleDto[];
  previewTitles?: HistoryTitleDto[];
  totalCards?: number | null;
  ratedCount: number;
  likedCount: number;
}

export interface HistoryPageDto {
  items: SessionSummaryDto[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface SessionDetailsDto {
  session: SessionSummaryDto;
  participants?: { displayName: string; host: boolean; me: boolean; avatarUrl?: string | null }[];
  cards?: {
    position: number;
    title: HistoryTitleDto;
    likesCount: number;
    winner: boolean;
    myVote?: boolean | null;
  }[];
}

export interface MovieIdentityDto {
  sessionsCount: number;
  ratedCount: number;
  likedCount: number;
  genreMix?: { id: number; name: string; likesCount: number; percentage: number }[];
  favoriteGenre?: { id: number; name: string; likesCount: number; percentage: number } | null;
  leastLikedGenre?: { id: number; name: string; dislikePercentage: number } | null;
  decadeMix?: { decade: number; label: string; likedCount: number; percentage: number }[];
  favoriteDecade?: { decade: number; label: string } | null;
  favoriteActors?: { name: string; likedTitlesCount: number; profileUrl?: string | null }[];
}
