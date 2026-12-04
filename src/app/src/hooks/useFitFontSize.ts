import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Shrinks an input's font size so its text fits inside the field instead of
 * overflowing it. Returns the font size (px) to apply; it stays at maxPx
 * while the text fits and never goes below minPx.
 */
export function useFitFontSize(
    ref: RefObject<HTMLInputElement>,
    text: string,
    maxPx: number,
    minPx: number,
): number {
    const [fontSize, setFontSize] = useState(maxPx);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) {
            return;
        }
        const previous = el.style.fontSize;
        // Measure at full size
        el.style.fontSize = `${maxPx}px`;
        const style = window.getComputedStyle(el);
        const padding =
            (Number.parseFloat(style.paddingLeft) || 0) +
            (Number.parseFloat(style.paddingRight) || 0);
        const available = el.clientWidth - padding;
        const needed = el.scrollWidth - padding;
        el.style.fontSize = previous;

        let next = maxPx;
        if (available > 0 && needed > available) {
            // Text width scales linearly with font size; floor to 0.5px
            next = Math.max(
                minPx,
                Math.floor(((maxPx * available) / needed) * 2) / 2,
            );
        }
        setFontSize(next);
    }, [ref, text, maxPx, minPx]);

    return fontSize;
}
