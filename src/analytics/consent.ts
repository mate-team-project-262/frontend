/**
 * The visitor's answer to "Allow analytics cookies?" (GDPR): Google Analytics sets cookies, so it
 * is loaded only after "Allow". The answer is kept in this browser; null = not asked yet.
 *
 * The analyst's product events (productEvents.ts) are not part of it: they go to our own
 * backend, set no cookies and carry no personal data.
 */
export type AnalyticsConsent = 'granted' | 'denied';

const KEY = 'w2w:analytics-consent';
const listeners = new Set<() => void>();

export function getAnalyticsConsent(): AnalyticsConsent | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null; // no storage (private mode): ask again next time
  }
}

export function saveAnalyticsConsent(consent: AnalyticsConsent): void {
  try {
    localStorage.setItem(KEY, consent);
  } catch {
    // the answer holds for this visit only
  }
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: the banner and the settings react to a new answer at once. */
export function subscribeToAnalyticsConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
