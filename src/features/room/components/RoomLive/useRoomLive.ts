import { createContext, useContext, useEffect } from 'react';
import type { GameProgress, Room } from '../../../../api/types.ts';

export type RoomLoadStatus = 'loading' | 'ready' | 'not-found' | 'unauthorized' | 'error';

/** What the room screens know about the room while it is open. */
export interface RoomLive {
  code: string;
  /** 'loading' | 'ready' | 'not-found' | 'unauthorized' (no or expired token) | 'error' */
  status: RoomLoadStatus;
  /** who is in the room, its status and preferences; null until it is 'ready' */
  room: Room | null;
  /** everybody's voting progress; null until a screen asks for it (useRoomLive({ withProgress })) */
  progress: GameProgress | null;
  /** ask the backend right away (e.g. after "Start session") instead of waiting for an update */
  refresh: () => Promise<unknown>;
}

export interface RoomLiveContextValue {
  live: RoomLive;
  /** a screen shows the progress: keep it loaded while it is mounted; returns the "stop" */
  watchProgress: () => () => void;
}

export const RoomLiveContext = createContext<RoomLiveContextValue | null>(null);

/**
 * The open room's live data (see RoomLiveProvider). `withProgress`: this screen shows the
 * voting progress, keep it coming while the screen is on.
 */
export function useRoomLive({ withProgress = false }: { withProgress?: boolean } = {}): RoomLive {
  const context = useContext(RoomLiveContext);
  if (!context) throw new Error('useRoomLive() needs a <RoomLiveProvider> around it');
  const { watchProgress } = context;
  useEffect(() => (withProgress ? watchProgress() : undefined), [withProgress, watchProgress]);
  return context.live;
}
