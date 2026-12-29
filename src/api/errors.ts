import { ApiError } from './http.ts';

/** Where to show the message: the name field, the room link/code, or nowhere special. */
export type ErrorField = 'name' | 'room' | 'email' | 'password' | 'file' | null;

/**
 * An error of any backend call (rooms, game, account, history) whose message is safe to show to
 * the user. `field` says where to show it: a form field, the room link/code, or null.
 * (Was RoomApiError: the name came from the time there were only rooms.)
 */
export class AppError extends Error {
  /** backend error code (NAME_TAKEN ...) or one of ours: NO_SESSION, NETWORK_ERROR, TIMEOUT, UNAVAILABLE, UNKNOWN */
  code: string | null;
  field: ErrorField;
  /** TOO_MANY_REQUESTS: how many seconds to wait (the Retry-After header), else null */
  retryAfter: number | null;

  constructor(
    message: string,
    {
      code = null,
      field = null,
      retryAfter = null,
    }: { code?: string | null; field?: ErrorField; retryAfter?: number | null } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.field = field;
    this.retryAfter = retryAfter;
  }
}

const SESSION_EXPIRED = 'Your session has expired. Please join the room again.';
/** what a profile photo must be (backend: JPG, PNG or WebP, at most 2 MB) */
/** also shown by the lobby when the room itself says why the start failed */
export const NOT_ENOUGH_TITLES_MESSAGE =
  'There aren’t enough movies for these filters. Create a new room with broader filters.';
export const START_TOO_LONG_MESSAGE = 'Picking the movies took too long. Please try again.';

export const AVATAR_FILE_RULES = 'Choose a JPG, PNG or WebP image up to 2 MB.';

// Backend error code -> [field, message for the user]
const KNOWN_ERRORS: Record<string, [ErrorField, string]> = {
  NAME_TAKEN: ['name', 'This name is already taken in this room. Please choose another one.'],
  ROOM_FULL: ['room', 'This room is full (up to 5 people).'],
  ROOM_NOT_JOINABLE: ['room', 'This session has already started, so joining is closed.'],
  ROOM_NOT_FOUND: ['room', 'We could not find this room. Check the link and try again.'],
  NOT_ENOUGH_PARTICIPANTS: [null, 'Invite at least one friend to start the session.'],
  NOT_ENOUGH_TITLES: [null, NOT_ENOUGH_TITLES_MESSAGE],
  START_FAILED: [null, START_TOO_LONG_MESSAGE],
  DECK_SELECTION_LIMIT: [null, 'Picking the movies took too long. Please try again.'],
  TMDB_UNAVAILABLE: [null, 'The movie catalogue is not responding right now. Please try again.'],
  ROOM_ALREADY_STARTED: [null, 'The session has already started.'],
  NOT_HOST: [null, 'Only the host can start the session.'],
  ROOM_NOT_VOTING: [null, 'Voting is not open in this room.'],
  ALREADY_VOTED: [null, 'You have already voted for this movie.'],
  RESULT_NOT_READY: [null, 'The results are not ready yet.'],
  TITLE_NOT_IN_DECK: [null, 'This movie is not part of the session.'],
  INVALID_TOKEN: [null, SESSION_EXPIRED],
  // Account API
  EMAIL_TAKEN: ['email', 'This email is already registered. Sign in instead.'],
  USERNAME_TAKEN: ['name', 'This name is already taken. Please choose another one.'],
  INVALID_CREDENTIALS: [null, 'Wrong name or password. Please try again.'],
  AUTHENTICATION_REQUIRED: [null, 'Please sign in to continue.'],
  PARTICIPANT_ALREADY_LINKED: [null, 'This room is already linked to an account.'],
  HISTORY_NOT_FOUND: [null, 'This session is not in your history.'],
  INVALID_CURRENT_PASSWORD: ['password', 'The current password is incorrect.'],
  PASSWORD_NOT_CHANGED: ['password', 'The new password must be different from the current one.'],
  RESET_TOKEN_INVALID: [null, 'This link has expired or was already used. Request a new one.'],
  TOO_MANY_REQUESTS: [null, 'Too many requests. Please wait a moment and try again.'],
  ACCESS_DENIED: [null, 'The page is out of date. Reload it and try again.'],
  WRONG_ROOM: [null, SESSION_EXPIRED],
};

/** Turns a backend error into an AppError (handled by status and `code`, never by message). */
export function toAppError(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;

  const known = error.code ? KNOWN_ERRORS[error.code] : undefined;
  if (known) {
    return new AppError(known[1], {
      code: error.code,
      field: known[0],
      retryAfter: error.retryAfter,
    });
  }

  // a file over the gateway's limit is stopped by nginx with its own 413 page
  if (error.status === 413) {
    return new AppError(AVATAR_FILE_RULES, { code: 'FILE_TOO_LARGE', field: 'file' });
  }
  if (error.code === 'VALIDATION_ERROR') {
    const has = (name: string) => error.fieldErrors.some(({ field }) => field.endsWith(name));
    if (has('file')) {
      return new AppError(AVATAR_FILE_RULES, { code: error.code, field: 'file' });
    }
    if (has('email')) {
      return new AppError('Enter a valid email address', { code: error.code, field: 'email' });
    }
    if (has('password')) {
      return new AppError('Use 8+ characters, including a letter and a number', {
        code: error.code,
        field: 'password',
      });
    }
    const isNameError = has('displayName');
    return new AppError(
      isNameError
        ? 'Please enter a name of 3-20 characters.'
        : 'Please check the form and try again.',
      { code: error.code, field: isNameError ? 'name' : null },
    );
  }
  if (error.code === 'TIMEOUT') {
    return new AppError('The server is taking too long to answer. Please try again.', {
      code: 'TIMEOUT',
    });
  }
  if (error.status === 0) {
    return new AppError('Could not reach the server. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }
  if ([502, 503, 504].includes(error.status)) {
    return new AppError('The server is busy right now. Please try again in a moment.', {
      code: 'UNAVAILABLE',
    });
  }
  return new AppError('Something went wrong. Please try again.', { code: 'UNKNOWN' });
}

/** The backend / our own error code of any thrown value (null when it is not an AppError). */
export const errorCode = (error: unknown): string | null =>
  error instanceof AppError ? error.code : null;

/** A text that is safe to show: the AppError message, otherwise `fallback`. */
export const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof AppError ? error.message : fallback;
