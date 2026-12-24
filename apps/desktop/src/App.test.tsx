import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/demo.json';
import { App } from './App';
import { loadDay } from './load';
import type { DemoDay } from './model';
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
const load = vi.mocked(loadDay);
let reducedMotion = false;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('kaiwerk.language', 'de');
  reducedMotion = false;
  window.matchMedia = vi.fn(
    (query: string) => ({ matches: reducedMotion, media: query }) as MediaQueryList,
  );
  load.mockReset().mockResolvedValue(demo);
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
