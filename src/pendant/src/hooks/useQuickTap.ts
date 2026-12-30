import { useSyncExternalStore } from 'react';

/** Quick-tap mode: hold-to-confirm controls fire on a single tap. Session
 * only (never persisted), so every launch starts in hold mode. */
let enabled = false;
const listeners = new Set<() => void>();

export const isQuickTap = () => enabled;

export function setQuickTap(next: boolean) {
    if (enabled === next) return;
    enabled = next;
    for (const l of listeners) l();
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export function useQuickTap(): [boolean, (next: boolean) => void] {
    const value = useSyncExternalStore(subscribe, isQuickTap, isQuickTap);
    return [value, setQuickTap];
}
