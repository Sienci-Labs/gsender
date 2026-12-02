import Button from 'app/components/Button';
import Tooltip from 'app/components/Tooltip';
import { Badge } from 'app/features/ATC/components/ui/Badge';
import { ToolStatusBadges } from 'app/features/ATC/components/ui/ToolStatusBadges.tsx';
import type { ToolProbeState } from 'app/features/ATC/types.ts';
import { lookupToolName } from 'app/features/ATC/utils/ATCFunctions.ts';
import { translateKey, useAppTranslation } from 'app/i18n';
import {
    getToolStateClasses,
    toolStateThemes,
} from 'app/features/ATC/utils/ATCiConstants.ts';
import cn from 'classnames';
import pubsub from 'pubsub-js';
import { useEffect, useState } from 'react';
import { TbSwitch3 } from 'react-icons/tb';
import type { ToolChange } from './types';

interface ToolTimelineItemProps {
    tool: ToolChange;
    isActive: boolean;
    isLast: boolean;
    progress: number;
    isRemapped: boolean;
    isManual?: boolean;
    isOutOfRange?: boolean;
    remapValue?: number;
    probeState?: ToolProbeState;
    canRemap?: boolean;
    remapDisabled?: boolean;
    showProbeStatus?: boolean;
    handleRemap?: (number) => void;
    /** 'below' puts the nickname on its own full-width line at the bottom. */
    nicknamePlacement?: 'inline' | 'below';
    /**
     * 'queue' shows a job queue file: the label is the file name and the
     * comment the recommended bit. No tool table lookups.
     */
    mode?: 'tools' | 'queue';
}

