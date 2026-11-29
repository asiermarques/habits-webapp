import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHero } from '@/components/PageHero';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { RewardsBlock } from '@/rewards/RewardsBlock';
import { RewardHistorySection } from '@/rewards/RewardHistorySection';
import { NewRewardDialog } from '@/rewards/NewRewardDialog';
import { useMoneyToMove } from '@/rewards/hooks';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';

// The whole money cycle in one place: each active Reward with its Pot, the
// week it is earning and its transfer prompts; a way to add one; and the
// history of the Rewards that are over.
export function Rewards() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: settings } = useSettingsQuery();
  const { data: habits = [] } = useHabitDefinitionsQuery(userId);
  const toMove = useMoneyToMove(userId);
  const [creating, setCreating] = useState(false);
  const canCreate = !!activeUser && habits.some((h) => h.positive);

  return (
    <div className="mx-auto max-w-2xl space-y-9 py-8 rise">
      <PageHero eyebrow={t('rewards.page.eyebrow')} title={t('rewards.page.title')} />

      {toMove > 0 && (
        <div className="flex items-center gap-3 rounded-lg bg-paper-deep/70 px-4 py-3.5">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-clay" />
          <span className="flex-1 text-sm text-ink-soft">{t('rewards.toMove.total')}</span>
          <span className="text-lg font-semibold tabular-nums">
            {formatCurrency(toMove, settings?.currency)}
          </span>
        </div>
      )}

      <RewardsBlock />

      {canCreate && (
        <Button
          variant="outline"
          className="h-11 w-full rounded-full border-moss/40 bg-transparent text-moss-deep shadow-none hover:bg-moss-tint hover:text-moss-deep"
          onClick={() => setCreating(true)}
        >
          <Plus className="h-4 w-4" aria-hidden />
          {t('rewards.new.button')}
        </Button>
      )}

      <RewardHistorySection />

      <NewRewardDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
