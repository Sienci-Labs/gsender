import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Lets a controlled input place its caret after React has written a new
 * value. The caret is set synchronously once the DOM is updated, before
 * the next keystroke can arrive, so fast typing never lands in a stale spot.
 * Call the returned function in the same handler that sets the new text.
 */
export function usePendingCaret(ref: RefObject<HTMLInputElement>) {
    const pending = useRef<number | null>(null);

    useLayoutEffect(() => {
        const el = ref.current;
        if (pending.current === null || !el) {
            return;
        }
        const pos = Math.min(pending.current, el.value.length);
        pending.current = null;
        el.setSelectionRange(pos, pos);
    });

    return useCallback((position: number) => {
        pending.current = position;
    }, []);
}
