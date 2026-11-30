import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { HabitDefinition, HeatmapMetrics, User } from '@habitsapp/shared';
import { HeatmapSection } from '../HeatmapSection';
import { TestProviders } from '@/test/test-utils';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const users: User[] = [
  { id: 1, name: 'Alice', isDefault: true, createdAt: 'now' },
];

const reading: HabitDefinition = {
  id: 10, userId: 1, name: 'Reading', type: 'custom', positive: true,
  color: '#3b82f6', createdAt: 'now', hasEntries: true, entryCount: 1, archived: false, paused: false,
};
const fastFood: HabitDefinition = {
  id: 11, userId: 1, name: 'Fast food', type: 'custom', positive: false,
  color: '#ef4444', createdAt: 'now', hasEntries: true, entryCount: 1, archived: false, paused: false,
};
const retired: HabitDefinition = {
  id: 12, userId: 1, name: 'Old rowing', type: 'workout', positive: true,
  color: '#16a34a', createdAt: 'now', hasEntries: true, entryCount: 3, archived: true, paused: false,
};
const retiredBad: HabitDefinition = {
  id: 13, userId: 1, name: 'Old vice', type: 'custom', positive: false,
  color: '#ef4444', createdAt: 'now', hasEntries: true, entryCount: 1, archived: true, paused: false,
};
let habits = [reading, fastFood];

const heatmap: HeatmapMetrics = {
  rangeStart: '2025-11-10', // Mon (26 weeks before 2026-05-10)
  rangeEnd: '2026-05-10',   // Sun
  habits: [
    {
      habitDefinitionId: 10,
      days: [
        { date: '2025-11-10', count: 1 },
        { date: '2026-05-09', count: 5 },
      ],
    },
    {
      habitDefinitionId: 11,
      days: [{ date: '2026-04-01', count: 2 }],
    },
  ],
  archivedHabits: [],
  pausedHabits: [],
};

function makeFetch(body: HeatmapMetrics) {
  return vi.fn().mockImplementation((input: string) => {
    if (input.endsWith('/users')) return Promise.resolve(jsonResponse(users));
    if (input.includes('/habit-definitions')) return Promise.resolve(jsonResponse(habits));
    if (input.includes('/metrics/heatmap')) return Promise.resolve(jsonResponse(body));
    return Promise.resolve(jsonResponse({}));
  });
}

