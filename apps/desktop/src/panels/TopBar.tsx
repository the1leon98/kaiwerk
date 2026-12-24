import { useId, useState } from 'react';
import type { Language, Translate } from '../i18n';
import { AREAS } from '../journey';
import { slotLabel, type Selection } from '../model';
import type { Playback } from '../playback';
import type { Theme } from '../preferences';
import type { Focus } from '../scene/TerminalScene';
import { searchContainers, yardSlot } from '../selection';

interface Props {
  t: Translate;
  language: Language;
  theme: Theme;
  playback: Playback;
  focus: Focus;
  planning: boolean;
  onFocus: (focus: Focus) => void;
  onPlanning: (open: boolean) => void;
  onLanguage: (language: Language) => void;
  onTheme: (theme: Theme) => void;
  onSelect: (selection: Selection) => void;
}

export function TopBar(props: Props) {
  const { t, language, theme, playback, focus, onFocus, onLanguage, onTheme, onSelect } = props;
  const { planning, onPlanning } = props;
  const themeLabel = t(theme === 'light' ? 'toDark' : 'toLight');
  return (
    <header className="topbar">
      <h1 className="brand">KAIWERK</h1>
      <span className="badge" title={t('simulatedHint')}>
        {t('simulated')}
      </span>
      <nav className="pill areas" aria-label={t('view')}>
        {AREAS.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={focus.type === type}
            onClick={() => onFocus({ type })}
          >
            {t(`area${type}`)}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className="button planning"
        aria-pressed={planning}
        title={t('planningHint')}
        onClick={() => onPlanning(!planning)}
      >
        {t('planning')}
      </button>
      <Search t={t} playback={playback} onSelect={onSelect} />
      <button
        type="button"
        className="button"
        title={t('otherLanguage')}
        aria-label={t('otherLanguage')}
        onClick={() => onLanguage(language === 'de' ? 'en' : 'de')}
      >
        {language === 'de' ? 'EN' : 'DE'}
      </button>
      <button
        type="button"
        className="button icon"
        title={themeLabel}
        aria-label={themeLabel}
        onClick={() => onTheme(theme === 'light' ? 'dark' : 'light')}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor" />
        </svg>
      </button>
    </header>
  );
}

function Search({
  t,
  playback,
  onSelect,
}: {
  t: Translate;
  playback: Playback;
  onSelect: (selection: Selection) => void;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const visible = open && text.trim() !== '';
  const matches = visible ? searchContainers(playback, text) : [];

  const choose = (index: number) => {
    onSelect({ type: 'container', index });
    setText(playback.containers[index]?.id ?? '');
    setOpen(false);
  };

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const first = searchContainers(playback, text)[0];
        if (first !== undefined) choose(first);
        else setOpen(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      <input
        type="search"
        value={text}
        placeholder={t('search')}
        aria-label={t('search')}
        aria-controls={listId}
        aria-expanded={visible}
        autoComplete="off"
        spellCheck={false}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
      />
      <div id={listId} className="results" hidden={!visible}>
        {matches.map((index) => {
          const slot = yardSlot(playback, index);
          return (
            <button key={index} type="button" onClick={() => choose(index)}>
              <span className="number">{playback.containers[index]?.id}</span>
              <span className="muted number">
                {slot && slotLabel(playback.demo.start.layout, slot)}
              </span>
            </button>
          );
        })}
        {matches.length === 0 && (
          <p className="muted" role="status">
            {t('notFound')}
          </p>
        )}
      </div>
    </form>
  );
}
