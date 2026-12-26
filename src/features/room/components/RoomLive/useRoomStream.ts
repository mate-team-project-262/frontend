import { useEffect, useRef, useState } from 'react';
import { FEATURES } from '../../../../config/features.ts';
import { type RoomEvent, readRoomEvents } from '../../api/roomEvents.ts';

/** Waiting before the next try grows 1 s, 2 s, 4 s … up to 30 s. */
const MAX_RETRY_DELAY_MS = 30_000;

/**
 * Keeps the room's event stream open while `enabled` (the lobby) and reconnects with growing
 * pauses when it drops. Returns true while the stream is healthy (after its `ready`): then the
 * caller can stop asking the backend every few seconds. A refused pass ends it for good.
 */
export function useRoomStream(
  code: string,
  enabled: boolean,
  onEvent: (event: RoomEvent) => void,
): boolean {
  // the connection that said `ready` and has not ended (an aborted one never counts)
  const [live, setLive] = useState<AbortController | null>(null);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    if (!enabled || !FEATURES.roomEvents || typeof ReadableStream === 'undefined') return undefined;
    const controller = new AbortController();
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const connect = async () => {
      const end = await readRoomEvents(
        code,
        (event) => {
          if (event === 'ready') {
            attempt = 0;
            setLive(controller);
          }
          onEventRef.current(event);
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setLive(null); // back to polling until the stream is up again
      if (end === 'denied') return;
      retry = setTimeout(connect, Math.min(MAX_RETRY_DELAY_MS, 1000 * 2 ** attempt++));
    };
    void connect();

    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [code, enabled]);

  return enabled && live !== null && !live.signal.aborted;
}
