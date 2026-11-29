import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Button from "./components/Button";
import { ErrorNote, Spinner } from "./components/ui";
import AddContact from "./screens/AddContact";
import AudioLab from "./screens/AudioLab";
import DeliveryLab from "./screens/DeliveryLab";
import Contacts from "./screens/Contacts";
import Landing from "./screens/Landing";
import History from "./screens/History";
import ContactHistory from "./screens/ContactHistory";
import ReminderDetail from "./screens/ReminderDetail";
import NewReminder from "./screens/NewReminder";
import Home from "./screens/Home";
import Otp from "./screens/Otp";
import Permissions from "./screens/Permissions";
import Phone from "./screens/Phone";
import Profile from "./screens/Profile";
import Settings from "./screens/Settings";
import { AuthProvider, useAuth } from "./state/auth";
import { LiveProvider } from "./state/live";
import { I18nProvider } from "./i18n";
import IncomingGate from "./components/IncomingGate";
import BottomBar, { BOTTOM_BAR_PATHS } from "./components/BottomBar";
import OfflineBanner from "./components/OfflineBanner";
import ThemeSync from "./components/ThemeSync";
import Incoming from "./screens/Incoming";
import IncomingLink from "./screens/IncomingLink";
import ServiceWorkerBridge from "./components/ServiceWorkerBridge";
import Pending from "./screens/Pending";
import RingtoneSettings from "./screens/RingtoneSettings";
import { t } from "./i18n";

/** Shown while the account loads, or when the server cannot be reached. */
function Gate({ children }: { children: ReactNode }) {
  const { state, refresh } = useAuth();
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") {
    return (
      <main className="flex flex-1 flex-col justify-center gap-4 px-6">
        <ErrorNote>{state.message}</ErrorNote>
        <Button onClick={() => void refresh()}>{t("common.tryAgain")}</Button>
      </main>
    );
  }
  return <>{children}</>;
}

/** Signed-in screens. Sends signed-out users to the start, and new users to profile setup. */
function RequireUser({ children, allowNoProfile = false }: { children: ReactNode; allowNoProfile?: boolean }) {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status !== "signedIn") return <Navigate to="/" replace />;
  if (state.needsProfile && !allowNoProfile && location.pathname !== "/signup/profile") {
    return <Navigate to="/signup/profile" replace />;
  }
  return <>{children}</>;
}

/** Onboarding screens. Signed-in users skip straight past them. */
function SignedOutOnly({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (state.status === "signedIn") return <Navigate to={state.needsProfile ? "/signup/profile" : "/home"} replace />;
  return <>{children}</>;
}

/** Feeds the account's language (when signed in) into the i18n provider. */
function LanguageBridge({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <I18nProvider accountLang={user?.language}>{children}</I18nProvider>;
}

/** The bottom bar lives outside the screen transition, so it stays put and its indicator slides. */
function ShellBottomBar() {
  const { pathname } = useLocation();
  const { state } = useAuth();
  if (state.status !== "signedIn" || state.needsProfile) return null;
  return BOTTOM_BAR_PATHS.some((re) => re.test(pathname)) ? <BottomBar /> : null;
}

/** Re-keys on each path so the screen-enter CSS animation plays on every screen change. */
function ScreenTransition({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <div key={location.pathname} className="screen-enter flex flex-1 flex-col">
      {children}
    </div>
  );
}

export default function App() {
  // The logged-out landing page is a full-width editorial page; every app screen keeps the phone-width column.
  const wide = useLocation().pathname === "/";
  return (
    <AuthProvider>
      <LanguageBridge>
      <LiveProvider>
      <div className={`mx-auto flex min-h-dvh flex-col bg-ivory ${wide ? "" : "max-w-md"}`}>
        <Gate>
          <ThemeSync />
          <OfflineBanner />
          <IncomingGate />
          <ServiceWorkerBridge />
          <ScreenTransition>
          <Routes>
            <Route path="/" element={<SignedOutOnly><Landing /></SignedOutOnly>} />
            <Route path="/setup/permissions" element={<Permissions />} />
            <Route path="/signup/phone" element={<SignedOutOnly><Phone /></SignedOutOnly>} />
            <Route path="/signup/otp" element={<SignedOutOnly><Otp /></SignedOutOnly>} />
            <Route path="/signup/profile" element={<RequireUser allowNoProfile><Profile /></RequireUser>} />
            <Route path="/home" element={<RequireUser><Home /></RequireUser>} />
            <Route path="/settings" element={<RequireUser><Settings /></RequireUser>} />
            <Route path="/contacts" element={<RequireUser><Contacts /></RequireUser>} />
            <Route path="/contacts/add" element={<RequireUser><AddContact /></RequireUser>} />
            <Route path="/new" element={<RequireUser><NewReminder /></RequireUser>} />
            <Route path="/history" element={<RequireUser><History /></RequireUser>} />
            <Route path="/history/contact/:userId" element={<RequireUser><ContactHistory /></RequireUser>} />
            <Route path="/reminders/:id" element={<RequireUser><ReminderDetail /></RequireUser>} />
            <Route path="/lab/audio" element={<RequireUser><AudioLab /></RequireUser>} />
            <Route path="/lab/delivery" element={<RequireUser><DeliveryLab /></RequireUser>} />
            <Route path="/incoming" element={<RequireUser><Incoming /></RequireUser>} />
            <Route path="/incoming/:reminderId/:attemptId" element={<RequireUser><IncomingLink /></RequireUser>} />
            <Route path="/pending" element={<RequireUser><Pending /></RequireUser>} />
            <Route path="/settings/ringtone" element={<RequireUser><RingtoneSettings /></RequireUser>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </ScreenTransition>
          <ShellBottomBar />
        </Gate>
      </div>
      </LiveProvider>
      </LanguageBridge>
    </AuthProvider>
  );
}
