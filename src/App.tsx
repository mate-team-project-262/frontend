import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { toReportedPath, track } from './analytics/analytics.ts';
import CookieBanner from './components/CookieBanner/CookieBanner.tsx';
import PageLoading from './components/PageLoading/PageLoading.tsx';
import RequireAccount from './components/RequireAccount/RequireAccount.tsx';
import CreateRoomPage from './pages/CreateRoomPage/CreateRoomPage.tsx';
import LandingPage from './pages/LandingPage/LandingPage.tsx';
import InvitePage from './pages/InvitePage/InvitePage.tsx';
import JoinRoomPage from './pages/JoinRoomPage/JoinRoomPage.tsx';
import RoomPage from './pages/RoomPage/RoomPage.tsx';
import { ROUTES } from './routes.ts';

/*
 * The guest's way (landing, create / join a room, the room itself) is in the main bundle; the
 * account pages are downloaded only when someone opens them, so a guest who came by an invite
 * link does not load the history, the profile and the sign-in forms.
 */
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage/ForgotPasswordPage.tsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage/ResetPasswordPage.tsx'));
const MyAccountPage = lazy(() => import('./pages/MyAccountPage/MyAccountPage.tsx'));
const MovieIdentityPage = lazy(() => import('./pages/MovieIdentityPage/MovieIdentityPage.tsx'));
const HomePage = lazy(() => import('./pages/HomePage/HomePage.tsx'));
const SessionDetailsPage = lazy(() => import('./pages/SessionDetailsPage/SessionDetailsPage.tsx'));
const SessionsPage = lazy(() => import('./pages/SessionsPage/SessionsPage.tsx'));
const SignInPage = lazy(() => import('./pages/SignInPage/SignInPage.tsx'));
const SignUpPage = lazy(() => import('./pages/SignUpPage/SignUpPage.tsx'));

/**
 * One page view per page, with the room code cut out of the address. Inside <Suspense>: its
 * effect runs only when the page (also a lazy one) is on screen, so the title is the new one.
 */
function PageViewTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    const path = toReportedPath(pathname);
    track('page_view', {
      page_path: path,
      page_location: `${window.location.origin}${path}`,
      page_title: document.title,
    });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <PageViewTracker />
      <CookieBanner />
      <Routes>
        <Route path={ROUTES.home} element={<LandingPage />} />
        <Route path={ROUTES.createRoom} element={<CreateRoomPage />} />
        <Route path={ROUTES.join} element={<JoinRoomPage />} />
        <Route path={ROUTES.invite} element={<InvitePage />} />
        <Route path={ROUTES.signIn} element={<SignInPage />} />
        <Route path={ROUTES.signUp} element={<SignUpPage />} />
        <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
        <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
        <Route
          path={ROUTES.dashboard}
          element={
            <RequireAccount>
              <HomePage />
            </RequireAccount>
          }
        />
        <Route
          path={ROUTES.sessions}
          element={
            <RequireAccount>
              <SessionsPage />
            </RequireAccount>
          }
        />
        <Route
          path={ROUTES.sessionDetails}
          element={
            <RequireAccount>
              <SessionDetailsPage />
            </RequireAccount>
          }
        />
        <Route
          path={ROUTES.movieIdentity}
          element={
            <RequireAccount>
              <MovieIdentityPage />
            </RequireAccount>
          }
        />
        <Route
          path={ROUTES.account}
          element={
            <RequireAccount>
              <MyAccountPage />
            </RequireAccount>
          }
        />
        <Route path={ROUTES.room} element={<RoomPage />} />
        <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
      </Routes>
    </Suspense>
  );
}
