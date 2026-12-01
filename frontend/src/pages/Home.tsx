import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useUserContext } from '@/users/UserContext';
import { EntriesList } from '@/entries/EntriesList';
import { useLogEntryDialog } from '@/entries/LogEntryDialog';
import { todayIso } from '@/entries/date';
import { RewardsSummary } from '@/rewards/RewardsSummary';
import { useMoneyToMove } from '@/rewards/hooks';
import { RoutinesBlock } from '@/routines/RoutinesBlock';
import { useSettingsQuery } from '@/settings/queries';
import { formatCurrency } from '@/lib/currency';
import { getLocale } from '@/lib/locale';
import { t } from '@/lib/i18n';

// Today: only what can be acted on today. The week each Reward is earning,
// today's Routines and what was marked today. Money waiting to be moved is a
// single strip into Rewards; history lives in the Journal.
export function Home() {
  const { activeUser, isLoading } = useUserContext();
  const { openEdit } = useLogEntryDialog();
  const today = new Date().toLocaleDateString(getLocale(), {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mx-auto max-w-2xl space-y-9 py-8">
      <section className="space-y-3">
        <p className="eyebrow">{today}</p>
        <h1 className="font-display text-4xl leading-[1.05] tracking-tight sm:text-5xl">
          {/* While Users load, hold the line's height instead of flashing the
              no-User tagline and swapping it for the greeting a beat later. */}
          {isLoading && !activeUser ? (
            <span aria-hidden>&nbsp;</span>
          ) : activeUser ? (
            <>
              {t('home.greeting')}{' '}
              <span className="italic text-moss-deep">{activeUser.name}</span>.
            </>
          ) : (
            <>{t('home.empty')}</>
          )}
        </h1>
      </section>

      {activeUser && <ToMoveStrip userId={activeUser.id} />}

      <RewardsSummary />

      <RoutinesBlock />

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="eyebrow">{t('home.today')}</span>
          <div className="h-px flex-1 bg-hairline" />
        </div>
        <EntriesList date={todayIso()} onEdit={openEdit} />
        {activeUser && (
          <Link to="/journal" className="inline-block text-sm font-medium text-moss-deep hover:text-moss">
            {t('home.seeJournal')}
          </Link>
        )}
      </section>
    </div>
  );
}

// The one clay signal on Today: money from settled weeks still to be moved,
// summed across every Reward. The prompts themselves live on Rewards.
function ToMoveStrip({ userId }: { userId: number }) {
  const total = useMoneyToMove(userId);
  const { data: settings } = useSettingsQuery();
  if (total <= 0) return null;

  return (
    <Link
      to="/rewards"
      className="flex items-center gap-3 rounded-lg bg-paper-deep/70 px-4 py-3.5 text-ink transition-colors hover:bg-paper-deep"
    >
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-clay" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold tabular-nums">
          {t('home.toMove.title', { amount: formatCurrency(total, settings?.currency) })}
        </span>
        <span className="block text-sm text-ink-soft">{t('home.toMove.body')}</span>
      </span>
      <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-ink-soft" />
    </Link>
  );
}
