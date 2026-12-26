import type { Participant } from '../../../../api/types.ts';
import { useSignedImageUrl } from '../../../../hooks/useSignedImageUrl.ts';
import { useRoomLive } from '../RoomLive/useRoomLive.ts';
import BrandParticipant, {
  type ParticipantStatus,
} from '../../../../components/BrandParticipant/BrandParticipant.tsx';

interface Props {
  person: Participant;
  index: number;
  status?: ParticipantStatus;
}

/**
 * A person of the room list with their profile photo: BrandParticipant draws, this keeps the
 * photo link steady while the room refreshes and gets a new one when it expires. Guests keep the
 * letter.
 */
export default function RoomParticipant({ person, index, status }: Props) {
  const { refresh } = useRoomLive();
  const photo = useSignedImageUrl(person.photoUrl, refresh);
  return (
    <BrandParticipant
      name={person.name}
      index={index}
      isMe={person.isMe}
      isHost={person.isHost}
      status={status}
      photoUrl={photo.src}
      onPhotoError={photo.onError}
    />
  );
}
