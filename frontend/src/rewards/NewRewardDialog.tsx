import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { useRoutinesQuery } from '@/routines/queries';
import { useUserContext } from '@/users/UserContext';
import { todayIso } from '@/entries/date';
import { t } from '@/lib/i18n';
import { RewardForm } from './RewardForm';
import { useCreateReward, useRewardsQuery } from './queries';

type NewRewardDialogProps = {
  open: boolean;
  onClose: () => void;
};

// "New reward" from the Rewards page: first what it is for — a positive habit
// or a Routine — then the same form as the gift button in Settings. Targets
// already covered by an active Reward are left out (one Reward per habit, see
// PRODUCT.md "Routine Rewards"); the server still has the final word.
export function NewRewardDialog({ open, onClose }: NewRewardDialogProps) {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: habitsData } = useHabitDefinitionsQuery(userId);
  const { data: routinesData } = useRoutinesQuery(userId);
  const { data: rewardsData } = useRewardsQuery(userId);
  const createReward = useCreateReward(userId);
  const [target, setTarget] = useState('');

  const habits = Array.isArray(habitsData) ? habitsData : [];
  const routines = Array.isArray(routinesData) ? routinesData : [];
  const rewards = Array.isArray(rewardsData) ? rewardsData : [];
  const covered = new Set<number>(
    rewards.flatMap((r) =>
      r.routine ? r.routine.habitDefinitionIds : r.habitDefinitionId != null ? [r.habitDefinitionId] : [],
    ),
  );
  const rewardedRoutines = new Set(rewards.flatMap((r) => (r.routine ? [r.routine.id] : [])));
  const habitOptions = habits
    .filter((h) => h.positive && !covered.has(h.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const routineOptions = routines
    .filter((r) => !rewardedRoutines.has(r.id) && !r.habitDefinitionIds.some((id) => covered.has(id)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const close = () => {
    setTarget('');
    onClose();
  };
  const [targetKind, targetId] = target.split(':');

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('rewards.new.title')}</DialogTitle>
          <DialogDescription>{t('rewards.new.descriptionAny')}</DialogDescription>
        </DialogHeader>
        {habitOptions.length + routineOptions.length === 0 ? (
          <p className="text-sm text-ink-soft">{t('rewards.new.noTargets')}</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-reward-target">{t('rewards.new.target')}</Label>
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger id="new-reward-target" className="w-full">
                  <SelectValue placeholder={t('rewards.new.targetPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {habitOptions.map((h) => (
                    <SelectItem key={`h${h.id}`} value={`habit:${h.id}`}>
                      {h.name}
                    </SelectItem>
                  ))}
                  {routineOptions.map((r) => (
                    <SelectItem key={`r${r.id}`} value={`routine:${r.id}`}>
                      {t('rewards.new.routineOption', { name: r.name })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {target !== '' && (
              <RewardForm
                key={target}
                kindChoice
                submitLabel={t('rewards.form.submit')}
                pending={createReward.isPending}
                onCancel={close}
                onSubmit={(values) =>
                  createReward.mutate(
                    {
                      ...(targetKind === 'habit'
                        ? { habitDefinitionId: Number(targetId) }
                        : { routineId: Number(targetId) }),
                      startDate: todayIso(),
                      ...values,
                    },
                    { onSuccess: close },
                  )
                }
              />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
