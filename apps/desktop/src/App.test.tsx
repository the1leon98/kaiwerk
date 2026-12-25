import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/demo.json';
import planned from '../fixtures/planned.json';
import { App } from './App';
import { loadBest, loadDay, loadUnlearned, replan } from './load';
import type { Day, DemoDay } from './model';
import type { Playback, Summary } from './playback';

vi.mock('./load');
const scene = vi.hoisted(() => ({
  props: null as null | {
    playback: Playback;
    speed: number;
    run: number;
    onTick: (summary: Summary) => void;
  },
}));
// jsdom has no WebGL. The 3D scene is covered by the Playwright tests.
vi.mock('./scene/SceneView', () => ({
  SceneView: (props: NonNullable<typeof scene.props>) => {
    scene.props = props;
    return <div data-testid="scene" />;
  },
}));

const demo = fixture as unknown as DemoDay;
const other = planned as unknown as Day;
const load = vi.mocked(loadDay);
const plan = vi.mocked(replan);
let reducedMotion = false;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('kaiwerk.language', 'de');
  reducedMotion = false;
  window.matchMedia = vi.fn(
    (query: string) => ({ matches: reducedMotion, media: query }) as MediaQueryList,
  );
  load.mockReset().mockResolvedValue(demo);
  plan.mockReset().mockResolvedValue(other);
  vi.mocked(loadBest).mockResolvedValue({ extraMoves: 7, fetched: 100, inTheWay: 3 });
  vi.mocked(loadUnlearned).mockResolvedValue({ extraMoves: 9, fetched: 100, inTheWay: 5 });
});
afterEach(cleanup);

/** Lets simulated time pass the way the scene does. */
function pass(seconds: number): Playback {
  const { props } = scene;
  if (!props) throw new Error('The scene is not shown');
  act(() => {
    props.playback.advance(seconds);
    props.onTick(props.playback.summary());
  });
  return props.playback;
}

it('always says that the data is simulated', async () => {
  render(<App />);
  expect(await screen.findByTestId('scene')).toBeTruthy();
  expect(screen.getByText('Simulierte Daten')).toBeTruthy();
});

it('switches the language and remembers it', async () => {
  const view = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Switch to English' }));
  expect(screen.getByText('Containers in the yard')).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  view.unmount();
  render(<App />);
  expect(await screen.findByText('Containers in the yard')).toBeTruthy();
});

it('starts dark, switches the appearance and remembers it', async () => {
  const view = render(<App />);
  expect(document.documentElement.dataset.theme).toBe('dark');
  fireEvent.click(await screen.findByRole('button', { name: 'Helle Darstellung' }));
  expect(document.documentElement.dataset.theme).toBe('light');
  view.unmount();
  render(<App />);
  expect(document.documentElement.dataset.theme).toBe('light');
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
  const target = demo.start.containers.find((container) => container.blockedBy === 2);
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
  expect(screen.getByText('Kein Container mit dieser Nummer im Terminal')).toBeTruthy();
});

