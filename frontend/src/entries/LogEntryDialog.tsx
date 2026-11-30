import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Entry } from '@habitsapp/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUserContext } from '@/users/UserContext';
import { useHabitDefinitionsQuery, useUnpausedHabitDefinitionsQuery } from '@/habits/queries';
import { useSettingsQuery } from '@/settings/queries';
import { t } from '@/lib/i18n';
import { EntryForm } from './EntryForm';
import { useCreateEntry, useUpdateEntry } from './queries';

type DialogState =
  | { kind: 'closed' }
  | { kind: 'log'; habitDefinitionId?: number; onlyHabitIds?: number[] }
  | { kind: 'edit'; entry: Entry };

type LogEntryDialogContextValue = {
  openLog: () => void;
  // Opens the log form with this habit already chosen (e.g. from its Reward).
  openLogFor: (habitDefinitionId: number) => void;
  // Opens the log form offering only these habits (e.g. what a Routine still
  // misses today).
  openLogForHabits: (habitDefinitionIds: number[]) => void;
  openEdit: (entry: Entry) => void;
  close: () => void;
};

const Ctx = createContext<LogEntryDialogContextValue | null>(null);

export function LogEntryDialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState>({ kind: 'closed' });
  const { activeUser } = useUserContext();
  const { data: habits = [] } = useHabitDefinitionsQuery(activeUser?.id ?? 0);
  // A Paused Habit accepts no new Entry, but its existing ones stay editable.
  const { data: loggable = [] } = useUnpausedHabitDefinitionsQuery(activeUser?.id ?? 0);
  const { data: settings } = useSettingsQuery();
  const currency = settings?.currency ?? 'EUR';
  const createEntry = useCreateEntry();
  const updateEntry = useUpdateEntry();

  const close = useCallback(() => setState({ kind: 'closed' }), []);
  const openLog = useCallback(() => setState({ kind: 'log' }), []);
  const openLogFor = useCallback(
    (habitDefinitionId: number) => setState({ kind: 'log', habitDefinitionId }),
    [],
  );
  const openLogForHabits = useCallback(
    (ids: number[]) => setState({ kind: 'log', onlyHabitIds: ids }),
    [],
  );
  const openEdit = useCallback((entry: Entry) => setState({ kind: 'edit', entry }), []);

  const value = useMemo<LogEntryDialogContextValue>(
    () => ({ openLog, openLogFor, openLogForHabits, openEdit, close }),
    [openLog, openLogFor, openLogForHabits, openEdit, close],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={state.kind !== 'closed'} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {state.kind === 'edit' ? t('logEntry.titleEdit') : t('logEntry.titleNew')}
            </DialogTitle>
            <DialogDescription>
              {state.kind === 'edit'
                ? t('logEntry.descriptionEdit')
                : t('logEntry.descriptionNew')}
            </DialogDescription>
          </DialogHeader>

          {state.kind === 'log' && activeUser && (
            <EntryForm
              habits={
                state.onlyHabitIds
                  ? loggable.filter((h) => state.onlyHabitIds!.includes(h.id))
                  : loggable
              }
              defaultHabitId={state.habitDefinitionId}
              currency={currency}
              pending={createEntry.isPending}
              onSubmit={(values) => {
                createEntry.mutate(
                  { ...values, userId: activeUser.id },
                  { onSuccess: close },
                );
              }}
              onCancel={close}
            />
          )}

          {state.kind === 'edit' && activeUser && (
            <EntryForm
              habits={habits}
              initial={state.entry}
              currency={currency}
              pending={updateEntry.isPending}
              onSubmit={(values) => {
                updateEntry.mutate(
                  {
                    id: state.entry.id,
                    userId: activeUser.id,
                    habitDefinitionId: state.entry.habitDefinitionId,
                    type: state.entry.type,
                    date: values.date,
                    data: values.data,
                  },
                  { onSuccess: close },
                );
              }}
              onCancel={close}
            />
          )}
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

export function useLogEntryDialog() {
  const ctx = useContext(Ctx);
  if (!ctx) {
    throw new Error('useLogEntryDialog must be used within a LogEntryDialogProvider');
  }
  return ctx;
}
