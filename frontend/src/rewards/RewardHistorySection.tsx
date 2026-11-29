import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';
import { totalToMove, totalTransferred } from './pendingOverlay';
import { TransferPrompts } from './TransferPrompts';
import { useRewardHistoryQuery } from './queries';

// Rewards that are no longer active, with the Pot they ended at. Hidden until
// there is something to show.
export function RewardHistorySection() {
  const { activeUser } = useUserContext();
  const { data: history = [] } = useRewardHistoryQuery(activeUser?.id ?? 0);
  const { data: settings } = useSettingsQuery();

  if (history.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-baseline gap-3">
        <span className="eyebrow">{t('rewards.history.eyebrow')}</span>
        <div className="h-px flex-1 bg-hairline" />
        <h2 className="font-display text-2xl tracking-tight">{t('rewards.history.title')}</h2>
      </div>
      <ul className="divide-y divide-hairline rounded-md border border-hairline bg-card">
        {history.map((reward) => (
          <li key={reward.id} className="space-y-1 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate">{reward.kind === 'continuous' ? t('rewards.continuous') : reward.name}</span>
                <span className="text-xs text-ink-soft">
                  {reward.status === 'abandoned'
                    ? t('rewards.history.abandoned')
                    : t('rewards.history.achieved')}
                  {(reward.routineName ?? reward.habitName) && ` · ${reward.routineName ?? reward.habitName}`}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="block">{formatCurrency(reward.pot, settings?.currency)}</span>
                {totalToMove(reward.prompts) > 0 && (
                  <span className="block text-xs text-ink-soft">
                    {t('rewards.pendingToMove', {
                      amount: formatCurrency(totalToMove(reward.prompts), settings?.currency),
                    })}
                  </span>
                )}
                {totalTransferred(reward.prompts) > 0 && (
                  <span className="block text-xs text-ink-soft">
                    {t('rewards.transferred', {
                      amount: formatCurrency(totalTransferred(reward.prompts), settings?.currency),
                    })}
                  </span>
                )}
              </span>
            </div>
            <TransferPrompts
              rewardId={reward.id}
              prompts={reward.prompts}
              currency={settings?.currency}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
