import { useEffect, useState } from 'react';

// How far before the last running line we suggest resuming from.
export const START_FROM_LINE_OFFSET = 10;

export const getSuggestedStartLine = (lastLine: number): number =>
    Math.max(lastLine - START_FROM_LINE_OFFSET, 0);

/**
 * Remembers the last line the sender reported as running (the value shown in
 * the job progress area), so it survives the sender being rewound.
 *
 * The server rewinds the sender whenever the workflow stops, which resets
 * currentLineRunning to 0. That happens on the Stop button, but also when the
 * controller aborts the job itself (alarms such as grblHAL ALARM:14, spindle
 * at speed timeout). In the latter case nothing on the client gets a chance
 * to read the line before it is reset, so we track it continuously instead.
 *
 * Once the job has finished (finishTime set) it is reset to 1, as there is
 * nothing to recover.
 */
export const useLastRunningLine = (
    currentLineRunning: number | undefined,
    finishTime: number,
) => {
    const [lastLine, setLastLine] = useState(1);

    useEffect(() => {
        // finishTime is set once every line is acknowledged, but the estimated
        // countdown keeps advancing currentLineRunning after that; ignore it.
        if (finishTime === 0 && currentLineRunning > 0) {
            setLastLine(currentLineRunning);
        }
    }, [currentLineRunning, finishTime]);

    useEffect(() => {
        if (finishTime !== 0) {
            setLastLine(1);
        }
    }, [finishTime]);

    return [lastLine, setLastLine] as const;
};
