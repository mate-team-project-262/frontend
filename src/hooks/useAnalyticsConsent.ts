import { useSyncExternalStore } from 'react';
import { initAnalytics, stopAnalytics } from '../analytics/analytics.ts';
import {
  type AnalyticsConsent,
  getAnalyticsConsent,
  saveAnalyticsConsent,
  subscribeToAnalyticsConsent,
} from '../analytics/consent.ts';

/**
 * The visitor's answer about analytics cookies and a way to change it: "granted" starts Google
 * Analytics right away, "denied" stops it and removes its cookies.
 */
export function useAnalyticsConsent() {
  const consent = useSyncExternalStore(
    subscribeToAnalyticsConsent,
    getAnalyticsConsent,
    () => null,
  );
  const choose = (answer: AnalyticsConsent) => {
    saveAnalyticsConsent(answer);
    if (answer === 'granted') initAnalytics();
    else stopAnalytics();
  };
  return { consent, choose };
}
