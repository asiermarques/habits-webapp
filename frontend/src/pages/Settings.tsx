import type { ComponentType, ReactNode, SVGProps } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Database, Globe, ListChecks, Lock, Users } from 'lucide-react';
import { PageHero } from '@/components/PageHero';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { useGateStatus } from '@/gate/queries';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

// The Settings index. What belongs to the active User (their habits, Routines
// and data) is grouped apart from what every User shares (the Users
// themselves, language and currency, the instance session) — the same split
// the domain makes. Each row opens its own page.
export function Settings() {
  const { activeUser, users } = useUserContext();
  const { data: settings } = useSettingsQuery();
  const { data: gate } = useGateStatus();

  return (
    <div className="mx-auto max-w-2xl space-y-9 py-8 rise">
      <PageHero eyebrow={t('settings.eyebrow')} title={t('settings.title')} />

      {activeUser && (
        <SettingsGroup label={t('settings.group.user', { name: activeUser.name })}>
          <SettingsRow
            to="/settings/habits"
            icon={ListChecks}
            title={t('settings.nav.habits')}
            detail={t('settings.nav.habits.detail')}
            own
          />
          <SettingsRow
            to="/settings/data"
            icon={Database}
            title={t('data.title')}
            detail={t('settings.nav.data.detail')}
            own
          />
        </SettingsGroup>
      )}

      <SettingsGroup label={t('settings.group.shared')}>
        <SettingsRow
          to="/settings/users"
          icon={Users}
          title={t('settings.users.title')}
          detail={users.map((u) => u.name).join(', ') || t('settings.users.description')}
        />
        <SettingsRow
          to="/settings/preferences"
          icon={Globe}
          title={t('settings.nav.preferences')}
          detail={`${t(`settings.locale.${settings?.locale ?? 'en'}` as const)} · ${settings?.currency ?? 'EUR'}`}
        />
        {gate?.gated && (
          <SettingsRow
            to="/settings/session"
            icon={Lock}
            title={t('settings.gate.title')}
            detail={t('settings.gate.description')}
          />
        )}
      </SettingsGroup>
    </div>
  );
}

function SettingsGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <p className="eyebrow">{label}</p>
      <ul className="divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-card">
        {children}
      </ul>
    </section>
  );
}

type SettingsRowProps = {
  to: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  detail: string;
  // Rows of the active User wear the moss wash; shared ones stay neutral.
  own?: boolean;
};

function SettingsRow({ to, icon: Icon, title, detail, own = false }: SettingsRowProps) {
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-15 items-center gap-3.5 py-3 pr-3.5 pl-4 text-ink transition-colors hover:bg-paper-deep/60 focus-visible:bg-paper-deep/60 focus-visible:outline-none"
      >
        <span
          aria-hidden
          className={cn(
            'flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md',
            own ? 'bg-moss-tint text-moss-deep' : 'bg-paper-deep text-ink-soft',
          )}
        >
          <Icon className="h-[17px] w-[17px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          <span className="block truncate text-xs text-ink-soft">{detail}</span>
        </span>
        <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-ink-faint" />
      </Link>
    </li>
  );
}
