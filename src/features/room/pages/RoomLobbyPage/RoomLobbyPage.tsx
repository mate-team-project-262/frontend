import { useState } from 'react';
import { useNavigate } from 'react-router';
import { track } from '../../../../analytics/analytics.ts';
import { logEvent } from '../../../../analytics/productEvents.ts';
import { type DeckBuildError, type Room } from '../../../../api/types.ts';
import {
  AppError,
  NOT_ENOUGH_TITLES_MESSAGE,
  START_TOO_LONG_MESSAGE,
} from '../../../../api/errors.ts';
import { leaveRoom, startSession } from '../../api/rooms.ts';
import BrandButton from '../../../../components/BrandButton/BrandButton.tsx';
import BrandField from '../../../../components/BrandField/BrandField.tsx';
import BrandHeader from '../../../../components/BrandHeader/BrandHeader.tsx';
import RoomParticipant from '../../components/RoomParticipant/RoomParticipant.tsx';
import BrandQrCode from '../../../../components/BrandQrCode/BrandQrCode.tsx';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.ts';
import { ROUTES } from '../../../../routes.ts';
import { type CreateRoomPrefill } from '../CreateRoomPage/prefill.ts';
import { getInviteLink, getTelegramShareUrl } from '../../../../utils/roomLinks.ts';
import '../../../../styles/cinema.css';
import '../../../../styles/landing.css';
import './RoomLobbyPage.css';

/** A session needs the host and at least one friend. */
const MIN_PARTICIPANTS_TO_START = 2;

const COPY_BUTTON_LABELS = { idle: 'Copy link', copied: 'Copied!', failed: 'Copy failed' };

const START_ERROR = 'Could not start the session. Please try again.';

/**
 * Why the room says FAILED, for when this page has no answer of its own (after a reload, or the
 * answer was lost). Unknown or no reason -> START_FAILED.
 */
const BUILD_FAILED: Record<DeckBuildError, string> = {
  NOT_ENOUGH_TITLES: NOT_ENOUGH_TITLES_MESSAGE,
  TIMEOUT: START_TOO_LONG_MESSAGE,
  START_FAILED: 'We couldn’t pick the movies. Please try again.',
};

/** The reason to show: this page's own answer first, else what the room says. */
function startFailure(room: Room, startError: AppError | null) {
  if (startError) return { code: startError.code, message: startError.message };
  if (room.deckBuildStatus !== 'FAILED') return null;
  const code = room.deckBuildError ?? 'START_FAILED';
  return { code, message: BUILD_FAILED[code] ?? BUILD_FAILED.START_FAILED };
}

