import { useEffect, useState } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api.ts";
import { AuthProvider, useAuth } from "./auth.tsx";
import { Footer } from "./components/Footer.tsx";
import { AccountMenu, HelpLink, LookMenu, ManageMenu } from "./components/HeaderMenus.tsx";
import { AccountNotices } from "./components/AccountNotices.tsx";
import { UpdateNotice } from "./components/UpdateNotice.tsx";
import { t } from "./i18n.ts";
import { TEST_GUIDE_URL } from "./links.ts";
import { LookPage } from "./pages/LookPage.tsx";
import { ImprintPage, PrivacyPage } from "./pages/LegalPages.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MasterDataPage } from "./pages/MasterDataPage.tsx";
import { NewTournamentPage } from "./pages/NewTournamentPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { SetupPage } from "./pages/SetupPage.tsx";
import { TournamentsPage } from "./pages/TournamentsPage.tsx";
import { TournamentPage } from "./pages/TournamentPage.tsx";
import { ProtocolPage } from "./pages/ProtocolPage.tsx";
import { GuestHomePage } from "./pages/GuestHomePage.tsx";
import { PrintPage } from "./pages/PrintPage.tsx";
import { PublicPage } from "./pages/PublicPage.tsx";
import { RefereePage } from "./pages/RefereePage.tsx";
import { HelpPage } from "./pages/HelpPage.tsx";
import { HallPage } from "./pages/HallPage.tsx";
import { AccountLinkPage } from "./pages/AccountLinkPage.tsx";
import { AccountPage } from "./pages/AccountPage.tsx";
import { HelperPage } from "./pages/HelperPage.tsx";
import { ForgotPage } from "./pages/ForgotPage.tsx";
import { TrashPage } from "./pages/TrashPage.tsx";
import { UsersPage } from "./pages/UsersPage.tsx";

function Shell() {
  const { me, loading, logout } = useAuth();
  // The public page of a tournament looks the same for everybody; the logo leads back to the app.
  const publicPage = useLocation().pathname.startsWith("/oeffentlich/");
  const [setupNeeded, setSetupNeeded] = useState<boolean | null>(null);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    api<{ needed: boolean; demo?: boolean }>("GET", "/setup")
      .then((s) => {
        setSetupNeeded(s.needed);
        setDemo(!!s.demo);
      })
      .catch(() => setSetupNeeded(false));
  }, [me]);

  return (
    <>
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <header className="app-header">
        <Link to="/" className="brand">
          <img className="logo-light" src="/images/torball-logo.svg" alt="" width="32" height="32" />
          <img className="logo-dark" src="/images/torball-logo-dark.svg" alt="" width="32" height="32" />
          {t.appName}
        </Link>
        <nav aria-label={t.nav.main}>
          {me && !me.helper && !publicPage && (
            <>
              <NavLink to="/" end>{t.nav.tournaments}</NavLink>
              <ManageMenu />
            </>
          )}
          <LookMenu />
          <HelpLink />
          {me && !me.helper && !publicPage && <AccountMenu />}
          {me?.helper && !publicPage && (
            <button type="button" className="button-secondary" onClick={() => void logout()}>
              {t.nav.logout}
            </button>
          )}
          {!me && !loading && !publicPage && <NavLink to="/anmelden">{t.nav.login}</NavLink>}
        </nav>
      </header>
      {demo && (
        <p className="demo-note no-print">
          <strong>{t.demo.title}</strong> {t.demo.text} <a href={TEST_GUIDE_URL}>{t.demo.guide}</a>{" · "}
          <Link to="/hilfe#eigene">{t.demo.own}</Link>
        </p>
      )}
      <main id="main" tabIndex={-1}>
        {me && !publicPage && <AccountNotices />}
        {loading && !me ? (
          <p>{t.loading}</p>
        ) : !me ? (
          <Routes>
            <Route path="/konto" element={<AccountLinkPage />} />
            <Route path="/passwort-vergessen" element={<ForgotPage />} />
            <Route path="/helfer" element={<HelperPage />} />
            <Route path="/oeffentlich/:id/:area?" element={<PublicPage />} />
            <Route path="/hilfe" element={<HelpPage />} />
            <Route path="/darstellung" element={<LookPage />} />
            <Route path="/impressum" element={<ImprintPage />} />
            <Route path="/datenschutz" element={<PrivacyPage />} />
            <Route path="/" element={setupNeeded ? <SetupPage /> : setupNeeded === false ? <GuestHomePage /> : <p>{t.loading}</p>} />
            <Route path="*" element={setupNeeded ? <SetupPage /> : setupNeeded === false ? <LoginPage /> : <p>{t.loading}</p>} />
          </Routes>
        ) : me.helper ? (
          <Routes>
            <Route path="/helfer" element={<HelperPage />} />
            <Route path="/konto" element={<AccountLinkPage />} />
            <Route path="/t/:id/:area?" element={<TournamentPage />} />
            <Route path="/t/:id/game/:gameId" element={<ProtocolPage />} />
            <Route path="/t/:id/anzeige/:field" element={<RefereePage />} />
            <Route path="/oeffentlich/:id/:area?" element={<PublicPage />} />
            <Route path="/hilfe" element={<HelpPage />} />
            <Route path="/darstellung" element={<LookPage />} />
            <Route path="/impressum" element={<ImprintPage />} />
            <Route path="/datenschutz" element={<PrivacyPage />} />
            <Route path="/t/:id/drucken/:doc/:gameId?" element={<PrintPage />} />
            <Route path="*" element={<Navigate to={`/t/${me.helper.tournamentId}/spielplan`} replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route path="/helfer" element={<HelperPage />} />
            <Route path="/" element={<TournamentsPage />} />
            <Route path="/papierkorb" element={<TrashPage />} />
            <Route path="/stammdaten/:area?" element={<MasterDataPage />} />
            <Route path="/neu" element={<NewTournamentPage />} />
            <Route path="/t/:id/einrichten/:step" element={<TournamentPage />} />
            <Route path="/t/:id/:area?" element={<TournamentPage />} />
            <Route path="/halle" element={<HallPage />} />
            <Route path="/benutzer" element={<UsersPage />} />
            {me.globalRole === "admin" && <Route path="/einstellungen" element={<SettingsPage />} />}
            <Route path="/mein-konto" element={<AccountPage />} />
            <Route path="/konto" element={<AccountLinkPage />} />
            <Route path="/t/:id/game/:gameId" element={<ProtocolPage />} />
            <Route path="/t/:id/anzeige/:field" element={<RefereePage />} />
            <Route path="/oeffentlich/:id/:area?" element={<PublicPage />} />
            <Route path="/hilfe" element={<HelpPage />} />
            <Route path="/darstellung" element={<LookPage />} />
            <Route path="/impressum" element={<ImprintPage />} />
            <Route path="/datenschutz" element={<PrivacyPage />} />
            <Route path="/t/:id/drucken/:doc/:gameId?" element={<PrintPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
      {t.language.unreviewed && <p className="unreviewed no-print">{t.language.unreviewed}</p>}
      <Footer />
      <UpdateNotice />
    </>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </AuthProvider>
  );
}
