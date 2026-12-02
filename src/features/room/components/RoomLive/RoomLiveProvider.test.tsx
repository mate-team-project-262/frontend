import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppError } from '../../../../api/errors.ts';
import { createQueryClient } from '../../../../api/queryClient.ts';
import * as gameApi from '../../api/game.ts';
import * as roomsApi from '../../api/rooms.ts';
import type { Room } from '../../../../api/types.ts';
import { RoomLiveProvider } from './RoomLiveProvider.tsx';
import { useRoomLive } from './useRoomLive.ts';

vi.mock('../../api/rooms.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof roomsApi>()),
  getRoom: vi.fn(),
}));
vi.mock('../../api/game.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof gameApi>()),
  getProgress: vi.fn(),
}));

const getRoom = vi.mocked(roomsApi.getRoom);
const getProgress = vi.mocked(gameApi.getProgress);

/** useRoomLive() inside a RoomLiveProvider, as on the room page */
function renderLive(options?: { withProgress?: boolean }) {
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <RoomLiveProvider code="ABC123">{children}</RoomLiveProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useRoomLive(options), { wrapper });
}

const room: Room = {
  code: 'ABC123',
  status: 'LOBBY',
  participants: [],
  preferences: { contentType: 'MOVIES', genreIds: [], maxDurationMin: null },
  maxParticipants: 5,
};

describe('useRoomLive', () => {
  afterEach(() => vi.useRealTimers());

  it('loads the room', async () => {
    getRoom.mockResolvedValue(room);
    const { result } = renderLive();
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.room).toEqual(room);
  });

  it.each([
    ['NO_SESSION', 'unauthorized'],
    ['INVALID_TOKEN', 'unauthorized'],
    ['ROOM_NOT_FOUND', 'not-found'],
    ['NETWORK_ERROR', 'error'],
  ])('%s -> %s', async (code, status) => {
    getRoom.mockRejectedValue(new AppError('x', { code }));
    const { result } = renderLive();
    await waitFor(() => expect(result.current.status).toBe(status));
  });

  it('asks again every 3 seconds and applies the update', async () => {
    vi.useFakeTimers();
    getRoom.mockResolvedValueOnce(room).mockResolvedValue({ ...room, status: 'VOTING' });
    const { result } = renderLive();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.room?.status).toBe('LOBBY');

    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(getRoom).toHaveBeenCalledTimes(2);
    expect(result.current.room?.status).toBe('VOTING');
  });

  it('keeps the last known room when one poll fails (network)', async () => {
    vi.useFakeTimers();
    getRoom
      .mockResolvedValueOnce(room)
      .mockRejectedValue(new AppError('x', { code: 'NETWORK_ERROR' }));
    const { result } = renderLive();
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(getRoom).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');
  });

  it('stops asking when the pass is no longer valid', async () => {
    vi.useFakeTimers();
    getRoom.mockRejectedValue(new AppError('x', { code: 'INVALID_TOKEN' }));
    const { result } = renderLive();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.status).toBe('unauthorized');

    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(getRoom).toHaveBeenCalledTimes(1);
  });

  it('refresh() asks right away', async () => {
    getRoom.mockResolvedValueOnce(room).mockResolvedValue({ ...room, status: 'VOTING' });
    const { result } = renderLive();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(() => result.current.refresh());
    await waitFor(() => expect(result.current.room?.status).toBe('VOTING'));
  });

  it('asks for the voting progress only while a screen shows it', async () => {
    vi.useFakeTimers();
    getRoom.mockResolvedValue({ ...room, status: 'VOTING' });
    getProgress.mockResolvedValue({ finished: 1, total: 2, allFinished: false, participants: [] });

    const swiping = renderLive();
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(getProgress).not.toHaveBeenCalled();
    expect(swiping.result.current.progress).toBeNull();
    swiping.unmount();

    const done = renderLive({ withProgress: true });
    await act(() => vi.advanceTimersByTimeAsync(10)); // the room first, then the progress
    expect(done.result.current.progress).toMatchObject({ finished: 1, total: 2 });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(getProgress).toHaveBeenCalledTimes(2);
  });

  it('cannot be used outside the room page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useRoomLive())).toThrow(/RoomLiveProvider/);
  });
});
