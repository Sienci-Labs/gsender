import { ToolTimeline } from 'app/features/ATC/components/ToolTimeline/components/ToolTimeline.tsx';
import type { ToolChange } from 'app/features/ATC/components/ToolTimeline/components/types.ts';
import type { QueueManifestEntry } from 'app/features/JobQueue/utils/queue';
import { getToolpathColor } from 'app/features/ATC/utils/ATCFunctions.ts';
import { G1_PART } from 'app/features/Visualizer/constants.ts';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import controller from 'app/lib/controller.ts';
import { getVisualizerTheme } from 'app/lib/getVisualizerTheme.ts';
import type { RootState } from 'app/store/redux';
import get from 'lodash/get';
import pubsub from 'pubsub-js';
import { useEffect, useMemo, useState } from 'react';

export function buildToolArray(toolEvents, fileLength, cuttingColor: string) {
    let count = 0;
    const toolArray: ToolChange[] = [];

    Object.entries(toolEvents).forEach(([line, value]) => {
        if (Object.hasOwn(value, 'M') && Object.hasOwn(value, 'T')) {
            const newTool: ToolChange = {};
            newTool.toolNumber = value.T;
            newTool.startLine = Number(line);
            newTool.label = `T${value.T}`;
            if (value.comment) newTool.comment = value.comment;
            // The first tool uses the theme's cutting color (acting as palette index
            // 0); the array proper starts at index 1 for the second tool onward.
            if (count === 0) {
                newTool.color = cuttingColor;
            } else {
                const legendColor = getToolpathColor(count);
                newTool.color = `#${legendColor.getHexString()}`;
            }
            newTool.index = count + 1;
            toolArray.push(newTool);

            count++;
        }
    });

    if (toolArray.length === 0) {
        return [];
    } else if (toolArray.length === 1) {
        toolArray[0].endLine = fileLength;
    } else {
        toolArray[toolArray.length - 1].endLine = fileLength;
        for (let i = toolArray.length - 2; i >= 0; i--) {
            toolArray[i].endLine = toolArray[i + 1].startLine - 1;
        }
    }

    return toolArray;
}

/**
 * Visualizer colour of the `i`th (0-based) queued file: the first file uses the
 * theme's cutting colour, later files step through the tool change palette.
 */
export function getQueueEntryColor(i: number, cuttingColor: string): string {
    return i === 0 ? cuttingColor : `#${getToolpathColor(i).getHexString()}`;
}

/** Theme cutting colour, which the first queued file is drawn in. */
export function getQueueCuttingColor(): string {
    return getVisualizerTheme().get(G1_PART) ?? '#3f85c7';
}

/** Job queue manifest → timeline rows (one per file, coloured per file). */
export function buildQueueArray(
    entries: QueueManifestEntry[],
    cuttingColor: string,
): ToolChange[] {
    return entries.map((entry, i) => ({
        index: i + 1,
        toolNumber: entry.toolNumber ?? 0,
        label: entry.name,
        comment: entry.bitLabel || undefined,
        startLine: entry.startLine,
        endLine: entry.endLine,
        color: getQueueEntryColor(i, cuttingColor),
    }));
}

/** Index of the row whose line range holds `line` (sender lines received). */
export function findActiveIndex(tools: ToolChange[], line: number): number {
    if (tools.length === 0) {
        return 0;
    }
    const found = tools.findIndex(
        (tool) => line <= (tool.endLine ?? Number.POSITIVE_INFINITY),
    );
    return found === -1 ? tools.length - 1 : found;
}

export function ToolTimelineWrapper() {
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [activeToolIndex, setActiveToolIndex] = useState(0);
    const [progress, setProgress] = useState(0);
    const [show, setShow] = useState(false);
    const [tools, setTools] = useState<ToolChange[]>([]);

    const fileLoaded = useTypedSelector(
        (state: RootState) => state.file.fileLoaded,
    );

    const linesReceived = useTypedSelector((state: RootState) => {
        return get(state, 'controller.sender.status.received', 0);
    });

    const jobQueue = useTypedSelector((state: RootState) => state.jobQueue);
    const queueTools = useMemo(() => {
        if (!jobQueue.active || jobQueue.entries.length === 0) {
            return [];
        }
        const cuttingColor = getVisualizerTheme().get(G1_PART) ?? '#3f85c7';
        return buildQueueArray(jobQueue.entries, cuttingColor);
    }, [jobQueue]);
    const isQueue = queueTools.length > 0;
    const shownTools = isQueue ? queueTools : tools;
    const isShown = isQueue || show;

    useEffect(() => {
        if (shownTools.length === 0) {
            return;
        }
        // Received jumps across several rows at once on start-from-line or
        // fast short files; pick the row holding the current line.
        setActiveToolIndex(findActiveIndex(shownTools, linesReceived));
    }, [linesReceived, shownTools]);

    useEffect(() => {
        pubsub.subscribe('file:toolchanges', (k, { toolEvents, total }) => {
            const cuttingColor = getVisualizerTheme().get(G1_PART) ?? '#3f85c7';
            const toolArray = buildToolArray(toolEvents, total, cuttingColor);

            if (toolArray.length === 0) {
                setShow(false);
                setTools([]);
                return;
            }
            setTools(toolArray);
            setActiveToolIndex(0);
            setProgress(0);
            setShow(true);
        });

        controller.addListener('job:stop', () => {
            setActiveToolIndex(0);
        });

        return () => {
            setShow(false);
            pubsub.unsubscribe('file:toolchanges');
        };
    }, []);

    useEffect(() => {
        if (!fileLoaded) {
            setShow(false);
            setTools([]);
            setActiveToolIndex(0);
        }
    }, [fileLoaded]);

    if (!isShown || shownTools.length === 0) {
        return <div></div>;
    }

    return (
        <div className="absolute top-4 left-4 z-10">
            <ToolTimeline
                // Remount when switching between tool and queue rows so remap
                // state from one never leaks into the other
                key={isQueue ? 'queue' : 'tools'}
                tools={shownTools}
                activeToolIndex={Math.min(
                    activeToolIndex,
                    shownTools.length - 1,
                )}
                progress={progress}
                isCollapsed={isCollapsed}
                onToggle={() => setIsCollapsed(!isCollapsed)}
                mode={isQueue ? 'queue' : 'tools'}
            />
        </div>
    );
}