function TelegramIcon() {
  return (
    <svg width="18" height="15" viewBox="0 0 18 15" fill="none" aria-hidden="true">
      <path
        d="M17.6.4a.8.8 0 0 0-.8-.1L.6 6.6a.8.8 0 0 0 .1 1.5l3.9 1.3 1.5 4.6a.8.8 0 0 0 1.3.3l2.2-2.1 3.7 2.8a.8.8 0 0 0 1.3-.5L17.9 1.2a.8.8 0 0 0-.3-.8ZM14.3 3.5l-7.4 6.6a.8.8 0 0 0-.2.4l-.3 2-.9-2.8 8.8-6.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

interface Props {
  code: string;
  room: Room;
  /** reloads the room after the session has started */
  onStarted: () => Promise<unknown>;
}

/**
 * Host view of a room in the lobby. `room` comes from RoomPage; `onStarted` reloads the room
 * after the backend started the session (RoomPage then shows the swipe page).
 */
export default function RoomLobbyPage({ code, room, onStarted }: Props) {
  const navigate = useNavigate();
  const { status: copyStatus, copy } = useCopyToClipboard();
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<AppError | null>(null);

  const inviteLink = getInviteLink(code);
  const participants = room.participants;
  const isFull = participants.length >= (room.maxParticipants ?? Infinity);
  const canStart = participants.length >= MIN_PARTICIPANTS_TO_START;
  // the room says BUILDING to everybody while the movies are picked, also after a reload
  const isBuilding = isStarting || room.deckBuildStatus === 'BUILDING';
  const failure = isBuilding ? null : startFailure(room, startError);
  // a room's filters cannot be changed: the way out is a new room with the same ones to edit
  const offerNewRoom = failure?.code === 'NOT_ENOUGH_TITLES';
  const me = participants.find((person) => person.isMe);
  const trackInvite = (method: 'link' | 'telegram') =>
    track('friend_invited', { invite_method: method, participant_count: participants.length });

  /** "Back" really leaves the room (for now only on this device, the backend has no endpoint). */
  const handleLeave = async () => {
    try {
      await leaveRoom(code);
    } catch {
      // Even if the request fails the host wants to leave this page.
    }
    navigate(ROUTES.home);
  };

  const handleStartSession = async () => {
    logEvent('start_session_clicked', { source: 'lobby' }, { roomCode: code });
    logEvent('participant_count', { participant_count: participants.length }, { roomCode: code });
    setIsStarting(true);
    setStartError(null);
    try {
      await startSession(code);
      await onStarted(); // the room is VOTING now: RoomPage shows the swipe page
    } catch (error) {
      setStartError(error instanceof AppError ? error : new AppError(START_ERROR));
      // a lost answer does not mean a failed start: the room says what really happens
      await onStarted();
      setIsStarting(false);
    }
  };

  const createNewRoom = () =>
    navigate(ROUTES.createRoom, {
      state: { preferences: room.preferences, hostName: me?.name } satisfies CreateRoomPrefill,
    });

  return (
    <div className="room-lobby-page cinema-page cinema-page--crowd landing">
      <BrandHeader onBack={handleLeave} />
      <main className="room-lobby">
        <section className="room-lobby__panel" aria-labelledby="room-lobby-title">
          <h1 className="room-lobby__title" id="room-lobby-title">
            Get everyone together
          </h1>
          <p className="room-lobby__subtitle">Invite at least one friend to start a session</p>

          <div className="room-lobby__top">
            <div className="room-lobby__share">
              <BrandField
                size="lg"
                label="Share this link"
                readOnly
                value={inviteLink}
                onFocus={(event) => event.target.select()}
              />
              <div className="room-lobby__actions">
                <BrandButton
                  variant="ghost"
                  className="room-lobby__action room-lobby__action--copy"
                  aria-live="polite"
                  onClick={() => {
                    copy(inviteLink);
                    trackInvite('link');
                    logEvent('room_invite_link_copied', {}, { roomCode: code });
                  }}
                >
                  {COPY_BUTTON_LABELS[copyStatus]}
                </BrandButton>
                <BrandButton
                  as="a"
                  className="room-lobby__action room-lobby__action--telegram"
                  href={getTelegramShareUrl(inviteLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    trackInvite('telegram');
                    logEvent('room_invite_telegram_clicked', {}, { roomCode: code });
                  }}
                >
                  <TelegramIcon />
                  Share on Telegram
                </BrandButton>
              </div>
            </div>

            <div className="room-lobby__divider" aria-hidden="true" />

            <div className="room-lobby__qr">
              <div className="room-lobby__label">or scan QR</div>
              <BrandQrCode value={inviteLink} />
              <p className="room-lobby__caption">Scan to join the room</p>
            </div>
          </div>

          <div className="room-lobby__people">
            <h2 className="room-lobby__label">People in room ({participants.length})</h2>
            <ul className="room-lobby__list">
              {participants.map((person, index) => (
                <RoomParticipant key={person.id} person={person} index={index} />
              ))}
            </ul>
          </div>

          <BrandButton
            className="room-lobby__start"
            disabled={!canStart || isBuilding}
            aria-busy={isBuilding}
            onClick={handleStartSession}
          >
            {isBuilding ? 'Picking 20 movies…' : 'Start session'}
          </BrandButton>
          {failure && (
            <p className="room-lobby__error" role="alert">
              {failure.message}
            </p>
          )}
          {offerNewRoom && (
            <BrandButton variant="ghost" className="room-lobby__new-room" onClick={createNewRoom}>
              Create new room
            </BrandButton>
          )}
          <p className="room-lobby__hint">
            {isFull ? 'The room is full' : 'Start when everyone’s here'}
          </p>
        </section>
      </main>
    </div>
  );
}
