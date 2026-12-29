import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { DeckBuildError, DeckBuildStatus } from '../../../../api/types.ts';
import { mockBackend, signIn } from '../../../../test/fixtures.ts';
import { renderWithQuery } from '../../../../test/render.tsx';
import CreateRoomPage from '../CreateRoomPage/CreateRoomPage.tsx';
import RoomPage from './RoomPage.tsx';

/** GET /rooms/ABC123 of a lobby with Anna (host) and Egor, Action, up to 120 min */
const lobby = (deckBuildStatus: DeckBuildStatus, deckBuildError: DeckBuildError | null = null) => ({
  status: 200, // mockBackend reads `status` as the HTTP status, the room's own is in the body
  body: {
    code: 'ABC123',
    status: 'LOBBY',
    deckBuildStatus,
    deckBuildError,
    maxParticipants: 5,
    preferences: { contentType: 'MOVIES', genreIds: [28], maxDurationMinutes: 120 },
    participants: [
      { id: 1, displayName: 'Anna', host: true },
      { id: 2, displayName: 'Egor', host: false },
    ],
  },
});
const guest = { 'GET /me': { status: 401, body: { code: 'AUTHENTICATION_REQUIRED' } } };

function setup(meId: number, routes: Record<string, unknown>) {
  signIn('ABC123', meId);
  mockBackend({ ...guest, ...routes });
  renderWithQuery(
    <MemoryRouter initialEntries={['/room/ABC123']}>
      <Routes>
        <Route path="/room/:code" element={<RoomPage />} />
        <Route path="/create-room" element={<CreateRoomPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('starting the session', () => {
  it('the host sees the movies being picked also after a reload', async () => {
    setup(1, { 'GET /rooms/ABC123': lobby('BUILDING') });
    expect(await screen.findByRole('button', { name: 'Picking 20 movies…' })).toBeDisabled();
  });

  it('guests see it too', async () => {
    setup(2, { 'GET /rooms/ABC123': lobby('BUILDING') });
    expect(await screen.findByText('Picking 20 movies…')).toHaveAttribute('role', 'status');
  });

  it('a failed start lets the host try again', async () => {
    setup(1, { 'GET /rooms/ABC123': lobby('FAILED') });
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t pick the movies');
    expect(screen.getByRole('button', { name: 'Start session' })).toBeEnabled();
  });

  it('with too few movies the host can open a new room with the same filters', async () => {
    setup(1, {
      'GET /rooms/ABC123': lobby('IDLE'),
      'POST /rooms/ABC123/start': { status: 409, body: { code: 'NOT_ENOUGH_TITLES' } },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Start session' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There aren’t enough movies for these filters',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create new room' }));

    expect(await screen.findByRole('button', { name: 'Action' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '120 min' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByLabelText('Your name')).toHaveValue('Anna');
  });

  it.each([
    ['TIMEOUT', 'Picking the movies took too long'],
    ['START_FAILED', 'We couldn’t pick the movies'],
    [null, 'We couldn’t pick the movies'],
  ] as const)('after a reload the room says why (%s)', async (reason, text) => {
    setup(1, { 'GET /rooms/ABC123': lobby('FAILED', reason) });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: 'Create new room' })).not.toBeInTheDocument();
  });

  it('too few movies is remembered by the room: the way out is there after a reload', async () => {
    setup(1, { 'GET /rooms/ABC123': lobby('FAILED', 'NOT_ENOUGH_TITLES') });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There aren’t enough movies for these filters',
    );
    expect(screen.getByRole('button', { name: 'Create new room' })).toBeInTheDocument();
  });

  it('guests never see the reason', async () => {
    setup(2, { 'GET /rooms/ABC123': lobby('FAILED', 'NOT_ENOUGH_TITLES') });
    expect(await screen.findByText('Waiting for host')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
