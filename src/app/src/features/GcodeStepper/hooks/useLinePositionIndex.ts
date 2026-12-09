import { useEffect, useState } from 'react';
import type { LinePositionIndex } from '../definitions';
import { buildLinePositionIndex } from '../utils/linePositionIndex';

/**
 * Walks `lines` once to learn the position and modal state at every line.
 *
 * Rebuilds whenever `lines` changes identity; callers memoize the split so it
 * only happens while their view is open. `progress` runs 0..1 while the index
 * is being built and `index` stays null until it is done.
 */
export function useLinePositionIndex(lines: string[]): {
    index: LinePositionIndex | null;
    progress: number;
} {
    const [index, setIndex] = useState<LinePositionIndex | null>(null);
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        if (lines.length === 0) {
            return;
        }

        let cancelled = false;
        setIndex(null);
        setProgress(0);

        buildLinePositionIndex(lines, {
            onProgress: (processed, count) => {
                if (!cancelled) {
                    setProgress(count > 0 ? processed / count : 1);
                }
            },
            shouldAbort: () => cancelled,
        })
            .then((built) => {
                if (!cancelled && built) {
                    setIndex(built);
                }
            })
            .catch((err) =>
                console.error('step-through line index failed', err),
            );

        return () => {
            cancelled = true;
        };
    }, [lines]);

    return { index, progress };
}
