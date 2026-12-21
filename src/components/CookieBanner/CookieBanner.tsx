import { isAnalyticsAllowed } from '../../analytics/analytics.ts';
import { useAnalyticsConsent } from '../../hooks/useAnalyticsConsent.ts';
import BrandButton from '../BrandButton/BrandButton.tsx';
import './CookieBanner.css';

/**
 * "Allow analytics cookies?" at the bottom of the screen until the visitor answers (GDPR).
 * Google Analytics is loaded only after "Allow"; the answer can be changed on My account.
 * Not shown where analytics never runs (development, tests, localhost).
 */
export default function CookieBanner({ isNeeded = isAnalyticsAllowed() }: { isNeeded?: boolean }) {
  const { consent, choose } = useAnalyticsConsent();
  if (!isNeeded || consent !== null) return null;

  return (
    <section className="cookie-banner" aria-labelledby="cookie-banner-title">
      <h2 className="cookie-banner__title" id="cookie-banner-title">
        Allow analytics cookies?
      </h2>
      <p className="cookie-banner__text">
        We use Google Analytics to see how the site is used and make it better. It never gets your
        name, email or room codes.
      </p>
      <div className="cookie-banner__actions">
        <BrandButton
          variant="ghost"
          className="cookie-banner__button"
          onClick={() => choose('denied')}
        >
          Decline
        </BrandButton>
        <BrandButton className="cookie-banner__button" onClick={() => choose('granted')}>
          Allow
        </BrandButton>
      </div>
    </section>
  );
}
