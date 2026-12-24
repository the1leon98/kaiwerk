import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Translate } from '../i18n';
import type { Area } from '../journey';
import type { Selection, Suggestion } from '../model';
import type { Playback, Summary } from '../playback';
import type { Theme } from '../preferences';
import { moveSelection, type Direction } from '../selection';
import { TerminalScene, type Focus, type Layers } from './TerminalScene';

interface Props {
  t: Translate;
  playback: Playback;
  theme: Theme;
  layers: Layers;
  speed: number;
  /** Changes when the day should start again. */
  run: number;
  selection: Selection | null;
  focus: Focus;
  proposal: Suggestion | null;
  planning: boolean;
  onSelect: (selection: Selection | null) => void;
  /** The selection was changed with the keyboard, so the view has to follow. */
  onShow: (selection: Selection) => void;
  onArea: (area: Area) => void;
  onTick: (summary: Summary) => void;
}

declare global {
  interface Window {
    /** Only set during development, used by the interface tests. */
    kaiwerkScene?: TerminalScene;
  }
}

const KEYS: Partial<Record<string, Direction>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'back',
  ArrowDown: 'forward',
  PageUp: 'up',
  PageDown: 'down',
};

export function SceneView(props: Props) {
  const { t, playback, theme, layers, speed, run, selection, focus, proposal, planning } = props;
  const { onSelect, onShow, onArea, onTick } = props;
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<TerminalScene | null>(null);
  const [failed, setFailed] = useState(false);
  const handlePick = useEffectEvent(onSelect);
  const handleArea = useEffectEvent(onArea);
  const handleTick = useEffectEvent(onTick);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let created: TerminalScene;
    try {
      created = new TerminalScene(element, playback, {
        onPick: (picked) => handlePick(picked),
        onArea: (area) => handleArea(area),
        onTick: (summary) => handleTick(summary),
      });
    } catch (error) {
      console.error(error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- WebGL can only be probed here
      setFailed(true);
      return;
    }
    setScene(created);
    if (import.meta.env.DEV) window.kaiwerkScene = created;
    return () => {
      created.dispose();
      setScene(null);
    };
  }, [playback]);

  useEffect(() => scene?.setTheme(theme), [scene, theme]);
  useEffect(() => scene?.setLayers(layers), [scene, layers]);
  useEffect(() => scene?.setSpeed(speed), [scene, speed]);
  useEffect(() => scene?.setTexts((area) => t(`area${area}`)), [scene, t]);
  useEffect(() => scene?.setSelection(selection), [scene, selection]);
  useEffect(() => scene?.focusOn(focus), [scene, focus]);
  useEffect(() => scene?.setProposal(proposal), [scene, proposal]);
  useEffect(() => scene?.setPlanning(planning), [scene, planning]);
  useEffect(() => {
    if (run > 0) scene?.restart();
  }, [scene, run]);

  if (failed) {
    return (
      <div className="message" role="alert">
        {t('sceneFailed')}
      </div>
    );
  }
  return (
    <div
      ref={host}
      className="scene"
      role="application"
      aria-label={t('sceneLabel')}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onSelect(null);
        const direction = KEYS[event.key];
        if (!direction) return;
        event.preventDefault();
        const next = moveSelection(playback, selection, direction);
        if (next) onShow(next);
      }}
    />
  );
}
