import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Settings } from '../Settings';
import { apiFetch } from '@/lib/api';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const alice = { id: 1, name: 'Alice', isDefault: true, createdAt: 'now' };
const bob = { id: 2, name: 'Bob', isDefault: false, createdAt: 'now' };

function mockApi({ users = [alice, bob], gated = false } = {}) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return users;
    if (path === '/settings') return { currency: 'USD', locale: 'es' };
    if (path === '/auth/status') return { gated };
    return [];
  });
}

const renderIndex = () =>
  render(
    <TestProviders initialPath="/settings">
      <Settings />
    </TestProviders>,
  );

describe('Settings index', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('groups the active User’s own settings under their name', async () => {
    mockApi();
    renderIndex();

    expect(await screen.findByText("Alice's")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Habits & routines/ })).toHaveAttribute('href', '/settings/habits');
    expect(screen.getByRole('link', { name: /Your data/ })).toHaveAttribute('href', '/settings/data');
  });

  it('shows no per-User group before any User exists', async () => {
    mockApi({ users: [] });
    renderIndex();

    expect(await screen.findByRole('link', { name: /Users/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Habits & routines/ })).not.toBeInTheDocument();
  });

  it('lists the Users by name on the shared Users row', async () => {
    mockApi();
    renderIndex();

    expect(await screen.findByRole('link', { name: /Users.*Alice, Bob/ })).toHaveAttribute('href', '/settings/users');
  });

  it('shows the current language and currency on their row', async () => {
    mockApi();
    renderIndex();

    expect(await screen.findByRole('link', { name: /Language & currency.*Spanish · USD/ })).toHaveAttribute(
      'href',
      '/settings/preferences',
    );
  });

  it('offers the session page only on a gated instance', async () => {
    mockApi({ gated: true });
    renderIndex();

    expect(await screen.findByRole('link', { name: /Session/ })).toHaveAttribute('href', '/settings/session');
  });

  it('hides the session page on an open instance', async () => {
    mockApi({ gated: false });
    renderIndex();

    await screen.findByRole('link', { name: /Users.*Alice, Bob/ });
    expect(screen.queryByRole('link', { name: /Session/ })).not.toBeInTheDocument();
  });
});
