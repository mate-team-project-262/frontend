import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { logEvent } from '../../analytics/productEvents.ts';
import BrandButton from '../../components/BrandButton/BrandButton.tsx';
import illustration from '../../assets/landing/account-illustration.webp';
import { ACCOUNT_BENEFITS } from '../../data/content.ts';
import { ROUTES } from '../../routes.ts';
import { rememberRoomToSave } from '../../features/account/utils/pendingRoomLink.ts';
import './AccountBenefits.css';

function StarIcon() {
  return (
    <svg className="benefit__star" width="20" height="20" viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M7 0c.5 3.6 2.4 5.9 7 7-4.6 1.1-6.5 3.4-7 7-.5-3.6-2.4-5.9-7-7 4.6-1.1 6.5-3.4 7-7Z"
        fill="currentColor"
      />
    </svg>
  );
}

const LANDING_TITLE = (
  <>
    Your picks get <span className="account__title-accent">more</span> personal over time
  </>
);

/**
 * "Create an account" section of the landing page. The results page reuses it with its own texts
 * (`title`, `lead`, `buttonLabel`, `signInText`) and variant="stacked" (wide button, "Sign In" under
 * it); without props it shows the landing texts.
 */
export default function AccountBenefits({
  id = 'account-benefits',
  title = LANDING_TITLE,
  lead = 'Create an account to save your sessions, avoid repeats, and build a movie identity from the choices you make.',
  buttonLabel = 'Create free account',
  signInText = 'Already have one?',
  variant,
  roomCode,
}: {
  id?: string;
  title?: ReactNode;
  lead?: string;
  buttonLabel?: string;
  signInText?: string;
  variant?: 'stacked';
  /** the room just played (results page): it is saved to the account after sign up / sign in */
  roomCode?: string;
}) {
  const navigate = useNavigate();
  // analytics: the same block sits on the landing page and on the results page
  const source = variant === 'stacked' ? 'results' : 'landing';

  return (
    <section className={variant === 'stacked' ? 'account account--stacked' : 'account'} id={id}>
      <div className="container account__inner">
        <div className="account__content">
          <h2 className="account__title">{title}</h2>
          <p className="account__lead">{lead}</p>
          <div className="account__actions">
            <BrandButton
              className="account__button"
              onClick={() => {
                logEvent('sign_up_clicked', { source });
                if (roomCode) rememberRoomToSave(roomCode);
                navigate(ROUTES.signUp);
              }}
            >
              {buttonLabel}
            </BrandButton>
            <p className="account__sign-in">
              {signInText}{' '}
              <button
                type="button"
                className="account__sign-in-link"
                onClick={() => {
                  logEvent('account_section_sign_in_clicked', { source });
                  if (roomCode) rememberRoomToSave(roomCode);
                  navigate(ROUTES.signIn);
                }}
              >
                Sign In
              </button>
            </p>
          </div>
        </div>

        <img
          className="account__illustration"
          src={illustration}
          width="710"
          height="722"
          alt="Personal movie taste profile showing genre preferences and movie matches."
          loading="lazy"
        />

        <ul className="account__benefits">
          {ACCOUNT_BENEFITS.map(({ title, text }) => (
            <li key={title} className="benefit">
              <StarIcon />
              <h3 className="benefit__title">{title}</h3>
              <p className="benefit__text">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