it('lists running jobs and shows where the container goes', async () => {
  render(<App />);
  await screen.findByTestId('scene');
  const playback = pass(330);
  const move = playback.move(playback.active.at(-1) ?? -1);
  const id = playback.containers[move.container]?.id ?? '';
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${id}`) }));
  expect(screen.getByRole('heading', { name: id })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Verfolgen' })).toBeTruthy();
  expect(screen.getByTitle('Simulierte Uhrzeit').textContent).toBe('06:05');
});

it('pauses, changes the speed and starts the day again', async () => {
  render(<App />);
  await screen.findByTestId('scene');
  expect(scene.props?.speed).toBe(20);
  fireEvent.click(screen.getByRole('button', { name: '60×' }));
  expect(scene.props?.speed).toBe(60);
  fireEvent.click(screen.getByRole('button', { name: 'Anhalten' }));
  expect(scene.props?.speed).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Tag neu starten' }));
  expect(scene.props?.speed).toBe(60);
  expect(scene.props?.run).toBe(1);
});

it('waits for the user when reduced motion is wanted', async () => {
  reducedMotion = true;
  render(<App />);
  await screen.findByTestId('scene');
  expect(scene.props?.speed).toBe(0);
  expect(screen.getByRole('button', { name: 'Abspielen' })).toBeTruthy();
});

it('shows the steps of a container and whether customs is finished', async () => {
  const { cargo, stages } = demo.day;
  const cleared = stages.indexOf('cleared');
  const index = demo.start.containers.findIndex((_, container) => {
    const time = cargo[container]?.steps.find(([stage]) => stage === cleared)?.[1];
    return time !== undefined && time !== null && time > 60 && time < 3600;
  });
  const id = demo.start.containers[index]?.id ?? '';
  render(<App />);
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: id } });
  fireEvent.submit(search);
  const panel = screen.getByRole('complementary', { name: id });
  expect(panel.textContent).toMatch(/Zoll (noch offen|prüft gerade)/);
  pass(3600);
  expect(panel.textContent).toContain('Zoll fertig');
});

it('shows the figures of an area', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Zoll' }));
  expect(screen.getByRole('region', { name: 'Zoll' }).textContent).toContain('Heute geröntgt');
  fireEvent.click(screen.getByRole('button', { name: 'Lagerhaus' }));
  expect(screen.queryByRole('region', { name: 'Zoll' })).toBeNull();
  expect(screen.getByRole('region', { name: 'Lagerhaus' }).textContent).toContain('Paletten');
});

/** Opens the panel of the planner at 06:05. */
async function openPlanner() {
  render(<App />);
  await screen.findByTestId('scene');
  const playback = pass(300);
  fireEvent.click(screen.getByRole('button', { name: 'Planung' }));
  return { playback, panel: screen.getByRole('region', { name: 'Planung' }) };
}

it('explains its suggestions and plans the day again when they are accepted', async () => {
  const { playback, panel } = await openPlanner();
  expect(panel.textContent).toMatch(/erst \d+ Std\. nach ihm|noch nichts darunter/);
  expect(panel.textContent).toMatch(/Risiko für Umstapeln: \d+\s%/);
  fireEvent.click(screen.getByRole('button', { name: 'Alle bestätigen' }));
  expect(panel.textContent).toContain('Der Tag wird neu geplant');
  expect(await screen.findByRole('button', { name: 'Wieder einzeln entscheiden' })).toBeTruthy();
  await vi.waitFor(() => expect(playback.demo.day).toBe(other));
  expect(plan).toHaveBeenCalledWith([{ from: 900, container: null, accept: true }]);
  expect(playback.time).toBe(300);
  expect(panel.textContent).toContain('Alle weiteren Vorschläge gelten als bestätigt');
  // Back to the start and to the first plan.
  fireEvent.click(screen.getByRole('button', { name: /Entscheidungen löschen/ }));
  expect(playback.demo.day).toBe(demo.day);
  expect(scene.props?.run).toBe(1);
});

it('shows what was learned about pickups and what it helps', async () => {
  const { panel } = await openPlanner();
  fireEvent.click(screen.getByRole('button', { name: 'Abholzeiten' }));
  const { quality } = demo.knowledge;
  expect(panel.textContent).toContain(`Gelernt${Math.round(quality.error)} Std.`);
  expect(panel.textContent).toContain('Kaffee');
  await vi.waitFor(() => expect(panel.querySelector('tbody')?.textContent).toContain('97'));
});

it('gives a forecast with reasons for a container that a truck will fetch', async () => {
  const index = demo.start.containers.findIndex(({ typicalHours }) => typicalHours !== null);
  const id = demo.start.containers[index]?.id ?? '';
  render(<App />);
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: id } });
  fireEvent.submit(search);
  const { textContent } = screen.getByRole('complementary', { name: id });
  expect(textContent).toMatch(/Voraussichtliche AbholungIn etwa \d+ (Std\.|Tagen)/);
  expect(textContent).toMatch(/In 8 von 10 Fällen in \d+ bis \d+ Std\./);
  expect(textContent).toMatch(/Empfänger \d+/);
  expect(textContent).not.toContain('Lkw, in');
});

it('settles a rejected suggestion without a new plan', async () => {
  const { panel } = await openPlanner();
  const id = panel.querySelector('.where .number')?.textContent ?? '';
  const [first] = screen.getAllByRole('button', { name: 'Ablehnen' });
  if (first) fireEvent.click(first);
  expect(panel.textContent).not.toContain(id);
  expect(plan).not.toHaveBeenCalled();
});

it('keeps the plan when a new one fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  plan.mockRejectedValue(new Error('broken'));
  const { playback, panel } = await openPlanner();
  fireEvent.click(screen.getByRole('button', { name: 'Alle bestätigen' }));
  await vi.waitFor(() => expect(panel.textContent).toContain('konnte nicht berechnet werden'));
  expect(screen.getByRole('button', { name: 'Alle bestätigen' })).toBeTruthy();
  playback.advance(3000);
  expect(playback.time).toBe(3300);
});
