import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/demo.json';
import { App } from './App';
import { loadTerminal } from './load';
import type { TerminalSnapshot } from './model';

vi.mock('./load');
// jsdom has no WebGL. The 3D scene is covered by the Playwright tests.
vi.mock('./scene/SceneView', () => ({ SceneView: () => <div data-testid="scene" /> }));

const demo = fixture as TerminalSnapshot;
const load = vi.mocked(loadTerminal);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('kaiwerk.language', 'de');
  localStorage.setItem('kaiwerk.theme', 'light');
  load.mockReset().mockResolvedValue(demo);
});
afterEach(cleanup);

it('always says that the data is simulated', async () => {
  render(<App />);
  expect(await screen.findByTestId('scene')).toBeTruthy();
  expect(screen.getByText('Simulierte Daten')).toBeTruthy();
});

it('switches the language and remembers it', async () => {
  const view = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Switch to English' }));
  expect(await screen.findByText('Occupancy')).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  view.unmount();
  render(<App />);
  expect(await screen.findByText('Occupancy')).toBeTruthy();
});

it('switches the appearance and remembers it', async () => {
  const view = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Dunkle Darstellung' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  view.unmount();
  render(<App />);
  expect(document.documentElement.dataset.theme).toBe('dark');
  await screen.findByTestId('scene');
});

it('explains a loading error and can try again', async () => {
  load.mockRejectedValueOnce(new Error('broken data'));
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('broken data');
  fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
  expect(await screen.findByTestId('scene')).toBeTruthy();
});

it('finds a container and shows its details', async () => {
  const target = demo.containers.find((container) => container.blockedBy === 2);
  if (!target) throw new Error('The demo needs a container with two blockers');
  render(<App />);
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: target.id } });
  fireEvent.submit(search);
  expect(screen.getByRole('heading', { name: target.id })).toBeTruthy();
  expect(screen.getByText(/^2 Container darüber/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Auswahl aufheben' }));
  expect(screen.queryByRole('heading', { name: target.id })).toBeNull();
});

it('says when a number does not exist', async () => {
  render(<App />);
  const search = await screen.findByRole('searchbox');
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: 'ABCD9999999' } });
  expect(screen.getByText('Kein Container mit dieser Nummer')).toBeTruthy();
});