describe('HeatmapSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    habits = [reading, fastFood];
  });

  it('renders one card per habit with the entry totals', async () => {
    vi.stubGlobal('fetch', makeFetch(heatmap));

    render(
      <TestProviders>
        <HeatmapSection />
      </TestProviders>,
    );

    await waitFor(() => expect(screen.getByText('Reading')).toBeInTheDocument());
    expect(screen.getByText('Fast food')).toBeInTheDocument();
    expect(screen.getByText('6 ENTRIES')).toBeInTheDocument(); // reading total
    expect(screen.getByText('2 ENTRIES')).toBeInTheDocument(); // fast food total
  });

  it('emits a 26×7 grid (182 cells) per habit', async () => {
    vi.stubGlobal('fetch', makeFetch(heatmap));

    render(
      <TestProviders>
        <HeatmapSection />
      </TestProviders>,
    );

    await waitFor(() => expect(screen.getByLabelText(/Reading heatmap/)).toBeInTheDocument());

    const readingGrid = screen.getByLabelText('Reading heatmap');
    const cells = within(readingGrid).getAllByRole('gridcell');
    expect(cells).toHaveLength(26 * 7);

    // First and last cells correspond to range bounds.
    expect(cells[0]).toHaveAttribute('aria-label', expect.stringContaining('2025-11-10'));
    expect(cells[cells.length - 1]).toHaveAttribute(
      'aria-label',
      expect.stringContaining('2026-05-10'),
    );
  });

  it('paints positive habits with their color and negative habits with the ember token', async () => {
    vi.stubGlobal('fetch', makeFetch(heatmap));

    render(
      <TestProviders>
        <HeatmapSection />
      </TestProviders>,
    );

    await waitFor(() => expect(screen.getByLabelText('Reading heatmap')).toBeInTheDocument());

    const readingHit = within(screen.getByLabelText('Reading heatmap')).getByLabelText(
      '2026-05-09: 5 entries',
    );
    expect(readingHit.style.gridRow).toBe('6'); // Saturday (Mon=1..Sun=7)
    // jsdom normalizes hex colors to rgb in style.backgroundColor.
    expect(readingHit.style.backgroundColor).toBe('rgb(59, 130, 246)'); // #3b82f6

    const negativeHit = within(screen.getByLabelText('Fast food heatmap')).getByLabelText(
      '2026-04-01: 2 entries',
    );
    // Negative habits use the --ember design token rather than a raw red.
    expect(negativeHit.style.backgroundColor).toBe('var(--ember)');
  });

  it('shows a friendly message when no habits exist', async () => {
    vi.stubGlobal('fetch', makeFetch({ ...heatmap, habits: [] }));

    render(
      <TestProviders>
        <HeatmapSection />
      </TestProviders>,
    );

    await waitFor(() =>
      expect(screen.getByText('No habits configured yet.')).toBeInTheDocument(),
    );
  });

  describe('Archived section', () => {
    const withArchived: HeatmapMetrics = {
      ...heatmap,
      archivedHabits: [
        { habitDefinitionId: 12, days: [{ date: '2026-05-01', count: 3 }] },
        { habitDefinitionId: 13, days: [] },
      ],
    };

    function renderSection() {
      render(
        <TestProviders>
          <HeatmapSection />
        </TestProviders>,
      );
    }

    it('is not shown without Archived Habits', async () => {
      vi.stubGlobal('fetch', makeFetch(heatmap));
      renderSection();

      await screen.findByText('Reading');
      expect(screen.queryByRole('button', { name: /Archived/ })).not.toBeInTheDocument();
    });

    it('is collapsed by default and keeps Archived Habits out of the main heatmaps', async () => {
      habits = [reading, fastFood, retired, retiredBad];
      vi.stubGlobal('fetch', makeFetch(withArchived));
      renderSection();

      const toggle = await screen.findByRole('button', { name: /Archived/ });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Old rowing')).not.toBeInTheDocument();
      expect(screen.getAllByRole('grid')).toHaveLength(2);
    });

    it('expands to one 26-week heatmap per Archived Habit, empty when it has no recent days', async () => {
      habits = [reading, fastFood, retired, retiredBad];
      vi.stubGlobal('fetch', makeFetch(withArchived));
      const { default: userEvent } = await import('@testing-library/user-event');
      renderSection();

      await userEvent.setup().click(await screen.findByRole('button', { name: /Archived/ }));

      expect(screen.getByText('Old rowing')).toBeInTheDocument();
      expect(screen.getByText('3 ENTRIES')).toBeInTheDocument();
      const oldVice = screen.getByRole('grid', { name: 'Old vice heatmap' });
      expect(within(oldVice).getAllByRole('gridcell')).toHaveLength(182);
      // empty grid: no cell carries a count
      expect(within(oldVice).queryByLabelText(/: [1-9]\d* entries/)).not.toBeInTheDocument();
    });
  });

  describe('Paused section', () => {
    const running: HabitDefinition = {
      id: 14, userId: 1, name: 'Running', type: 'workout', positive: true,
      color: '#16a34a', createdAt: 'now', hasEntries: true, entryCount: 4, archived: false, paused: true,
    };
    const withPaused: HeatmapMetrics = {
      ...heatmap,
      pausedHabits: [{ habitDefinitionId: 14, days: [{ date: '2026-05-02', count: 4 }] }],
    };

    function renderSection() {
      render(
        <TestProviders>
          <HeatmapSection />
        </TestProviders>,
      );
    }

    it('is not shown without Paused Habits', async () => {
      vi.stubGlobal('fetch', makeFetch(heatmap));
      renderSection();

      await screen.findByText('Reading');
      expect(screen.queryByRole('button', { name: /Paused/ })).not.toBeInTheDocument();
    });

    it('is collapsed by default and keeps Paused Habits out of the main heatmaps', async () => {
      habits = [reading, fastFood, running];
      vi.stubGlobal('fetch', makeFetch(withPaused));
      renderSection();

      const toggle = await screen.findByRole('button', { name: /Paused/ });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Running')).not.toBeInTheDocument();
      expect(screen.getAllByRole('grid')).toHaveLength(2);
    });

    it('expands to one 26-week heatmap per Paused Habit', async () => {
      habits = [reading, fastFood, running];
      vi.stubGlobal('fetch', makeFetch(withPaused));
      const { default: userEvent } = await import('@testing-library/user-event');
      renderSection();

      await userEvent.setup().click(await screen.findByRole('button', { name: /Paused/ }));

      expect(screen.getByText('Running')).toBeInTheDocument();
      expect(screen.getByText('4 ENTRIES')).toBeInTheDocument();
      expect(within(screen.getByRole('grid', { name: 'Running heatmap' })).getAllByRole('gridcell')).toHaveLength(182);
    });
  });
});
