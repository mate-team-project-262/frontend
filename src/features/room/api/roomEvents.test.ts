import { signIn } from '../../../test/fixtures.ts';
import { parseFrames, readRoomEvents } from './roomEvents.ts';

/** A streamed response that sends `chunks` and then ends. */
function stream(chunks: string[], status = 200) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('parseFrames', () => {
  it('reads named events, skips comments and keeps an unfinished frame for later', () => {
    const { events, rest } = parseFrames(
      'event: ready\ndata: {}\n\n:heartbeat\n\nevent: room.changed\ndata: {}\n\nevent: room',
    );
    expect(events).toEqual(['ready', 'room.changed']);
    expect(rest).toBe('event: room');
  });

  it('understands CRLF line ends', () => {
    expect(parseFrames('event: ready\r\ndata: {}\r\n\r\n').events).toEqual(['ready']);
  });
});

describe('readRoomEvents', () => {
  beforeEach(() => signIn('ABC123', 1));

  it('opens the stream with the pass and reports the events, also split between chunks', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        stream(['event: ready\ndata: {}\n\n:heartbeat\n\nevent: room.ch', 'anged\ndata: {}\n\n']),
      );
    const onEvent = vi.fn();

    const end = await readRoomEvents('ABC123', onEvent, new AbortController().signal);

    expect(onEvent.mock.calls).toEqual([['ready'], ['room.changed']]);
    expect(end).toBe('lost'); // the server closed it: worth reconnecting
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/rooms/ABC123/events');
    expect(options?.headers).toMatchObject({
      'X-Participant-Token': 'test-token',
      Accept: 'text/event-stream',
    });
  });

  it.each([401, 403, 404])(
    'stops for good on %i (pass or room no longer valid)',
    async (status) => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ code: 'INVALID_TOKEN' }), { status }),
      );
      expect(await readRoomEvents('ABC123', vi.fn(), new AbortController().signal)).toBe('denied');
    },
  );

  it('a network error is worth another try', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await readRoomEvents('ABC123', vi.fn(), new AbortController().signal)).toBe('lost');
  });

  it('does not open a stream without a pass', async () => {
    sessionStorage.clear();
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    expect(await readRoomEvents('ABC123', vi.fn(), new AbortController().signal)).toBe('denied');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
