import { useTypedSelector } from 'app/hooks/useTypedSelector';
import pubsub from 'pubsub-js';
import { useEffect, useRef, useState } from 'react';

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
 *
 * Shared by the desktop JobControl and the pendant's File tab. The caller must
 * stay mounted while a job runs, or there is nothing tracking the line.
 */
export const useLastRunningLine = (): number => {
    const currentLineRunning = useTypedSelector(
        (state) => state.controller.sender.status?.currentLineRunning ?? 0,
    );
    const finishTime = useTypedSelector(
        (state) => state.controller.sender.status?.finishTime ?? 0,
    );
    const [lastLine, setLastLine] = useState(1);

    const currentLineRef = useRef(currentLineRunning);
    currentLineRef.current = currentLineRunning;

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

    useEffect(() => {
        const tokens = [
            // Published by ControlButton. finishTime is set when every line is
            // acknowledged, but the machine can still be working through its
            // buffer; stopping then leaves a line worth recovering.
            pubsub.subscribe('job:stopRequested', () => {
                // Already rewound (0): keep the line tracked so far.
                if (currentLineRef.current > 0) {
                    setLastLine(currentLineRef.current);
                }
            }),
            pubsub.subscribe(
                'disconnect:recovery',
                (_msg: string, data: { currentLineRunning?: number }) => {
                    if (data?.currentLineRunning) {
                        setLastLine(data.currentLineRunning);
                    }
                },
            ),
        ];
        return () => {
            tokens.forEach((token) => {
                pubsub.unsubscribe(token);
            });
        };
    }, []);

    return lastLine;
};
