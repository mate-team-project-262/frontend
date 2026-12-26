import type { RoomPreferences } from '../../../../api/types.ts';
import { MAX_DURATIONS_MIN } from '../../../../data/content.ts';

/**
 * What a room passes to /create-room (router state) when the host must make a new one, e.g.
 * there were not enough movies for its filters: the form opens with them, ready to widen.
 */
export interface CreateRoomPrefill {
  preferences: RoomPreferences;
  hostName?: string;
}

function isPrefill(state: unknown): state is CreateRoomPrefill {
  const preferences = (state as CreateRoomPrefill | null)?.preferences;
  return Boolean(preferences && Array.isArray(preferences.genreIds));
}

/**
 * The form fields from the router state, or null when the page was opened normally. The room
 * keeps only the longest duration, so that one chip is ticked.
 */
export function readPrefill(state: unknown) {
  if (!isPrefill(state)) return null;
  const { contentType, genreIds, maxDurationMin } = state.preferences;
  return {
    hostName: state.hostName ?? '',
    contentType,
    genreIds,
    durationsMin:
      maxDurationMin !== null && MAX_DURATIONS_MIN.includes(maxDurationMin) ? [maxDurationMin] : [],
  };
}
