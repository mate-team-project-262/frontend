import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as analytics from '../../analytics/analytics.ts';
import { getAnalyticsConsent } from '../../analytics/consent.ts';
import { render } from '@testing-library/react';
import CookieBanner from './CookieBanner.tsx';

vi.mock('../../analytics/analytics.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof analytics>()),
  initAnalytics: vi.fn(),
  stopAnalytics: vi.fn(),
}));

const initAnalytics = vi.mocked(analytics.initAnalytics);

describe('CookieBanner', () => {
  afterEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('asks first and loads Google Analytics only after "Allow"', async () => {
    const user = userEvent.setup();
    render(<CookieBanner isNeeded />);

    expect(screen.getByRole('heading', { name: 'Allow analytics cookies?' })).toBeInTheDocument();
    expect(initAnalytics).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(initAnalytics).toHaveBeenCalledTimes(1);
    expect(getAnalyticsConsent()).toBe('granted');
    expect(screen.queryByRole('heading', { name: 'Allow analytics cookies?' })).toBeNull();
  });

  it('remembers "Decline" and loads nothing', async () => {
    const user = userEvent.setup();
    render(<CookieBanner isNeeded />);
    await user.click(screen.getByRole('button', { name: 'Decline' }));

    expect(initAnalytics).not.toHaveBeenCalled();
    expect(getAnalyticsConsent()).toBe('denied');
    expect(screen.queryByRole('heading', { name: 'Allow analytics cookies?' })).toBeNull();
  });

  it('is not shown again once answered, nor where analytics never runs', () => {
    localStorage.setItem('w2w:analytics-consent', 'denied');
    const { unmount } = render(<CookieBanner isNeeded />);
    expect(screen.queryByRole('heading', { name: 'Allow analytics cookies?' })).toBeNull();
    unmount();

    localStorage.clear();
    render(<CookieBanner isNeeded={false} />);
    expect(screen.queryByRole('heading', { name: 'Allow analytics cookies?' })).toBeNull();
  });
});
