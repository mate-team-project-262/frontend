/**
 * The lobby's server-sent events: GET /rooms/{code}/events with X-Participant-Token.
 *
 * The events carry no data: `ready` (connected) and `room.changed` only say "read the room
 * again" (GET /rooms/{code} stays the source of truth); `:heartbeat` comments come about every
 * 15 seconds. EventSource cannot send the token header, so the stream is read with fetch.
 */
import { BASE_URL } from '../../../api/http.ts';
import { encode } from '../../../api/client.ts';
import { getRoomSession } from '../../../api/roomSession.ts';

export type RoomEvent = 'ready' | 'room.changed';

/** How a stream ended (it never ends "fine": the room page closes it when it is not needed). */
export type StreamEnd =
  /** the pass or the room is no longer valid (401 / 403 / 404): do not try again */
  | 'denied'
  /** network error, closed by the server, no heartbeat: worth trying again */
  | 'lost';

/** No heartbeat for this long: the connection is dead even if nobody closed it. */
export const SILENCE_LIMIT_MS = 45_000;

/**
 * Splits the text that arrived so far into complete SSE frames ("…\n\n"); the rest waits for more.
 * Returns the event names (comments such as the heartbeat count as activity, but no event).
 */
export function parseFrames(buffer: string): { events: string[]; rest: string } {
  const frames = buffer.replace(/\r\n?/g, '\n').split('\n\n');
  const rest = frames.pop() ?? '';
  const events: string[] = [];
  for (const frame of frames) {
    let name = '';
    let hasData = false;
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) hasData = true;
    }
    // per the SSE rules a frame with data but no name is a "message"
    if (name || hasData) events.push(name || 'message');
  }
  return { events, rest };
}

/**
 * Reads the room's event stream until it ends or `signal` aborts it (then it resolves 'lost'
 * too, nobody waits for it). Calls `onEvent` for `ready` and `room.changed`.
 */
export async function readRoomEvents(
  code: string,
  onEvent: (event: RoomEvent) => void,
  signal: AbortSignal,
): Promise<StreamEnd> {
  const session = getRoomSession(code);
  if (!session) return 'denied';

  // the request itself has no timeout (it lives as long as the room is open); silence ends it
  const silence = new AbortController();
  const both = AbortSignal.any ? AbortSignal.any([signal, silence.signal]) : signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stillAlive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => silence.abort(), SILENCE_LIMIT_MS);
  };

  try {
    stillAlive();
    const response = await fetch(`${BASE_URL}/rooms/${encode(code)}/events`, {
      headers: { 'X-Participant-Token': session.token, Accept: 'text/event-stream' },
      signal: both,
    });
    if ([401, 403, 404].includes(response.status)) return 'denied';
    if (!response.ok || !response.body) return 'lost';

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return 'lost';
      stillAlive();
      const { events, rest } = parseFrames(buffer + decoder.decode(value, { stream: true }));
      buffer = rest;
      for (const event of events) {
        if (event === 'ready' || event === 'room.changed') onEvent(event);
      }
    }
  } catch {
    return 'lost';
  } finally {
    clearTimeout(timer);
  }
}
