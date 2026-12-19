import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'motion/react';

const storageKey = 'alloca.reduce-motion';
const changeEvent = 'alloca:motion-preference';
let fallback = false;

function readPreference() {
  try {
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

export function setWorkspaceMotionPreference(reduced: boolean) {
  fallback = reduced;
  try {
    window.localStorage.setItem(storageKey, String(reduced));
  } catch {
    // The preference still applies in this tab when browser storage is blocked.
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function useWorkspaceMotionPreference() {
  return useSyncExternalStore(subscribe, readPreference, () => false);
}

export function useWorkspaceReducedMotion() {
  const system = useReducedMotion();
  const preference = useWorkspaceMotionPreference();
  return Boolean(system || preference);
}
