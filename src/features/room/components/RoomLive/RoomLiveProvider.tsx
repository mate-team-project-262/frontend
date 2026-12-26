import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { POLL_INTERVAL_MS, queryKeys } from '../../../../api/queryClient.ts';
import { type Room } from '../../../../api/types.ts';
import { errorCode } from '../../../../api/errors.ts';
import { getProgress } from '../../api/game.ts';
import { getRoom } from '../../api/rooms.ts';
import { isSessionError } from '../../../../api/client.ts';
import { type RoomLiveContextValue, type RoomLoadStatus, RoomLiveContext } from './useRoomLive.ts';
import { useRoomStream } from './useRoomStream.ts';

const UNAUTHORIZED_CODES = ['NO_SESSION', 'INVALID_TOKEN', 'WRONG_ROOM'];

function getStatus(room: Room | undefined, error: unknown): RoomLoadStatus {
  const code = errorCode(error);
  if (code === 'ROOM_NOT_FOUND') return 'not-found';
  if (code && UNAUTHORIZED_CODES.includes(code)) return 'unauthorized';
  if (room) return 'ready'; // a temporary network error keeps the last known room
  return error ? 'error' : 'loading';
}

/*
 * HOW THE ROOM STAYS UP TO DATE: the one place that knows it.
 *  - In the lobby the backend sends events (useRoomStream): on `ready` and `room.changed` the
 *    room is read again, and nothing is asked in between while the stream is healthy.
 *  - Without a stream (it dropped and is reconnecting; voting; an old browser) the room is asked
 *    again every 3 seconds, and no more once the person cannot use it (expired pass, room gone).
 * The screens do not know which of the two is happening.
 */
const roomUpdates = ({ state }: { state: { error: unknown } }) =>
  isSessionError(state.error) ? false : POLL_INTERVAL_MS;
const progressUpdates = () => POLL_INTERVAL_MS;

/**
 * The live data of one room for everything inside it: participants, status and voting
 * progress. Mounted once by RoomPage; the screens read it with useRoomLive() and never ask the
 * backend themselves, so how the updates arrive (polling now, events later) lives only here.
 */
export function RoomLiveProvider({ code, children }: { code: string; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [inLobby, setInLobby] = useState(false);
  const isStreaming = useRoomStream(code, inLobby, () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(code), exact: true });
  });

  const roomQuery = useQuery({
    queryKey: queryKeys.room(code),
    queryFn: ({ signal }) => getRoom(code, signal),
    refetchInterval: isStreaming ? false : roomUpdates,
  });
  const status = getStatus(roomQuery.data, roomQuery.error);
  // the events exist only for the lobby; voting has its own progress requests
  const lobbyNow = status === 'ready' && roomQuery.data?.status === 'LOBBY';
  if (lobbyNow !== inLobby) setInLobby(lobbyNow);

  // the progress is asked for only while a screen shows it ("You're done!")
  const [progressViewers, setProgressViewers] = useState(0);
  const progressQuery = useQuery({
    queryKey: queryKeys.progress(code),
    queryFn: ({ signal }) => getProgress(code, signal),
    enabled: progressViewers > 0 && status === 'ready',
    refetchInterval: progressUpdates,
  });

  const watchProgress = useCallback(() => {
    setProgressViewers((count) => count + 1);
    return () => setProgressViewers((count) => count - 1);
  }, []);

  const { refetch: refetchRoom } = roomQuery;
  const { refetch: refetchProgress } = progressQuery;
  const isProgressWatched = progressViewers > 0;
  /** read again what the screens show now (the room, and the progress if a screen shows it) */
  const refetch = useCallback(
    () => Promise.all([refetchRoom(), isProgressWatched ? refetchProgress() : null]),
    [refetchRoom, refetchProgress, isProgressWatched],
  );
  const value = useMemo<RoomLiveContextValue>(
    () => ({
      live: {
        code,
        status,
        room: status === 'ready' ? (roomQuery.data ?? null) : null,
        progress: progressQuery.data ?? null,
        refresh: refetch,
      },
      watchProgress,
    }),
    [code, status, roomQuery.data, progressQuery.data, refetch, watchProgress],
  );

  return <RoomLiveContext.Provider value={value}>{children}</RoomLiveContext.Provider>;
}
