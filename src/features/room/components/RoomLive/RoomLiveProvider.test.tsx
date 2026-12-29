import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppError } from '../../../../api/errors.ts';
import { createQueryClient } from '../../../../api/queryClient.ts';
import * as gameApi from '../../api/game.ts';
import * as roomEvents from '../../api/roomEvents.ts';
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

vi.mock('../../api/roomEvents.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof roomEvents>()),
  readRoomEvents: vi.fn(),
}));

const getRoom = vi.mocked(roomsApi.getRoom);
const readRoomEvents = vi.mocked(roomEvents.readRoomEvents);

/** A stream the test drives: `send` an event, `end` it. */
function controllableStream() {
  let send: (event: roomEvents.RoomEvent) => void = () => {};
  let end: (how: roomEvents.StreamEnd) => void = () => {};
  readRoomEvents.mockImplementation(
    (_code, onEvent) =>
      new Promise((resolve) => {
        send = onEvent;
        end = resolve;
      }),
  );
  return {
    send: (event: roomEvents.RoomEvent) => send(event),
    end: (how: roomEvents.StreamEnd) => end(how),
  };
}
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
  deckBuildStatus: 'IDLE',
  deckBuildError: null,
  participants: [],
  preferences: { contentType: 'MOVIES', genreIds: [], maxDurationMin: null },
  maxParticipants: 5,
};

describe('useRoomLive', () => {
  // by default the backend refuses the stream: the room is polled (the tests below)
  beforeEach(() => readRoomEvents.mockResolvedValue('denied'));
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

describe('useRoomLive with the lobby events', () => {
  afterEach(() => vi.useRealTimers());

  it('stops asking every 3 seconds while the stream is healthy and reads the room on a change', async () => {
    vi.useFakeTimers();
    const stream = controllableStream();
    getRoom.mockResolvedValue(room);
    renderLive();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(readRoomEvents).toHaveBeenCalledWith(
      'ABC123',
      expect.any(Function),
      expect.any(AbortSignal),
    );

    await act(async () => stream.send('ready'));
    const afterReady = getRoom.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(getRoom).toHaveBeenCalledTimes(afterReady); // nothing in between

    await act(async () => stream.send('room.changed'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(getRoom).toHaveBeenCalledTimes(afterReady + 1);
  });

  it('goes back to polling when the stream drops, and connects again', async () => {
    vi.useFakeTimers();
    const stream = controllableStream();
    getRoom.mockResolvedValue(room);
    renderLive();
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(async () => stream.send('ready'));

    await act(async () => stream.end('lost'));
    const calls = getRoom.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(getRoom.mock.calls.length).toBeGreaterThan(calls);
    expect(readRoomEvents).toHaveBeenCalledTimes(2); // tried again after 1 s
  });

  it('does not open the stream during voting', async () => {
    getRoom.mockResolvedValue({ ...room, status: 'VOTING', deckBuildStatus: 'READY' });
    readRoomEvents.mockResolvedValue('denied');
    const { result } = renderLive();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(readRoomEvents).not.toHaveBeenCalled();
  });
});
