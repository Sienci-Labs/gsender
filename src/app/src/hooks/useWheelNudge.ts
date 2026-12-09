import { type RefObject, useEffect, useRef } from 'react';

// Calls onNudge(1) or onNudge(-1) when the mouse wheel turns over the
// focused input, like a number input does. onNudge returns false to let
// the page scroll as usual (e.g. while a formula is being typed).
// Registered natively because React's wheel handlers can't preventDefault.
export function useWheelNudge(
    ref: RefObject<HTMLInputElement>,
    onNudge: (direction: 1 | -1) => boolean,
) {
    const latest = useRef(onNudge);
    latest.current = onNudge;

    useEffect(() => {
        const input = ref.current;
        if (!input) {
            return undefined;
        }
        const onWheel = (e: WheelEvent) => {
            if (document.activeElement !== input || e.deltaY === 0) {
                return;
            }
            if (latest.current(e.deltaY < 0 ? 1 : -1)) {
                e.preventDefault();
            }
        };
        input.addEventListener('wheel', onWheel, { passive: false });
        return () => input.removeEventListener('wheel', onWheel);
    }, [ref]);
}
