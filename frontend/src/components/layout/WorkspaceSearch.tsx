import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { useAuth } from '@/context/AuthContext';
import { preloadRoute } from '@/lib/routePreload';
import { popoverMotion } from '@/lib/workspaceMotion';
import { workspaceLinks } from './workspaceNavigation';

export function WorkspaceSearch({ onNavigate }: { onNavigate?: (path: string) => void }) {
  const { role } = useAuth();
  const reduced = useWorkspaceReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const resultsPanel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const results = workspaceLinks(role).filter(({ label, keywords }) =>
    (label + ' ' + keywords).toLowerCase().includes(query.trim().toLowerCase()));
  const selected = Math.min(highlight, Math.max(0, results.length - 1));

  useEffect(() => {
    const openSearch = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, []);

  useEffect(() => {
    const panel = resultsPanel.current;
    const option = document.getElementById(listId + '-' + selected);
    if (!open || !panel || !option) return;
    const viewport = panel.getBoundingClientRect();
    const row = option.getBoundingClientRect();
    if (row.top < viewport.top) panel.scrollTop += row.top - viewport.top;
    if (row.bottom > viewport.bottom) panel.scrollTop += row.bottom - viewport.bottom;
  }, [open, listId, selected]);

  const goTo = (path: string) => {
    setOpen(false);
    setQuery('');
    setHighlight(0);
    input.current?.blur();
    if (onNavigate) onNavigate(path);
    else window.location.assign(path);
  };

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (results.length) setHighlight(open
        ? (selected + results.length + (event.key === 'ArrowDown' ? 1 : -1)) % results.length
        : event.key === 'ArrowDown' ? 0 : results.length - 1);
    }
    if (event.key === 'Enter' && open && results[selected]) {
      event.preventDefault();
      goTo(results[selected].to);
    }
  };

  return (
    <div className="workspace-search" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <div className="workspace-search-field">
        <input ref={input} type="search" role="combobox" aria-label="Jump to a page"
          aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list"
          aria-activedescendant={open && results.length ? listId + '-' + selected : undefined}
          placeholder="Jump to a page…" value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={event => { setQuery(event.target.value); setHighlight(0); setOpen(true); }}
          onKeyDown={handleKey} />
        <button type="button" aria-label="Open page search" onClick={() => { setOpen(true); input.current?.focus(); }}>
          <Search size={16} aria-hidden="true" />
        </button>
      </div>
      {open && <motion.div className="workspace-search-dropdown" {...popoverMotion(Boolean(reduced))}>
        <div className="workspace-search-results" ref={resultsPanel}>
          <ul role="listbox" id={listId} aria-label="Matching pages">
            {results.map(({ to, label, Icon }, index) => <li key={to} role="presentation">
              <button id={listId + '-' + index} role="option" type="button" tabIndex={-1}
                aria-selected={selected === index} onMouseDown={event => event.preventDefault()}
                onPointerEnter={() => preloadRoute(to)}
                onPointerMove={() => setHighlight(index)} onClick={() => goTo(to)}>
                <Icon size={17} aria-hidden="true" /> {label} <ArrowRight size={15} aria-hidden="true" />
              </button>
            </li>)}
          </ul>
          {!results.length && <p role="status">No matching pages.</p>}
        </div>
        {!!results.length && <div className="workspace-search-hints" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> Move</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>}
      </motion.div>}
    </div>
  );
}
