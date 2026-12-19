import { useEffect, useState } from 'react';

export type WorkspaceTheme = 'system' | 'light' | 'dark';
const themeKey = 'alloca-theme';

function parseTheme(value: string | null | undefined): WorkspaceTheme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function applyTheme(theme: WorkspaceTheme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'system' ? '' : theme;
}

export function initializeWorkspaceTheme() {
  try { applyTheme(parseTheme(localStorage.getItem(themeKey))); } catch { /* Use the system theme. */ }
  window.addEventListener('storage', event => {
    if (event.key === themeKey || event.key === null) applyTheme(parseTheme(event.newValue));
  });
}

export function useWorkspaceTheme() {
  const [theme, setTheme] = useState(() => parseTheme(document.documentElement.dataset.theme));

  useEffect(() => {
    const syncTheme = (event: StorageEvent) => {
      if (event.key !== themeKey && event.key !== null) return;
      const next = parseTheme(event.newValue);
      applyTheme(next);
      setTheme(next);
    };
    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);

  function selectTheme(next: WorkspaceTheme) {
    applyTheme(next);
    setTheme(next);
    try { localStorage.setItem(themeKey, next); } catch { /* The current tab still honors the choice. */ }
  }

  return [theme, selectTheme] as const;
}
