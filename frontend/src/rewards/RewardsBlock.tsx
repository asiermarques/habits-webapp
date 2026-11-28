import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { ActiveReward } from '@habitsapp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { usePendingEntries, usePendingOps } from '@/entries/queries';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { t } from '@/lib/i18n';
import { todayIso } from '@/entries/date';
import { overlayPendingPot } from './pendingOverlay';
import { EditRewardDialog } from './EditRewardDialog';
import { RewardCard } from './RewardCard';
import { settleRewards, useRewardsQuery } from './queries';

// Home block right under the hero: each active Reward as a card with its Pot,
// always as money, and the week that is earning now. With no Reward yet, a
// quiet invitation to give a positive habit one.
export function RewardsBlock() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: rewards = [] } = useRewardsQuery(userId);
  const { data: habitsData } = useHabitDefinitionsQuery(userId);
  const { data: settings } = useSettingsQuery();
  const qc = useQueryClient();
  const today = todayIso();
  const pendingCreates = usePendingEntries(userId);
  const pendingOps = usePendingOps(userId);
  const [rewardBeingEdited, setRewardBeingEdited] = useState<ActiveReward | null>(null);
  const habits = Array.isArray(habitsData) ? habitsData : [];

  // A Pot capped at its price means a settlement reached it: ask the server to
  // record the achievement, which moves the Reward out of this block.
  const reachedKey = rewards
    .filter((r) => r.kind === 'priced' && r.pot >= r.price)
    .map((r) => r.id)
    .join(',');
  useEffect(() => {
    if (reachedKey !== '' && userId > 0) void settleRewards(qc, userId, today);
  }, [reachedKey, userId, today, qc]);

  if (rewards.length === 0) {
    if (!habits.some((h) => h.positive)) return null;
    return (
      <section className="space-y-3">
        <SectionHeading />
        <Link
          to="/settings"
          className="group block rounded-lg border border-dashed border-hairline bg-card/60 p-4 transition-colors hover:border-moss hover:bg-moss-tint/40"
        >
          <p className="font-display text-lg leading-snug">{t('rewards.invite.title')}</p>
          <p className="mt-1 text-sm text-ink-soft">{t('rewards.invite.body')}</p>
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-moss-deep">
            {t('rewards.invite.cta')}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <SectionHeading />
      <ul className="space-y-3">
        {rewards.map((reward) => (
          <RewardCard
            key={reward.id}
            reward={reward}
            // Queued offline Entries count optimistically; the server's figure
            // is restored as soon as the queue drains.
            overlaid={overlayPendingPot(reward, pendingCreates, pendingOps, today)}
            habit={habits.find((h) => h.id === reward.habitDefinitionId)}
            currency={settings?.currency}
            today={today}
            onEdit={() => setRewardBeingEdited(reward)}
          />
        ))}
      </ul>
      <p className="text-xs text-ink-soft">{t('rewards.settlesMonday')}</p>
      <EditRewardDialog reward={rewardBeingEdited} onClose={() => setRewardBeingEdited(null)} />
    </section>
  );
}

function SectionHeading() {
  return (
    <div className="flex items-baseline gap-3">
      <span className="eyebrow">{t('rewards.home.eyebrow')}</span>
      <div className="h-px flex-1 bg-hairline" />
      <h2 className="font-display text-2xl tracking-tight">{t('rewards.home.title')}</h2>
    </div>
  );
}
