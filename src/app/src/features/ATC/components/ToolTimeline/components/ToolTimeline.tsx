import { Button } from 'app/components/Button';
import { WORKFLOW_STATE_IDLE } from 'app/constants';
import type { ToolInstance } from 'app/features/ATC/components/ToolTable.tsx';
import { ToolRemapDialog } from 'app/features/ATC/components/ToolTimeline/components/ToolRemapDialog.tsx';
import type { ToolProbeState } from 'app/features/ATC/types.ts';
import {
    getRackConfig,
    mapToolNicknamesAndStatus,
} from 'app/features/ATC/utils/ATCFunctions.ts';
import { updateToolchangeContext } from 'app/features/Helper/Wizard.tsx';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import type { RootState } from 'app/store/redux';
import cn from 'classnames';
import get from 'lodash/get';
import { ChevronDown, ChevronUp } from 'lucide-react';
import pubsub from 'pubsub-js';
import { useEffect, useRef, useState } from 'react';
import { ToolTimelineItem } from './ToolTimelineItem';
import type { ToolMapping, ToolTimelineProps } from './types';

export function ToolTimeline({
    tools,
    activeToolIndex,
    progress,
    onToggle,
    isCollapsed = false,
    mode = 'tools',
}: ToolTimelineProps) {
    const isQueue = mode === 'queue';
    const activeTool = tools[activeToolIndex];
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

    // Tool Remapping
    const [mappings, setMappings] = useState<ToolMapping>(new Map());
    const [dialogOpen, setDialogOpen] = useState(false);
    const [selectedTool, setSelectedTool] = useState<number>(
        tools[0]?.toolNumber,
    );

    // Tool Table
    const [toolTable, setToolTable] = useState<ToolInstance[]>([]);
    const toolTableData = useTypedSelector(
        (state: RootState) => state.controller.settings.toolTable,
    );
    const settings = useTypedSelector(
        (state: RootState) => state.controller.settings,
    );
    const isConnected = useTypedSelector(
        (state: RootState) => state.connection.isConnected,
    );
    const workflowState = useTypedSelector(
        (state: RootState) => state.controller.workflow.state,
    );
    const atcAvailable = get(settings, 'info.NEWOPT.ATC', '0') === '1';
    // Job queue entries are files, not tools: no tool table badges or remapping
    const allowManualBadge = !isQueue && isConnected && atcAvailable;
    const remapDisabled = workflowState !== WORKFLOW_STATE_IDLE;
    const { rackSize, toolTableSize, hasToolTable } = getRackConfig(settings);
    useEffect(() => {
        setToolTable(mapToolNicknamesAndStatus(toolTableData, rackSize));
    }, [toolTableData, rackSize]);

    useEffect(() => {
        const token = pubsub.subscribe('toolmap:updated', () => {
            setToolTable(mapToolNicknamesAndStatus(toolTableData, rackSize));
        });
        return () => {
            pubsub.unsubscribe(token);
        };
    }, [toolTableData, rackSize]);

    useEffect(() => {
        const token = pubsub.subscribe('file:load', () => {
            setMappings(new Map());
            updateToolchangeContext(new Map());
        });
        return () => {
            pubsub.unsubscribe(token);
        };
    }, []);

    const handleRemapClick = (toolNumber: number) => {
        setSelectedTool(toolNumber);
        setDialogOpen(true);
    };

    const handleConfirmRemap = (fromTool: number, toTool: number) => {
        setMappings((prev) => {
            const newMappings = new Map(prev);
            if (fromTool === toTool) {
                newMappings.delete(fromTool);
            } else {
                newMappings.set(fromTool, toTool);
            }
            updateToolchangeContext(newMappings);
            return newMappings;
        });
    };

    useEffect(() => {
        if (isCollapsed) {
            return;
        }
        const activeItem = itemRefs.current[activeToolIndex];
        if (!activeItem) {
            return;
        }
        activeItem.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
        });
    }, [activeToolIndex, isCollapsed]);

    return (
        <div
            className={cn('bg-gray-500 bg-opacity-70 rounded-xl', {
                'w-[27rem]': !isCollapsed,
            })}
        >
            <div className="shadow-xl p-0.5">
                <div
                    className={cn('flex items-center justify-between gap-3', {
                        'cursor-pointer touch-manipulation': isCollapsed,
                    })}
                    onClick={isCollapsed ? onToggle : undefined}
                >
                    <div className="flex items-center gap-2 pl-1">
                        {isCollapsed && activeTool && (
                            <>
                                <div
                                    className="h-6 w-6 rounded-md border-2 border-white shadow-sm"
                                    style={{
                                        backgroundColor: activeTool.color,
                                    }}
                                />
                                {isQueue ? (
                                    <span className="max-w-[16rem] truncate text-sm font-semibold text-gray-900 dark:text-content-primary">
                                        {activeTool.index}. {activeTool.label}
                                    </span>
                                ) : (
                                    <span className="text-sm font-semibold text-gray-900 dark:text-content-primary">
                                        T
                                        {mappings.get(activeTool.toolNumber) ??
                                            activeTool.toolNumber}
                                    </span>
                                )}
                            </>
                        )}
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggle?.();
                        }}
                        className="h-7 w-7 rounded-lg hover:bg-white/50 text-gray-900 dark:hover:bg-gray-800/50"
                    >
                        {isCollapsed ? (
                            <ChevronDown className="h-4 w-4" />
                        ) : (
                            <ChevronUp className="h-4 w-4" />
                        )}
                    </Button>
                </div>

                {!isCollapsed && (
                    <div className="mt-2 relative">
                        <div
                            ref={scrollContainerRef}
                            className="max-h-[18.5rem] overflow-y-auto overflow-x-hidden scroll-smooth no-scrollbar px-2 py-1"
                        >
                            {!isQueue && (
                                <ToolRemapDialog
                                    open={dialogOpen}
                                    onOpenChange={setDialogOpen}
                                    originalTool={selectedTool}
                                    allTools={toolTable}
                                    onConfirm={handleConfirmRemap}
                                />
                            )}
                            {tools.map((tool, index) => {
                                const isRemapped = mappings.has(
                                    tool.toolNumber,
                                );
                                const remapValue = mappings.get(
                                    tool.toolNumber,
                                );
                                const toolLookupNumber =
                                    isRemapped && remapValue !== undefined
                                        ? remapValue
                                        : tool.toolNumber;
                                const toolInfo = toolTable.find(
                                    (entry) => entry.id === toolLookupNumber,
                                );
                                const probeState: ToolProbeState =
                                    toolInfo?.status ?? 'unprobed';
                                const isManual = allowManualBadge
                                    ? (toolInfo?.isManual ??
                                      (rackSize > 0
                                          ? toolLookupNumber > rackSize
                                          : false))
                                    : false;
                                // Gated the same as canRemap/isManual: if the
                                // remap button isn't available (ATC off or
                                // disconnected), flagging a tool as needing a
                                // remap it can't perform is just noise.
                                const isOutOfRange =
                                    allowManualBadge &&
                                    hasToolTable &&
                                    toolTableSize > 0 &&
                                    toolLookupNumber > toolTableSize;
                                const itemKey = `${tool.index}-${tool.toolNumber}-${tool.startLine ?? index}`;
                                return (
                                    <div
                                        key={itemKey}
                                        ref={(el) => {
                                            itemRefs.current[index] = el;
                                        }}
                                    >
                                        <ToolTimelineItem
                                            tool={tool}
                                            isActive={index === activeToolIndex}
                                            isLast={index === tools.length - 1}
                                            progress={
                                                index === activeToolIndex
                                                    ? progress
                                                    : 0
                                            }
                                            handleRemap={() =>
                                                handleRemapClick(
                                                    tool.toolNumber,
                                                )
                                            }
                                            isRemapped={isRemapped}
                                            remapValue={remapValue}
                                            isManual={isManual}
                                            isOutOfRange={isOutOfRange}
                                            probeState={probeState}
                                            showProbeStatus={
                                                !isQueue &&
                                                hasToolTable &&
                                                atcAvailable
                                            }
                                            canRemap={allowManualBadge}
                                            remapDisabled={remapDisabled}
                                            mode={mode}
                                            nicknamePlacement={
                                                isQueue ? 'below' : 'inline'
                                            }
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
