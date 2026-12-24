import { useCallback, useEffect, useMemo, useState } from 'react';
import { translator, type Language } from './i18n';
import { loadTerminal } from './load';
import type { Selection, TerminalSnapshot } from './model';
import { DetailPanel } from './panels/DetailPanel';
import { TopBar } from './panels/TopBar';
import { YardPanel } from './panels/YardPanel';
import { readLanguage, readTheme, saveLanguage, saveTheme, type Theme } from './preferences';
import { SceneView } from './scene/SceneView';
import type { Focus, Layers } from './scene/TerminalScene';

type LoadState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; snapshot: TerminalSnapshot };

export function App() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [language, setLanguage] = useState<Language>(readLanguage);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [layers, setLayers] = useState<Layers>({ free: true, problems: false });
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focus, setFocus] = useState<Focus>({ type: 'overview' });
  const t = useMemo(() => translator(language), [language]);

  useEffect(() => {
    let active = true;
    loadTerminal().then(
      (snapshot) => active && setLoad({ status: 'ready', snapshot }),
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

  const selectAndShow = useCallback((next: Selection) => {
    setSelection(next);
    setFocus({ type: 'selection', selection: next });
  }, []);

  const snapshot = load.status === 'ready' ? load.snapshot : null;

  return (
    <div className="app">
      <TopBar
        t={t}
        language={language}
        theme={theme}
        snapshot={snapshot}
        onLanguage={setLanguage}
        onTheme={setTheme}
        onSelect={selectAndShow}
      />
      {load.status === 'loading' && (
        <main className="message" role="status">
          {t('loading')}
        </main>
      )}
      {load.status === 'failed' && (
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
      )}
      {snapshot && (
        <div className="workspace">
          <YardPanel
            t={t}
            language={language}
            snapshot={snapshot}
            layers={layers}
            onLayers={setLayers}
            onFocus={setFocus}
          />
          <main className="stage">
            <SceneView
              t={t}
              snapshot={snapshot}
              theme={theme}
              layers={layers}
              selection={selection}
              focus={focus}
              onSelect={setSelection}
            />
            {selection && (
              <DetailPanel
                t={t}
                language={language}
                snapshot={snapshot}
                selection={selection}
                onClose={() => setSelection(null)}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
