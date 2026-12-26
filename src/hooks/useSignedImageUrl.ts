import { useCallback, useState } from 'react';

/** The file a signed link points to: the link without its signature (?X-Amz-...). */
const fileOf = (url: string | null) => (url ? url.split('?')[0] : null);

/**
 * A signed S3 photo link for `<img src>`.
 *
 * The backend signs the link again in every answer, so the room (refreshed often) brings a new
 * link for the same photo each time. This keeps showing the link it has while the file is the
 * same, so the browser does not download the photo again and again. A new file (a new photo, or
 * none) is shown at once.
 *
 * A link works for about an hour. When the photo does not load, `onError` asks for fresh data
 * (`refresh`) once per file and the next link is taken; if that fails too, `src` becomes null
 * and the caller shows its placeholder.
 */
export function useSignedImageUrl(
  url: string | null,
  refresh: () => unknown,
): { src: string | null; onError: () => void } {
  const [shown, setShown] = useState(url);
  const [broken, setBroken] = useState<string | null>(null);
  /** the file fresh data was already asked for once */
  const [refreshedFor, setRefreshedFor] = useState<string | null>(null);
  /** the file that did not load even with a fresh link: show the placeholder, stop retrying */
  const [givenUp, setGivenUp] = useState<string | null>(null);

  // derived from the new answer while rendering (no effect, no extra render with an old photo)
  const isNewFile = fileOf(url) !== fileOf(shown);
  const isRetry = broken === shown && url !== shown && givenUp !== fileOf(url);
  if (isNewFile || isRetry) {
    setShown(url);
    setBroken(null);
  }

  const current = isNewFile || isRetry ? url : shown;
  const onError = useCallback(() => {
    setBroken(current);
    const file = fileOf(current);
    if (!file) return;
    if (file === refreshedFor) {
      setGivenUp(file);
    } else {
      setRefreshedFor(file);
      void refresh();
    }
  }, [current, refreshedFor, refresh]);

  const hidden = current === broken || fileOf(current) === givenUp;
  return { src: hidden ? null : current, onError };
}
