import { fireEvent, render, screen } from '@testing-library/react';
import type { Participant } from '../../../../api/types.ts';
import { type RoomLiveContextValue, RoomLiveContext } from '../RoomLive/useRoomLive.ts';
import RoomParticipant from './RoomParticipant.tsx';

const S3 = 'https://avatars.s3.eu-central-1.amazonaws.com/users/7/a1.webp';
const signed = (signature: string, file = S3) => `${file}?X-Amz-Signature=${signature}`;

const egor = (photoUrl: string | null): Participant => ({
  id: 2,
  name: 'Egor',
  isHost: false,
  isMe: false,
  photoUrl,
});

function setup(photoUrl: string | null) {
  const refresh = vi.fn(async () => undefined);
  const value = {
    live: { code: 'ABC123', status: 'ready', room: null, progress: null, refresh },
    watchProgress: () => () => {},
  } satisfies RoomLiveContextValue;
  const ui = (url: string | null) => (
    <RoomLiveContext.Provider value={value}>
      <ul>
        <RoomParticipant person={egor(url)} index={1} />
      </ul>
    </RoomLiveContext.Provider>
  );
  const view = render(ui(photoUrl));
  return {
    refresh,
    photo: () => view.container.querySelector('img'),
    update: (url: string | null) => view.rerender(ui(url)),
  };
}

describe('RoomParticipant', () => {
  it('shows the photo straight from its link, without asking the API', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const { photo } = setup(signed('a'));
    expect(photo()).toHaveAttribute('src', signed('a'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('E')).not.toBeInTheDocument();
  });

  it('keeps the link it has while the room brings new signatures of the same photo', () => {
    const { photo, update } = setup(signed('a'));
    update(signed('b'));
    expect(photo()).toHaveAttribute('src', signed('a'));
  });

  it('shows a new photo at once', () => {
    const { photo, update } = setup(signed('a'));
    update(signed('b', S3.replace('a1', 'a2')));
    expect(photo()).toHaveAttribute('src', signed('b', S3.replace('a1', 'a2')));
  });

  it('asks for a fresh link once when the photo does not load, then shows the letter', () => {
    const { photo, update, refresh } = setup(signed('a'));

    fireEvent.error(photo()!);
    expect(refresh).toHaveBeenCalledTimes(1);
    update(signed('b'));
    expect(photo()).toHaveAttribute('src', signed('b'));

    fireEvent.error(photo()!);
    update(signed('c'));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(photo()).toBeNull();
    expect(screen.getByText('E')).toBeInTheDocument();
  });

  it('keeps the letter for a guest', () => {
    const { photo } = setup(null);
    expect(photo()).toBeNull();
    expect(screen.getByText('E')).toBeInTheDocument();
  });
});
