import { useCallback, useEffect, useMemo, useState } from 'react';
import { translator, type Language } from './i18n';
import type { Area } from './journey';
import { loadDay } from './load';
import type { Selection, Suggestion } from './model';
import { AreaPanel } from './panels/AreaPanel';
import { BlockBar } from './panels/BlockBar';
import { DetailPanel } from './panels/DetailPanel';
import { JourneyPanel } from './panels/JourneyPanel';
import { PlayBar, SPEEDS } from './panels/PlayBar';
import { PlannerPanel } from './panels/PlannerPanel';
import { StatusPanel } from './panels/StatusPanel';
import { TopBar } from './panels/TopBar';
import { Playback, type Summary, type Translation } from './playback';
import { readLanguage, readTheme, saveLanguage, saveTheme, type Theme } from './preferences';
import { SceneView } from './scene/SceneView';
import type { Focus, Layers } from './scene/TerminalScene';
import { usePlanner } from './usePlanner';

type LoadState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; playback: Playback };

export function App() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [language, setLanguage] = useState<Language>(readLanguage);
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    let active = true;
    loadDay().then(
      (demo) => active && setLoad({ status: 'ready', playback: new Playback(demo) }),
      (error: unknown) => active && setLoad({ status: 'failed', message: String(error) }),
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    document.documentElement.lang = language;
    saveLanguage(language);
  }, [language]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  const t = useMemo(() => translator(language), [language]);
  if (load.status === 'ready') {
    return (
      <Harbor
        playback={load.playback}
        language={language}
        theme={theme}
        onLanguage={setLanguage}
        onTheme={setTheme}
      />
    );
  }
  if (load.status === 'loading') {
    return (
      <main className="message" role="status">
        {t('loading')}
      </main>
    );
  }
  return (
    <main className="message" role="alert">
      <p>{t('loadFailed')}</p>
      <p className="muted">{load.message}</p>
      <button
        type="button"
        className="button"
        onClick={() => {
          setLoad({ status: 'loading' });
          setAttempt(attempt + 1);
        }}
      >
        {t('retry')}
      </button>
    </main>
  );
}

interface HarborProps {
  playback: Playback;
  language: Language;
  theme: Theme;
  onLanguage: (language: Language) => void;
  onTheme: (theme: Theme) => void;
}

function Harbor({ playback, language, theme, onLanguage, onTheme }: HarborProps) {
  const t = useMemo(() => translator(language), [language]);
  const [summary, setSummary] = useState<Summary>(() => playback.summary());
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [speed, setSpeed] = useState<number>(SPEEDS[1]);
  const [run, setRun] = useState(0);
  const [layers, setLayers] = useState<Layers>({ free: false, problems: false });
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focus, setFocus] = useState<Focus>({ type: 'overview' });

  const [planning, setPlanning] = useState(false);
  const [proposal, setProposal] = useState<Suggestion | null>(null);
  const handleReplaced = useCallback(
    (translate: Translation) => {
      setSelection((before) => before && translate(before));
      setProposal(null);
      setSummary(playback.summary());
    },
    [playback],
  );
  const planner = usePlanner(playback, handleReplaced);

  const selectAndShow = useCallback((next: Selection) => {
    setSelection(next);
    setFocus({ type: 'selection', selection: next });
  }, []);

  return (
    <div className="app">
      <SceneView
        t={t}
        playback={playback}
        theme={theme}
        layers={layers}
        speed={playing ? speed : 0}
        run={run}
        selection={selection}
        focus={focus}
        proposal={planning ? proposal : null}
        planning={planning}
        onSelect={setSelection}
        onShow={selectAndShow}
        onArea={(type) => {
          setSelection(null);
          setFocus({ type, building: true });
        }}
        onTick={setSummary}
      />
      <TopBar
        t={t}
        language={language}
        theme={theme}
        playback={playback}
        focus={focus}
        planning={planning}
        onFocus={setFocus}
        onPlanning={setPlanning}
        onLanguage={onLanguage}
        onTheme={onTheme}
        onSelect={selectAndShow}
      />
      {selection?.type === 'container' ? (
        <JourneyPanel
          t={t}
          language={language}
          playback={playback}
          summary={summary}
          container={selection.index}
          onFollow={() => selectAndShow({ ...selection })}
          onClose={() => setSelection(null)}
        />
      ) : (
        <StatusPanel
          t={t}
          language={language}
          playback={playback}
          summary={summary}
          layers={layers}
          selection={selection}
          onLayers={setLayers}
          onSelect={selectAndShow}
        />
      )}
      <BlockBar
        t={t}
        language={language}
        playback={playback}
        summary={summary}
        focus={focus}
        onFocus={setFocus}
      />
      {selection && selection.type !== 'container' && (
        <DetailPanel
          t={t}
          language={language}
          playback={playback}
          summary={summary}
          selection={selection}
          onClose={() => setSelection(null)}
          onContainer={(index) => selectAndShow({ type: 'container', index })}
        />
      )}
      {planning && (!selection || selection.type === 'container') && (
        <PlannerPanel
          t={t}
          language={language}
          playback={playback}
          decisions={planner.decisions}
          plans={planner.plans}
          state={planner.state}
          shown={proposal}
          onDecide={planner.decide}
          onShow={(suggestion) => {
            setProposal(suggestion);
            setSelection(null);
            setFocus({ type: 'suggestion', suggestion });
          }}
          onForget={() => {
            planner.forget();
            setSelection(null);
            setRun(run + 1);
          }}
          onClose={() => setPlanning(false)}
        />
      )}
      {!planning &&
        (!selection || selection.type === 'container') &&
        isArea(focus.type) &&
        !('building' in focus && focus.building) && (
          <AreaPanel
            t={t}
            language={language}
            playback={playback}
            summary={summary}
            area={focus.type}
          />
        )}
      <PlayBar
        t={t}
        summary={summary}
        playing={playing}
        speed={speed}
        onPlaying={setPlaying}
        onSpeed={setSpeed}
        onRestart={() => {
          setSelection(null);
          setRun(run + 1);
          setPlaying(true);
        }}
      />
    </div>
  );
}

/** Areas with their own panel. The other views show the whole port, a block or a selection. */
function isArea(type: Focus['type']): type is Exclude<Area, 'overview' | 'top'> {
  return !['overview', 'top', 'block', 'selection', 'suggestion'].includes(type);
}
