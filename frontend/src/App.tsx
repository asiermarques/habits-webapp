import { Routes, Route } from 'react-router';
import { Toaster } from 'sonner';
import { Header } from '@/components/Header';
import { TabBar } from '@/components/TabBar';
import { ScrollToTop } from '@/components/ScrollToTop';
import { Home } from '@/pages/Home';
import { Journal } from '@/pages/Journal';
import { Rewards } from '@/pages/Rewards';
import { Metrics } from '@/pages/Metrics';
import { Settings } from '@/pages/Settings';
import {
  SettingsData,
  SettingsHabits,
  SettingsPreferences,
  SettingsSession,
  SettingsUsers,
} from '@/pages/SettingsPages';
import { NotFound } from '@/pages/NotFound';
import { UserProvider } from '@/users/UserContext';
import { LogEntryDialogProvider } from '@/entries/LogEntryDialog';
import { EntrySync } from '@/entries/EntrySync';
import { DataVersionSync } from '@/sync/DataVersionSync';
import { LocaleProvider } from '@/settings/LocaleProvider';
import { GateGuard } from '@/gate/GateGuard';
import { PwaUpdatePrompt } from '@/pwa/PwaUpdatePrompt';
import { InstallPrompt } from '@/pwa/InstallPrompt';

export function App() {
  return (
    <GateGuard>
    <LocaleProvider>
    <UserProvider>
      <LogEntryDialogProvider>
        <div className="min-h-full text-ink">
          <ScrollToTop />
          <EntrySync />
          <DataVersionSync />
          <Header />
          <PwaUpdatePrompt />
          <InstallPrompt />
          {/* Bottom padding clears the fixed TabBar (h-16) and the safe area.
              `rise` sits here, not on each page: <main> mounts once, so the
              reveal plays on app entrance only and tab switches are instant
              (a 0.6s fade-from-transparent on every tab read as a blink). */}
          <main className="rise px-5 pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/journal" element={<Journal />} />
              <Route path="/rewards" element={<Rewards />} />
              <Route path="/metrics" element={<Metrics />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/settings/habits" element={<SettingsHabits />} />
              <Route path="/settings/data" element={<SettingsData />} />
              <Route path="/settings/users" element={<SettingsUsers />} />
              <Route path="/settings/preferences" element={<SettingsPreferences />} />
              <Route path="/settings/session" element={<SettingsSession />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
          <TabBar />
          <Toaster
            richColors
            position="top-center"
            toastOptions={{
              style: {
                fontFamily: 'var(--font-sans)',
                border: '1px solid var(--hairline)',
                borderRadius: '12px',
              },
            }}
          />
        </div>
      </LogEntryDialogProvider>
    </UserProvider>
    </LocaleProvider>
    </GateGuard>
  );
}
