import { Check } from 'lucide-react';
import type { CurrencyCode, TransferPromptStatus } from '@habitsapp/shared';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/entries/date';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';
import { useUserContext } from '@/users/UserContext';
import { useMarkTransferred } from './queries';

type TransferPromptsProps = {
  rewardId: number;
  prompts: readonly TransferPromptStatus[];
  currency?: CurrencyCode;
  // True while the figure includes changes queued offline: the prompts may not
  // exist on the server yet, so they cannot be marked until the queue drains.
  disabled?: boolean;
};

// The weekly transfer prompts still to be moved, each with its own "mark as
// transferred" action. A prompt can only be marked for its full amount, so the
// button carries no amount input — it just says "I moved this".
export function TransferPrompts({ rewardId, prompts, currency, disabled }: TransferPromptsProps) {
  const { activeUser } = useUserContext();
  const mark = useMarkTransferred(activeUser?.id ?? 0);
  const unmarked = prompts.filter((p) => !p.transferred);
  if (unmarked.length === 0) return null;

  return (
    <ul className="space-y-1.5">
      {unmarked.map((prompt) => {
        const week = formatDate(prompt.weekStart);
        return (
          <li
            key={prompt.weekStart}
            className="flex items-center justify-between gap-2 text-xs text-ink-soft tabular-nums"
          >
            <span>
              {t('rewards.prompt.week', { date: week })} · {formatCurrency(prompt.amount, currency)}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8 bg-card shadow-none hover:border-moss/40 hover:bg-moss-tint hover:text-moss-deep"
              disabled={disabled || mark.isPending}
              aria-label={t('rewards.prompt.mark.aria', { date: week })}
              onClick={() => mark.mutate({ rewardId, weekStart: prompt.weekStart })}
            >
              <Check className="h-3 w-3" />
              {t('rewards.prompt.mark')}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
