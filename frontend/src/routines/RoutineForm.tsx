import { useState, type FormEvent } from 'react';
import type { HabitDefinition, Routine } from '@habitsapp/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/lib/i18n';

// Keep in step with MIN_ROUTINE_HABITS in the backend domain (OQ-001).
const MIN_HABITS = 2;

type RoutineFormValues = { name: string; habitDefinitionIds: number[] };

type RoutineFormProps = {
  initial?: Routine;
  habits: readonly HabitDefinition[];
  submitLabel: string;
  pending?: boolean;
  onSubmit: (values: RoutineFormValues) => void;
  onCancel?: () => void;
};

// A Routine is made of Positive Habits only (BR-001), so Negative Habits are not offered.
export function RoutineForm({
  initial,
  habits,
  submitLabel,
  pending = false,
  onSubmit,
  onCancel,
}: RoutineFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [selected, setSelected] = useState<number[]>(initial?.habitDefinitionIds ?? []);
  const positive = habits.filter((h) => h.positive);
  const canSubmit = name.trim() !== '' && selected.length >= MIN_HABITS && !pending;

  const toggle = (id: number) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    // Habits keep the order the habit list shows them in.
    onSubmit({
      name: name.trim(),
      habitDefinitionIds: positive.filter((h) => selected.includes(h.id)).map((h) => h.id),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="routine-name">{t('routineForm.name')}</Label>
        <Input
          id="routine-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('routineForm.namePlaceholder')}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium leading-none">{t('routineForm.habits')}</legend>
        <p className="text-xs text-ink-soft">{t('routineForm.habitsHelp')}</p>
        <ul className="max-h-60 space-y-1 overflow-y-auto rounded-md border border-hairline p-2">
          {positive.map((h) => (
            <li key={h.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-sm hover:bg-moss-tint/40">
                <input
                  type="checkbox"
                  checked={selected.includes(h.id)}
                  onChange={() => toggle(h.id)}
                  className="h-4 w-4 accent-moss"
                />
                <span aria-hidden className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: h.color }} />
                {h.name}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('action.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={!canSubmit}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
