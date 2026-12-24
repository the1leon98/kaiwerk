import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Translate } from '../i18n';
import { moveSelection, type Direction, type Selection, type TerminalSnapshot } from '../model';
import type { Theme } from '../preferences';
import { TerminalScene, type Focus, type Layers } from './TerminalScene';

interface Props {
  t: Translate;
  snapshot: TerminalSnapshot;
  theme: Theme;
  layers: Layers;
  selection: Selection | null;
  focus: Focus;
  onSelect: (selection: Selection | null) => void;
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
  const { t, snapshot, theme, layers, selection, focus, onSelect } = props;
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<TerminalScene | null>(null);
  const [failed, setFailed] = useState(false);
  const handlePick = useEffectEvent(onSelect);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let created: TerminalScene;
    try {
      created = new TerminalScene(element, snapshot, (picked) => handlePick(picked));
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
  }, [snapshot]);

  useEffect(() => scene?.setTheme(theme), [scene, theme]);
  useEffect(() => scene?.setLayers(layers), [scene, layers]);
  useEffect(() => scene?.setSelection(selection), [scene, selection]);
  useEffect(() => scene?.focusOn(focus), [scene, focus]);

  if (failed) {
    return (
      <div className="message" role="alert">
        {t('sceneFailed')}
      </div>
    );
  }
  return (
    <>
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
          onSelect(moveSelection(snapshot, selection, direction));
        }}
      />
      <p className="help">{t('sceneHelp')}</p>
    </>
  );
}
