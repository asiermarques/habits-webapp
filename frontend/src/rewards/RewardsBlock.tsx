import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { ActiveReward } from '@habitsapp/shared';
import { usePendingEntries, usePendingOps } from '@/entries/queries';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { t } from '@/lib/i18n';
import { todayIso } from '@/entries/date';
import { overlayPendingPot } from './pendingOverlay';
import { EditRewardDialog } from './EditRewardDialog';
import { RewardCard } from './RewardCard';
import { useRewardsQuery } from './queries';
import { useSettleReachedRewards } from './hooks';

// The Rewards page list: each active Reward as a full card with its Pot,
// always as money, the week that is earning now and what is left to move. With
// no Reward yet, a quiet invitation to give a positive habit one.
export function RewardsBlock() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: rewards = [] } = useRewardsQuery(userId);
  const { data: habitsData } = useHabitDefinitionsQuery(userId);
  const { data: settings } = useSettingsQuery();
  const today = todayIso();
  const pendingCreates = usePendingEntries(userId);
  const pendingOps = usePendingOps(userId);
  const [rewardBeingEdited, setRewardBeingEdited] = useState<ActiveReward | null>(null);
  const habits = Array.isArray(habitsData) ? habitsData : [];

  useSettleReachedRewards(rewards, userId);

  if (rewards.length === 0) {
    if (!habits.some((h) => h.positive)) return null;
    return <RewardInvite />;
  }

  return (
    <section className="space-y-3">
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

// Shown where active Rewards would be (Today, Rewards) when a positive habit
// has none yet. Rewards are created from the habit or Routine row.
export function RewardInvite() {
  return (
    <Link
      to="/settings/habits"
      className="group block rounded-lg border border-dashed border-hairline bg-card/60 p-4 transition-colors hover:border-moss hover:bg-moss-tint/40"
    >
      <p className="font-display text-lg leading-snug">{t('rewards.invite.title')}</p>
      <p className="mt-1 text-sm text-ink-soft">{t('rewards.invite.body')}</p>
      <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-moss-deep">
        {t('rewards.invite.cta')}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}
