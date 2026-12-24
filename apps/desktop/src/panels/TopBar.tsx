import { useId, useState } from 'react';
import type { Language, Translate } from '../i18n';
import { searchContainers, slotLabel, type Selection, type TerminalSnapshot } from '../model';
import type { Theme } from '../preferences';

interface Props {
  t: Translate;
  language: Language;
  theme: Theme;
  snapshot: TerminalSnapshot | null;
  onLanguage: (language: Language) => void;
  onTheme: (theme: Theme) => void;
  onSelect: (selection: Selection) => void;
}

export function TopBar({ t, language, theme, snapshot, onLanguage, onTheme, onSelect }: Props) {
  const themeLabel = t(theme === 'light' ? 'toDark' : 'toLight');
  return (
    <header className="topbar">
      <h1 className="brand">KAIWERK</h1>
      <span className="badge" title={t('simulatedHint')}>
        {t('simulated')}
      </span>
      {snapshot && <Search t={t} snapshot={snapshot} onSelect={onSelect} />}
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
  snapshot,
  onSelect,
}: {
  t: Translate;
  snapshot: TerminalSnapshot;
  onSelect: (selection: Selection) => void;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const matches = searchContainers(snapshot, text);
  const visible = open && text.trim() !== '';

  const choose = (id: string) => {
    onSelect({ type: 'container', id });
    setText(id);
    setOpen(false);
  };

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const first = matches[0];
        if (first) choose(first.id);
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
        {matches.map((container) => (
          <button key={container.id} type="button" onClick={() => choose(container.id)}>
            <span className="number">{container.id}</span>
            <span className="muted number">{slotLabel(snapshot, container.slot)}</span>
          </button>
        ))}
        {matches.length === 0 && (
          <p className="muted" role="status">
            {t('notFound')}
          </p>
        )}
      </div>
    </form>
  );
}