export function ToolTimelineItem({
    tool,
    isActive,
    isLast,
    handleRemap,
    isRemapped,
    isManual = false,
    isOutOfRange = false,
    remapValue,
    probeState = 'unprobed',
    canRemap = false,
    remapDisabled = false,
    showProbeStatus = true,
    nicknamePlacement = 'inline',
    mode = 'tools',
}: ToolTimelineItemProps) {
    const isQueue = mode === 'queue';
    const { t } = useAppTranslation();
    const [label, setLabel] = useState('');

    const hasNickname = label !== '-' && Boolean(label);
    const nicknameText = hasNickname ? label : tool.comment;
    const nicknameBelow = nicknamePlacement === 'below';
    const currentToolLabel = tool.label || `T${tool.toolNumber}`;
    const mappedToolLabel =
        remapValue !== undefined ? `T${remapValue}` : currentToolLabel;
    const lineRange = `${tool.startLine}${tool.endLine ? `-${tool.endLine}` : ''}`;

    useEffect(() => {
        if (isQueue) {
            setLabel('');
            return;
        }
        const toolLookup = isRemapped ? remapValue : tool.toolNumber;
        setLabel(lookupToolName(toolLookup));
    }, [tool, isRemapped, remapValue, isQueue]);

    useEffect(() => {
        if (isQueue) {
            return;
        }
        const refresh = () => {
            const toolLookup = isRemapped ? remapValue : tool.toolNumber;
            setLabel(lookupToolName(toolLookup));
        };
        // toolmap:updated fires for renames in this client; repopulate fires
        // when another client's settings (including renames) are applied.
        const tokens = [
            pubsub.subscribe('toolmap:updated', refresh),
            pubsub.subscribe('repopulate', refresh),
        ];
        return () => {
            tokens.forEach((token) => pubsub.unsubscribe(token));
        };
    }, [tool, isRemapped, remapValue, isQueue]);

    return (
        <div className="flex flex-col items-center">
            <div
                className={cn(
                    'group relative flex w-full items-center gap-3 rounded-lg px-3 py-3 transition-colors border border-l-0 overflow-hidden',
                    nicknameBelow && 'flex-wrap',
                    isActive
                        ? 'bg-gray-50/80 border-2 dark:bg-surface-raised/80'
                        : 'bg-gray-50/80 border-gray-200 dark:bg-surface-raised/80 dark:border-outline hover:bg-gray-100/80 dark:hover:bg-surface-hover/80',
                )}
                style={{
                    borderColor: isActive ? tool.color : undefined,
                    boxShadow: isActive
                        ? `0 0 18px 2px ${tool.color}44`
                        : undefined,
                }}
            >
                <div
                    className="absolute left-0 top-0 h-full w-[3px] rounded-l-lg"
                    style={{ backgroundColor: tool.color }}
                />
                {isActive && (
                    <div
                        className="pointer-events-none absolute inset-0 opacity-10"
                        style={{
                            backgroundImage: `repeating-linear-gradient(135deg, ${tool.color}, ${tool.color} 6px, transparent 6px, transparent 14px)`,
                        }}
                    />
                )}
                <div
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                    style={{ backgroundColor: tool.color }}
                >
                    {tool.index}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-h-[1.25rem]">
                        {isRemapped ? (
                            <>
                                <span className="text-xs text-gray-600 dark:text-content-muted line-through">
                                    {currentToolLabel}
                                </span>
                                <span className="font-mono text-sm font-semibold text-gray-900 dark:text-content-primary">
                                    {mappedToolLabel}
                                </span>
                            </>
                        ) : isQueue ? (
                            <span
                                className="truncate text-sm font-semibold text-gray-900 dark:text-content-primary"
                                title={currentToolLabel}
                            >
                                {currentToolLabel}
                            </span>
                        ) : (
                            <span className="font-mono text-sm font-semibold text-gray-900 dark:text-content-primary">
                                {currentToolLabel}
                            </span>
                        )}
                        {!nicknameBelow && hasNickname && (
                            <>
                                <span className="text-gray-600 dark:text-content-muted">
                                    ·
                                </span>
                                <Tooltip content={label} side="top">
                                    <span className="text-xs text-gray-600 dark:text-content-muted">
                                        {label}
                                    </span>
                                </Tooltip>
                            </>
                        )}
                        {!nicknameBelow && !hasNickname && tool.comment && (
                            <>
                                <span className="text-gray-600 dark:text-content-muted">
                                    ·
                                </span>
                                <span className="text-xs text-gray-600 dark:text-content-muted truncate">
                                    {tool.comment}
                                </span>
                            </>
                        )}
                        {nicknameBelow && (
                            <span className="ml-auto whitespace-nowrap font-mono text-xs text-gray-600 dark:text-content-muted">
                                {lineRange}
                            </span>
                        )}
                    </div>

                    {showProbeStatus && (
                        <div className="flex items-center gap-2">
                            <ToolStatusBadges
                                probeState={probeState}
                                isManual={isManual}
                                size="sm"
                                manualPosition="after"
                                className="[&>div:first-child]:min-w-[124px]"
                            />
                        </div>
                    )}
                    {isOutOfRange && (
                        <div className="flex items-center gap-2">
                            <Badge
                                className={cn(
                                    'justify-center gap-1 h-5 px-2 py-0 text-xs',
                                    getToolStateClasses('warn'),
                                )}
                                title={t('atc:timeline.item.exceedsTableSize', {
                                    tool: tool.toolNumber,
                                })}
                            >
                                <toolStateThemes.warn.icon size={14} />
                                {translateKey(toolStateThemes.warn.label)}
                            </Badge>
                        </div>
                    )}
                </div>

                <div className="flex flex-shrink-0 items-center gap-3 self-stretch">
                    {!nicknameBelow && (
                        <span className="whitespace-nowrap font-mono text-xs text-gray-600 dark:text-content-muted">
                            {lineRange}
                        </span>
                    )}
                    {canRemap && (
                        <Button
                            className="relative z-10 !h-full !w-11 self-stretch rounded-lg border border-gray-300/80 bg-gray-100 text-gray-600 hover:bg-gray-200 dark:border-outline/70 dark:bg-surface-elevated dark:text-content-secondary dark:hover:bg-surface-hover"
                            onClick={handleRemap}
                            disabled={remapDisabled}
                            size="custom"
                        >
                            <TbSwitch3 size={32} />
                        </Button>
                    )}
                </div>

                {nicknameBelow && nicknameText && (
                    <div className="basis-full pl-11 text-xs text-gray-600 dark:text-content-muted break-words">
                        {nicknameText}
                    </div>
                )}
            </div>

            {!isLast && (
                <div className="h-4 w-px bg-gray-300/50 dark:bg-outline-subtle/50" />
            )}
        </div>
    );
}
