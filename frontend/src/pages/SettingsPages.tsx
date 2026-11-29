import type { ReactNode } from 'react';
import { PageHero } from '@/components/PageHero';
import { UsersSection } from '@/users/UsersSection';
import { HabitsSection } from '@/habits/HabitsSection';
import { RoutinesSection } from '@/routines/RoutinesSection';
import { CurrencySection } from '@/settings/CurrencySection';
import { LocaleSection } from '@/settings/LocaleSection';
import { BackupSection } from '@/backup/BackupSection';
import { ExportSection } from '@/export/ExportSection';
import { DiscardPendingSection } from '@/entries/DiscardPendingSection';
import { GateSection } from '@/gate/GateSection';
import { useUserContext } from '@/users/UserContext';
import { t } from '@/lib/i18n';

// The pages behind each row of the Settings index. Each one is a hero over the
// sections it groups; the sections themselves are unchanged.

type SettingsPageProps = { eyebrow: string; title: string; subtitle?: string; children: ReactNode };

function SettingsPage({ eyebrow, title, subtitle, children }: SettingsPageProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-10 py-8 rise">
      <PageHero eyebrow={eyebrow} title={title} subtitle={subtitle} />
      {children}
    </div>
  );
}

export function SettingsHabits() {
  const { activeUser } = useUserContext();
  return (
    <SettingsPage
      eyebrow={activeUser ? t('settings.group.user', { name: activeUser.name }) : t('settings.eyebrow')}
      title={t('settings.nav.habits')}
    >
      <HabitsSection />
      <RoutinesSection />
    </SettingsPage>
  );
}

export function SettingsData() {
  const { activeUser } = useUserContext();
  return (
    <SettingsPage eyebrow={t('data.eyebrow')} title={t('data.title')}>
      {activeUser ? (
        <div className="space-y-8">
          <ExportSection />
          <BackupSection />
          <DiscardPendingSection />
        </div>
      ) : (
        <p className="text-sm text-ink-soft">{t('entries.noUser')}</p>
      )}
    </SettingsPage>
  );
}

export function SettingsUsers() {
  return (
    <SettingsPage
      eyebrow={t('settings.group.shared')}
      title={t('settings.users.title')}
      subtitle={t('settings.users.description')}
    >
      <UsersSection onOwnPage />
    </SettingsPage>
  );
}

export function SettingsPreferences() {
  return (
    <SettingsPage eyebrow={t('settings.group.shared')} title={t('settings.nav.preferences')}>
      <div className="grid gap-8 md:grid-cols-2">
        <LocaleSection />
        <CurrencySection />
      </div>
    </SettingsPage>
  );
}

export function SettingsSession() {
  return (
    <SettingsPage
      eyebrow={t('settings.group.shared')}
      title={t('settings.gate.title')}
      subtitle={t('settings.gate.description')}
    >
      <GateSection onOwnPage />
    </SettingsPage>
  );
}
