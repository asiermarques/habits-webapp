import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/lib/i18n';

export type RewardFormValues = { name: string; price: number; tariff: number };

type RewardFormProps = {
  initial?: RewardFormValues;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: RewardFormValues) => void;
  onCancel: () => void;
  // Extra controls rendered at the start of the button row (e.g. Abandon).
  leading?: ReactNode;
};

export function RewardForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
  leading,
}: RewardFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [price, setPrice] = useState(initial ? String(initial.price) : '');
  const [tariff, setTariff] = useState(initial ? String(initial.tariff) : '');

  const trimmed = name.trim();
  const priceValue = Number(price);
  const tariffValue = Number(tariff);
  const valid = trimmed !== '' && priceValue > 0 && tariffValue > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({ name: trimmed, price: priceValue, tariff: tariffValue });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="reward-name">{t('rewards.form.name')}</Label>
        <Input
          id="reward-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('rewards.form.namePlaceholder')}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="reward-price">{t('rewards.form.price')}</Label>
          <Input
            id="reward-price"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reward-tariff">{t('rewards.form.tariff')}</Label>
          <Input
            id="reward-tariff"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={tariff}
            onChange={(e) => setTariff(e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-ink-soft">{t('rewards.form.help')}</p>
      <div className="flex items-center justify-between gap-2">
        <div>{leading}</div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" disabled={!valid || pending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
