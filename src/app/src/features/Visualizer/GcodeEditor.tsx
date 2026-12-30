/** biome-ignore-all lint/a11y/noStaticElementInteractions: <> */
/** biome-ignore-all lint/a11y/useKeyWithClickEvents: <> */
/** biome-ignore-all lint/correctness/useExhaustiveDependencies: <> */
import { Button } from 'app/components/Button';
import { Input } from 'app/components/shadcn/Input';
import {
    VISUALIZER_PRIMARY,
    WORKFLOW_STATE_PAUSED,
    WORKFLOW_STATE_RUNNING,
} from 'app/constants';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { i18n, useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import { copyToClipboard } from 'app/lib/copyToClipboard';
import { uploadGcodeFileToServer } from 'app/lib/fileupload';
import { toast } from 'app/lib/toaster';
import { cn } from 'app/lib/utils';
import type { RootState } from 'app/store/redux';
import { store as reduxStore } from 'app/store/redux';
import { updateFileContent } from 'app/store/redux/slices/fileInfo.slice';
import {
    ArrowUp,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronUp,
    Copy,
    CopyCheck,
    RotateCcw,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { PiMouseScroll } from 'react-icons/pi';
import { VscDebugStart } from 'react-icons/vsc';
import SyntaxHighlighter from 'react-syntax-highlighter';
import {
    a11yDark,
    a11yLight,
} from 'react-syntax-highlighter/dist/esm/styles/hljs';

type LineStatus = 'processed' | 'current' | 'upcoming' | 'none';

interface GcodeEditorLineProps {
    line: string;
    index: number;
    isSelected: boolean;
    isMatch: boolean;
    isCurrentMatch: boolean;
    lineStatus: LineStatus;
    isEditing: boolean;
    isJobRunning: boolean;
    isScrolling: boolean;
    enableDarkMode: boolean;
    lineInputsRef: React.MutableRefObject<Map<number, HTMLInputElement>>;
    handleCheckboxClick: (index: number, e: React.MouseEvent) => void;
    handleLineChange: (index: number, value: string) => void;
    setEditingLineIndex: React.Dispatch<React.SetStateAction<number | null>>;
}

const GcodeEditorLine = React.memo(
    ({
        line,
        index,
        isSelected,
        isMatch,
        isCurrentMatch,
        lineStatus,
        isEditing,
        isJobRunning,
        isScrolling,
        enableDarkMode,
        lineInputsRef,
        handleCheckboxClick,
        handleLineChange,
        setEditingLineIndex,
    }: GcodeEditorLineProps) => {
        const { t } = useAppTranslation();
        const getLineStatusClass = () => {
            if (!isJobRunning) return '';
            switch (lineStatus) {
                case 'processed':
                    return 'bg-green-50 dark:bg-green-900/20 border-l-2 border-green-500';
                case 'current':
                    return 'bg-yellow-100 dark:bg-yellow-900/30 border-l-4 border-yellow-500 animate-pulse';
                case 'upcoming':
                    return 'bg-blue-50 dark:bg-blue-900/10 border-l-2 border-blue-300';
                default:
                    return '';
            }
        };

        const getLineClassName = () => {
            if (isCurrentMatch)
                return 'bg-yellow-200 dark:bg-yellow-900/40 ring-2 ring-yellow-500';
            if (isMatch) return 'bg-yellow-50 dark:bg-yellow-900/20';
            if (isSelected) return 'bg-blue-100 dark:bg-blue-900/30';
            if (lineStatus !== 'none') return getLineStatusClass();
            if (index % 2 === 0) return 'bg-gray-200 dark:bg-surface-elevated';
            return 'hover:bg-gray-100 dark:hover:bg-surface-hover';
        };

        const getInnerLineClassName = () => {
            if (isSelected)
                return 'text-blue-700 dark:text-blue-300 font-medium';
            if (lineStatus === 'current')
                return 'text-yellow-900 dark:text-yellow-100 font-medium';
            if (lineStatus === 'processed')
                return 'text-green-700 dark:text-green-300';
            return 'text-muted-foreground';
        };

        const getInputClassName = () => {
            if (isSelected) return 'text-blue-900 dark:text-blue-100';
            if (lineStatus === 'current')
                return 'text-yellow-900 dark:text-yellow-100 font-medium';
            if (lineStatus === 'processed')
                return 'text-green-900 dark:text-green-100';
            return 'dark:text-content-primary';
        };

        return (
            <div
                style={{
                    position: 'absolute',
                    top: index * LINE_HEIGHT,
                    left: 0,
                    right: 0,
                    height: LINE_HEIGHT,
                }}
                className={cn(
                    'flex items-center py-1 px-2 group',
                    getLineClassName(),
                    {
                        'cursor-not-allowed': isJobRunning,
                    },
                )}
            >
                <div
                    className={`flex items-center justify-center w-6 h-6 mr-3 rounded transition-colors flex-shrink-0 ${
                        isJobRunning
                            ? 'cursor-not-allowed opacity-50'
                            : 'cursor-pointer'
                    }`}
                    onClick={(e) => handleCheckboxClick(index, e)}
                    title={
                        isJobRunning
                            ? t('workspace:visualizer.editor.editingDisabled')
                            : t('workspace:visualizer.editor.toggleSelection')
                    }
                    onMouseEnter={(e) => {
                        if (!isSelected)
                            e.currentTarget.classList.add(
                                'bg-gray-300',
                                'dark:bg-surface-hover',
                            );
                    }}
                    onMouseLeave={(e) => {
                        e.currentTarget.classList.remove(
                            'bg-gray-300',
                            'dark:bg-surface-hover',
                        );
                    }}
                >
                    {isSelected ? (
                        <div className="w-5 h-5 bg-blue-500 rounded flex items-center justify-center">
                            <Check className="w-3 h-3 text-white" />
                        </div>
                    ) : (
                        <div className="w-5 h-5 border-2 border-gray-400 dark:border-outline rounded hover:border-blue-500" />
                    )}
                </div>
                <span
                    className={cn(
                        'dark:text-content-primary mr-4 min-w-10 text-right select-none',
                        getInnerLineClassName(),
                    )}
                >
                    {index + 1}
                    {lineStatus === 'current' && (
                        <span className="ml-1 text-xs">▶</span>
                    )}
                </span>
                <div className="flex-1 min-w-0">
                    {isEditing ? (
                        <input
                            ref={(el) => {
                                if (el) {
                                    lineInputsRef.current.set(index, el);
                                    el.focus();
                                } else {
                                    lineInputsRef.current.delete(index);
                                }
                            }}
                            type="text"
                            value={line}
                            onChange={(e) =>
                                handleLineChange(index, e.target.value)
                            }
                            onBlur={() => setEditingLineIndex(null)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape')
                                    setEditingLineIndex(null);
                            }}
                            className={cn(
                                'w-full bg-transparent border-none outline-none focus:outline-none focus:ring-2 focus:ring-blue-400 rounded px-1',
                                getInputClassName(),
                            )}
                        />
                    ) : (
                        <div
                            onClick={(e) => {
                                if (!isJobRunning) {
                                    e.stopPropagation();
                                    setEditingLineIndex(index);
                                }
                            }}
                            onDoubleClick={(e) => {
                                if (!isJobRunning) {
                                    e.stopPropagation();
                                    setEditingLineIndex(index);
                                }
                            }}
                            className={cn('cursor-text px-1', {
                                'cursor-not-allowed': isJobRunning,
                            })}
                        >
                            {isScrolling || isJobRunning ? (
                                <span
                                    className={cn(
                                        'truncate',
                                        getInputClassName(),
                                    )}
                                >
                                    {line || ' '}
                                </span>
                            ) : (
                                <SyntaxHighlighter
                                    language="gcode"
                                    style={
                                        enableDarkMode ? a11yDark : a11yLight
                                    }
                                    customStyle={SYNTAX_CUSTOM_STYLE}
                                    PreTag="span"
                                    CodeTag="span"
                                >
                                    {line || ' '}
                                </SyntaxHighlighter>
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    },
);

type GcodeEditorProps = {
    onClose: () => void;
};

const LINE_HEIGHT = 32;
const OVERSCAN = 20;
const SMOOTH_SCROLL_THRESHOLD = 100;

const SYNTAX_CUSTOM_STYLE = {
    background: 'transparent',
    padding: 0,
    margin: 0,
    fontSize: 'inherit',
    lineHeight: 'inherit',
    // The hljs themes' base style is `display: block; overflow-x: auto`, which
    // gives every long line its own horizontal scrollbar. Going back to inline
    // lets the row clip the overflow instead.
    display: 'inline',
    overflowX: 'hidden',
} as const;

const GcodeEditor = ({ onClose }: GcodeEditorProps) => {
    const { t } = useAppTranslation();
    const { content, name } = useTypedSelector((state) => state.file);
    const workflowState = useTypedSelector(
        (state: RootState) => state.controller.workflow.state,
    );
    const senderStatus = useTypedSelector(
        (state: RootState) => state.controller.sender.status,
    );
    const [gcodeLines, setGcodeLines] = useState<string[]>([]);
    const [originalLines, setOriginalLines] = useState<string[]>([]);
    const [hasChanges, setHasChanges] = useState(false);
    const [scrollTop, setScrollTop] = useState(0);
    const [containerHeight, setContainerHeight] = useState(0);
    const [selectedLines, setSelectedLines] = useState<Set<number>>(new Set());
    const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(
        null,
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [currentMatchIndex, setCurrentMatchIndex] = useState<number>(-1);
    const [matchIndices, setMatchIndices] = useState<number[]>([]);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [jumpQuery, setJumpQuery] = useState<number>(null);
    const [isJumpOpen, setIsJumpOpen] = useState(false);
    const [editingLineIndex, setEditingLineIndex] = useState<number | null>(
        null,
    );
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const lineInputsRef = useRef<Map<number, HTMLInputElement>>(new Map());
    const searchInputRef = useRef<HTMLInputElement>(null);
    const jumpInputRef = useRef<HTMLInputElement>(null);
    const scrollTopRef = useRef(0);
    const rafRef = useRef<number | null>(null);
    const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
        null,
    );
    const [isScrolling, setIsScrolling] = useState(false);
    const { enableDarkMode } = useWorkspaceState();
    const isJobRunning =
        workflowState === WORKFLOW_STATE_RUNNING ||
        workflowState === WORKFLOW_STATE_PAUSED;
    const currentLineRunning = senderStatus?.currentLineRunning ?? -1;

    useEffect(() => {
        if (content) {
            const timeoutId = setTimeout(() => {
                const lines = content.split('\n');
                setGcodeLines(lines);
                setOriginalLines(lines);
                setHasChanges(false);
            }, 0);
            return () => clearTimeout(timeoutId);
        } else {
            setGcodeLines([]);
            setOriginalLines([]);
        }
    }, [content]);

    // Find matches when search query changes
    useEffect(() => {
        if (!searchQuery.trim()) {
            setMatchIndices([]);
            setCurrentMatchIndex(-1);
            return;
        }

        const query = searchQuery.trim();
        const matches: number[] = [];
        gcodeLines.forEach((line, index) => {
            if (line.toLowerCase().includes(query.toLowerCase())) {
                matches.push(index);
            }
        });

        setMatchIndices(matches);
        if (matches.length > 0) {
            setCurrentMatchIndex(0);
        } else {
            setCurrentMatchIndex(-1);
        }
    }, [searchQuery, gcodeLines]);

    // Scroll to current match
    useEffect(() => {
        if (
            currentMatchIndex >= 0 &&
            matchIndices.length > 0 &&
            scrollContainerRef.current
        ) {
            const lineIndex = matchIndices[currentMatchIndex];
            const lineTop = lineIndex * LINE_HEIGHT;
            const container = scrollContainerRef.current;
            const scrollTop = container.scrollTop;
            const scrollBottom = scrollTop + container.clientHeight;

            if (lineTop < scrollTop || lineTop + LINE_HEIGHT > scrollBottom) {
                const targetScroll =
                    lineTop - container.clientHeight / 2 + LINE_HEIGHT / 2;
                const currentLine = Math.floor(
                    container.scrollTop / LINE_HEIGHT,
                );
                const distance = Math.abs(lineIndex - currentLine);
                container.scrollTo({
                    top: Math.max(0, targetScroll),
                    behavior:
                        distance > SMOOTH_SCROLL_THRESHOLD ? 'auto' : 'smooth',
                });
            }
        }
    }, [currentMatchIndex, matchIndices]);

    const visibleRange = useMemo(() => {
        const start = Math.max(
            0,
            Math.floor(scrollTop / LINE_HEIGHT) - OVERSCAN,
        );
        const end = Math.min(
            gcodeLines.length,
            Math.ceil((scrollTop + containerHeight) / LINE_HEIGHT) + OVERSCAN,
        );
        return { start, end };
    }, [scrollTop, containerHeight, gcodeLines.length]);

    const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
        scrollTopRef.current = e.currentTarget.scrollTop;
        if (rafRef.current === null) {
            rafRef.current = requestAnimationFrame(() => {
                setScrollTop(scrollTopRef.current);
                rafRef.current = null;
            });
        }
        setIsScrolling(true);
        if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
        scrollEndTimerRef.current = setTimeout(
            () => setIsScrolling(false),
            150,
        );
    }, []);

    useEffect(() => {
        const updateHeight = () => {
            if (scrollContainerRef.current) {
                setContainerHeight(scrollContainerRef.current.clientHeight);
            }
        };
        requestAnimationFrame(updateHeight);
        window.addEventListener('resize', updateHeight);
        return () => window.removeEventListener('resize', updateHeight);
    }, []);

    const totalHeight = gcodeLines.length * LINE_HEIGHT;

    useEffect(() => {
        if (isJobRunning) {
            setSelectedLines(new Set());
            setLastSelectedIndex(null);
        }
    }, [isJobRunning]);

    useEffect(() => {
        if (
            isJobRunning &&
            currentLineRunning >= 0 &&
            scrollContainerRef.current
        ) {
            const lineTop = currentLineRunning * LINE_HEIGHT;
            const lineBottom = lineTop + LINE_HEIGHT;
            const container = scrollContainerRef.current;
            const scrollTop = container.scrollTop;
            const scrollBottom = scrollTop + container.clientHeight;

            if (lineTop < scrollTop || lineBottom > scrollBottom) {
                const targetScroll =
                    lineTop - container.clientHeight / 2 + LINE_HEIGHT / 2;
                const currentLine = Math.floor(
                    container.scrollTop / LINE_HEIGHT,
                );
                const distance = Math.abs(currentLineRunning - currentLine);
                container.scrollTo({
                    top: Math.max(0, targetScroll),
                    behavior:
                        distance > SMOOTH_SCROLL_THRESHOLD ? 'auto' : 'smooth',
                });
            }
        }
    }, [currentLineRunning, isJobRunning]);

    const handleLineChange = useCallback(
        (index: number, value: string) => {
            if (isJobRunning) {
                return;
            }
            setGcodeLines((prev) => {
                const newLines = [...prev];
                newLines[index] = value;
                return newLines;
            });
            setHasChanges(true);
        },
        [isJobRunning],
    );

    const handleCheckboxClick = useCallback(
        (index: number, e: React.MouseEvent) => {
            if (isJobRunning) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();

            const newSelection = new Set(selectedLines);
            let newLastSelectedIndex: number | null = index;

            if (e.shiftKey && lastSelectedIndex !== null) {
                // Range selection with Shift
                const start = Math.min(lastSelectedIndex, index);
                const end = Math.max(lastSelectedIndex, index);
                for (let i = start; i <= end; i++) {
                    newSelection.add(i);
                }
            } else {
                if (newSelection.has(index)) {
                    newSelection.delete(index);
                    if (lastSelectedIndex === index && newSelection.size > 0) {
                        newLastSelectedIndex = Math.max(
                            ...Array.from(newSelection),
                        );
                    } else if (newSelection.size === 0) {
                        newLastSelectedIndex = null;
                    }
                } else {
                    newSelection.add(index);
                }
            }

            setSelectedLines(newSelection);
            setLastSelectedIndex(newLastSelectedIndex);
        },
        [selectedLines, lastSelectedIndex, isJobRunning],
    );

    const handleContainerClick = useCallback((e: React.MouseEvent) => {
        if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).classList.contains('line-container')
        ) {
            setSelectedLines(new Set());
            setLastSelectedIndex(null);
        }
    }, []);

    const handleDeleteSelected = useCallback(() => {
        if (isJobRunning || selectedLines.size === 0) return;

        const sortedIndices = Array.from(selectedLines).sort((a, b) => b - a);
        const newLines = [...gcodeLines];
        sortedIndices.forEach((index) => {
            newLines.splice(index, 1);
        });
        setGcodeLines(newLines);
        setHasChanges(true);
        setSelectedLines(new Set());
        setLastSelectedIndex(null);
    }, [gcodeLines, selectedLines, isJobRunning]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const container = scrollContainerRef.current;
            if (!container?.contains(document.activeElement)) {
                return;
            }

            const activeElement = document.activeElement as HTMLElement;
            const isInputFocused = activeElement?.tagName === 'INPUT';
            const inputValue = isInputFocused
                ? (activeElement as HTMLInputElement).value
                : '';
            const cursorPosition = isInputFocused
                ? (activeElement as HTMLInputElement).selectionStart || 0
                : 0;

            if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
                e.preventDefault();
                setIsSearchOpen(true);
                setTimeout(() => {
                    searchInputRef.current?.focus();
                    searchInputRef.current?.select();
                }, 0);
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
                e.preventDefault();
                const allIndices = new Set(gcodeLines.map((_, i) => i));
                setSelectedLines(allIndices);
            } else if (e.key === 'Escape') {
                if (isSearchOpen) {
                    setIsSearchOpen(false);
                    setSearchQuery('');
                } else if (selectedLines.size > 0) {
                    setSelectedLines(new Set());
                    setLastSelectedIndex(null);
                }
            } else if (
                (e.key === 'Delete' || e.key === 'Backspace') &&
                selectedLines.size > 0
            ) {
                const shouldDeleteLines =
                    !isInputFocused ||
                    inputValue === '' ||
                    (e.key === 'Backspace' && cursorPosition === 0) ||
                    (e.key === 'Delete' &&
                        cursorPosition === inputValue.length);

                if (shouldDeleteLines) {
                    e.preventDefault();
                    handleDeleteSelected();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [
        gcodeLines,
        selectedLines,
        handleDeleteSelected,
        isSearchOpen,
        matchIndices,
        currentMatchIndex,
    ]);

    const handleJumpToLine = () => {
        const lineTop = Number(jumpQuery) * LINE_HEIGHT;
        const container = scrollContainerRef.current;
        const scrollTop = container.scrollTop;
        const scrollBottom = scrollTop + container.clientHeight;

        if (lineTop < scrollTop || lineTop + LINE_HEIGHT > scrollBottom) {
            const targetScroll =
                lineTop - container.clientHeight / 2 + LINE_HEIGHT / 2;
            const currentLine = Math.floor(container.scrollTop / LINE_HEIGHT);
            const distance = Math.abs(Number(jumpQuery) - currentLine);
            container.scrollTo({
                top: Math.max(0, targetScroll),
                behavior:
                    distance > SMOOTH_SCROLL_THRESHOLD ? 'auto' : 'smooth',
            });
        }
    };

    const handleSearchNext = () => {
        if (matchIndices.length === 0) return;
        const nextIndex =
            currentMatchIndex < matchIndices.length - 1
                ? currentMatchIndex + 1
                : 0;
        setCurrentMatchIndex(nextIndex);
    };

    const handleSearchPrevious = () => {
        if (matchIndices.length === 0) return;
        const prevIndex =
            currentMatchIndex > 0
                ? currentMatchIndex - 1
                : matchIndices.length - 1;
        setCurrentMatchIndex(prevIndex);
    };

    const handleCopy = async () => {
        try {
            let textToCopy: string;
            if (selectedLines.size > 0) {
                // Copy only selected lines
                const sortedIndices = Array.from(selectedLines).sort(
                    (a, b) => a - b,
                );
                textToCopy = sortedIndices
                    .map((index) => gcodeLines[index])
                    .join('\n');
            } else {
                // Copy all if nothing selected
                textToCopy = gcodeLines.join('\n');
            }
            const { success, error } = await copyToClipboard(textToCopy);
            if (!success) {
                throw new Error(error);
            }
            toast.info(
                selectedLines.size > 0
                    ? i18n.t('notifications:gcode.linesCopied', {
                          count: selectedLines.size,
                      })
                    : i18n.t('notifications:gcode.copied'),
                {
                    position: 'bottom-right',
                },
            );
        } catch (_err) {
            toast.error(i18n.t('notifications:gcode.copyFailed'), {
                position: 'bottom-right',
            });
        }
    };

    const handleRevert = useCallback(() => {
        if (isJobRunning) {
            toast.error(i18n.t('notifications:gcode.revertBlockedByJob'), {
                position: 'bottom-right',
            });
            return;
        }
        if (hasChanges) {
            setGcodeLines([...originalLines]);
            setHasChanges(false);
            setSelectedLines(new Set());
            setLastSelectedIndex(null);
            toast.info(i18n.t('notifications:gcode.reverted'), {
                position: 'bottom-right',
            });
        }
    }, [hasChanges, originalLines, isJobRunning]);

    const handleSave = async () => {
        if (isJobRunning) {
            toast.error(i18n.t('notifications:gcode.saveBlockedByJob'), {
                position: 'bottom-right',
            });
            return;
        }
        try {
            const gcodeText = gcodeLines.join('\n');
            const fileName = name || 'edited.gcode';
            const file = new File([gcodeText], fileName);

            await uploadGcodeFileToServer(
                file,
                controller.port,
                VISUALIZER_PRIMARY,
            );

            const size = new Blob([gcodeText]).size;
            reduxStore.dispatch(
                updateFileContent({
                    content: gcodeText,
                    name: fileName,
                    size,
                }),
            );

            // Update original lines after successful save
            setOriginalLines([...gcodeLines]);
            setHasChanges(false);
            toast.success(i18n.t('notifications:gcode.saved'), {
                position: 'bottom-right',
            });
        } catch (_err) {
            toast.error(i18n.t('notifications:gcode.saveFailed'), {
                position: 'bottom-right',
            });
        }
    };

    const handleSelectAll = () => {
        setSelectedLines((current) => {
            if (current.size === gcodeLines.length) return new Set();

            return new Set(gcodeLines.map((_, i) => i));
        });
    };

    if (!content) {
        return (
            <div className="w-full h-full flex items-center justify-center">
                <p className="text-gray-600">
                    {t('workspace:visualizer.editor.noFile')}
                </p>
            </div>
        );
    }

    return (
        <div className="z-[8999] w-full h-full flex flex-col bg-white dark:bg-surface-raised shadow-lg rounded-md overflow-hidden dark:border dark:border-outline">
            <div className="flex justify-between items-center p-3 border-b border-gray-300 dark:border-outline gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <h3 className="text-lg font-semibold dark:text-content-primary whitespace-nowrap">
                        {t('workspace:visualizer.editor.title')}
                    </h3>
                    {isJobRunning && (
                        <span
                            className={cn(
                                'text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap',
                                {
                                    'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300':
                                        workflowState === WORKFLOW_STATE_PAUSED,
                                    'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300':
                                        workflowState ===
                                        WORKFLOW_STATE_RUNNING,
                                },
                            )}
                        >
                            {workflowState === WORKFLOW_STATE_PAUSED
                                ? t('workspace:visualizer.editor.paused')
                                : t('common:machineState.running')}
                        </span>
                    )}
                    {selectedLines.size > 0 && (
                        <span className="text-xs px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full font-medium whitespace-nowrap">
                            {t('workspace:visualizer.editor.selectedCount', {
                                count: selectedLines.size,
                            })}
                        </span>
                    )}
                    {gcodeLines.length > 0 && (
                        <span className="text-xs text-gray-600 dark:text-content-muted whitespace-nowrap">
                            {t('workspace:visualizer.editor.lineCount', {
                                count: gcodeLines.length,
                                lines: gcodeLines.length.toLocaleString(),
                            })}
                        </span>
                    )}
                </div>
                <div className="flex gap-1.5 items-center flex-shrink-0">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onClose}
                        icon={<X className="h-4 w-4" />}
                        tooltip={{
                            content: t('workspace:visualizer.editor.close'),
                        }}
                    />
                </div>
            </div>

            <div className="flex gap-4 p-3 justify-end border-b border-gray-300 dark:border-outline">
                <Button
                    variant={isJumpOpen ? 'primary' : 'outline'}
                    size="icon"
                    onClick={() => {
                        setIsJumpOpen((prev) => !prev);
                        setTimeout(() => {
                            jumpInputRef.current?.focus();
                        }, 100);
                    }}
                    className="border border-gray-500"
                    icon={<PiMouseScroll className="h-5 w-5" />}
                    tooltip={{
                        content: t('workspace:visualizer.editor.jumpToLine'),
                    }}
                />
                <Button
                    variant={isSearchOpen ? 'primary' : 'outline'}
                    size="icon"
                    onClick={() => {
                        setIsSearchOpen((prev) => !prev);
                        setTimeout(() => {
                            searchInputRef.current?.focus();
                        }, 100);
                    }}
                    className="border border-gray-500"
                    icon={<Search className="h-4 w-4" />}
                    tooltip={{
                        content: t('workspace:visualizer.editor.search'),
                    }}
                />
                <Button
                    variant={
                        selectedLines.size === gcodeLines.length
                            ? 'primary'
                            : 'outline'
                    }
                    size="icon"
                    icon={<CopyCheck className="h-4 w-4" />}
                    onClick={() => handleSelectAll()}
                    disabled={isJobRunning}
                    tooltip={{
                        content:
                            selectedLines.size === gcodeLines.length
                                ? t('workspace:visualizer.editor.deselectAll')
                                : t('workspace:visualizer.editor.selectAll'),
                    }}
                />
                <Button
                    variant="outline"
                    size="icon"
                    onClick={handleCopy}
                    disabled={isJobRunning}
                    className="border border-gray-500"
                    icon={<Copy className="h-4 w-4" />}
                    tooltip={{
                        content: isJobRunning
                            ? t('workspace:visualizer.editor.copyDisabled')
                            : selectedLines.size > 0
                              ? t('workspace:visualizer.editor.copySelected', {
                                    count: selectedLines.size,
                                })
                              : t('workspace:visualizer.editor.copyAll'),
                    }}
                />
                <Button
                    variant="outline"
                    size="icon"
                    onClick={handleDeleteSelected}
                    disabled={isJobRunning || selectedLines.size === 0}
                    className="border border-red-500 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                    icon={<Trash2 className="h-4 w-4" />}
                    tooltip={{
                        content: isJobRunning
                            ? t('workspace:visualizer.editor.deleteDisabled')
                            : t('workspace:visualizer.editor.deleteSelected', {
                                  count: selectedLines.size,
                              }),
                    }}
                />
                <Button
                    variant="outline"
                    size="icon"
                    onClick={handleRevert}
                    disabled={!hasChanges || isJobRunning}
                    className="border border-gray-500"
                    icon={<RotateCcw className="h-4 w-4" />}
                    tooltip={{
                        content: isJobRunning
                            ? t('workspace:visualizer.editor.revertDisabled')
                            : t('workspace:visualizer.editor.revert'),
                    }}
                />
                <Button
                    variant="primary"
                    size="icon"
                    onClick={handleSave}
                    disabled={!hasChanges || isJobRunning}
                    icon={<Save className="h-4 w-4" />}
                    tooltip={{
                        content: isJobRunning
                            ? t('workspace:visualizer.editor.saveDisabled')
                            : t('workspace:visualizer.editor.save'),
                    }}
                />
            </div>

            <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                    className={`absolute bottom-4 right-6 z-[8999] transition-opacity ${scrollTop > 500 ? 'pointer-events-auto' : 'pointer-events-none'}`}
                    style={{
                        opacity: scrollTop > 500 ? 1 : 0,
                        transform:
                            scrollTop > 500
                                ? 'translateY(0)'
                                : 'translateY(1rem)',
                        transition: 'opacity 300ms, transform 300ms',
                    }}
                    aria-hidden={scrollTop <= 500}
                >
                    <Button
                        variant="outline"
                        size="icon"
                        onClick={() => {
                            const currentLine = Math.floor(
                                (scrollContainerRef.current?.scrollTop ?? 0) /
                                    LINE_HEIGHT,
                            );
                            scrollContainerRef.current?.scrollTo({
                                top: 0,
                                behavior:
                                    currentLine > SMOOTH_SCROLL_THRESHOLD
                                        ? 'auto'
                                        : 'smooth',
                            });
                        }}
                        disabled={isJobRunning}
                        icon={<ArrowUp className="h-4 w-4" />}
                        tooltip={{
                            content: t(
                                'workspace:visualizer.editor.scrollToTop',
                            ),
                        }}
                    />
                </div>

                {isSearchOpen && (
                    <div className="absolute top-3 right-6 z-[8999] flex items-center gap-2 bg-gray-100 dark:bg-surface-raised border border-gray-300 dark:border-outline p-3 rounded">
                        <Input
                            name="search-gcode-lines"
                            sizing="sm"
                            value={searchQuery}
                            placeholder={t(
                                'workspace:visualizer.editor.searchPlaceholder',
                            )}
                            ref={searchInputRef}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSearchNext();
                                } else if (e.key === 'Enter' && e.shiftKey) {
                                    e.preventDefault();
                                    handleSearchPrevious();
                                }
                            }}
                        />
                        <span className="text-xs text-gray-600 dark:text-content-muted whitespace-nowrap">
                            {matchIndices.length > 0
                                ? `${currentMatchIndex + 1}/${matchIndices.length}`
                                : '0/0'}
                        </span>
                        <Button
                            size="icon"
                            onClick={handleSearchPrevious}
                            disabled={matchIndices.length === 0}
                            className="h-6 w-6"
                            icon={<ChevronUp className="h-3 w-3" />}
                            tooltip={{
                                content: t(
                                    'workspace:visualizer.editor.previousMatch',
                                ),
                            }}
                        />
                        <Button
                            size="icon"
                            onClick={handleSearchNext}
                            disabled={matchIndices.length === 0}
                            className="h-6 w-6"
                            icon={<ChevronDown className="h-3 w-3" />}
                            tooltip={{
                                content: t(
                                    'workspace:visualizer.editor.nextMatch',
                                ),
                            }}
                        />
                        <Button
                            size="icon"
                            onClick={() => {
                                setSearchQuery('');
                                setIsSearchOpen(false);
                            }}
                            className="h-6 w-6"
                            icon={<X className="h-3 w-3" />}
                            tooltip={{
                                content: t(
                                    'workspace:visualizer.editor.closeSearch',
                                ),
                            }}
                        />
                    </div>
                )}
                {isJumpOpen && (
                    <div className="absolute top-3 right-6 z-[8999] flex items-center gap-2 bg-gray-100 dark:bg-surface-raised border border-gray-300 dark:border-outline p-3 rounded">
                        <span className="text-xs text-gray-600 dark:text-content-muted whitespace-nowrap">
                            {t('workspace:visualizer.editor.jumpToLineLabel')}
                        </span>
                        <Input
                            name="jump-gcode-lines"
                            sizing="sm"
                            type="number"
                            value={jumpQuery}
                            ref={jumpInputRef}
                            onChange={(e) => setJumpQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleJumpToLine();
                                }
                            }}
                        />
                        <span className="text-xs text-gray-600 dark:text-content-muted whitespace-nowrap">
                            {`${Math.floor(
                                (scrollContainerRef.current?.scrollTop ?? 0) /
                                    LINE_HEIGHT +
                                    scrollContainerRef.current?.clientHeight /
                                        2 /
                                        LINE_HEIGHT,
                            )}/${gcodeLines.length}`}
                        </span>
                        <Button
                            size="icon"
                            onClick={handleJumpToLine}
                            disabled={jumpQuery === null}
                            className="h-6 w-6"
                            icon={<VscDebugStart className="h-3 w-3" />}
                            tooltip={{
                                content: t(
                                    'workspace:visualizer.editor.jumpToLine',
                                ),
                            }}
                        />
                        <Button
                            size="icon"
                            onClick={() => {
                                setJumpQuery(null);
                                setIsJumpOpen(false);
                            }}
                            className="h-6 w-6"
                            icon={<X className="h-3 w-3" />}
                            tooltip={{
                                content: t(
                                    'workspace:visualizer.editor.closeJumpToLine',
                                ),
                            }}
                        />
                    </div>
                )}
                <div
                    ref={scrollContainerRef}
                    className="relative w-full flex-1 overflow-auto line-container bg-gray-100 dark:bg-surface-raised"
                    onScroll={handleScroll}
                    onClick={handleContainerClick}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: <>
                    tabIndex={0}
                    style={{
                        scrollbarColor: 'grey transparent',
                    }}
                >
                    <div
                        style={{ height: totalHeight, position: 'relative' }}
                        className="font-mono text-sm flex-1"
                    >
                        {gcodeLines
                            .slice(visibleRange.start, visibleRange.end)
                            .map((line, relativeIndex) => {
                                const index =
                                    visibleRange.start + relativeIndex;
                                const isSelected = selectedLines.has(index);
                                const isMatch = matchIndices.includes(index);
                                const isCurrentMatch =
                                    isMatch &&
                                    currentMatchIndex >= 0 &&
                                    matchIndices[currentMatchIndex] === index;

                                let lineStatus: LineStatus = 'none';
                                if (isJobRunning && currentLineRunning >= 0) {
                                    if (index < currentLineRunning) {
                                        lineStatus = 'processed';
                                    } else if (
                                        index >= currentLineRunning &&
                                        index <= currentLineRunning + 2
                                    ) {
                                        lineStatus = 'current';
                                    } else if (index > currentLineRunning + 2) {
                                        lineStatus = 'upcoming';
                                    }
                                }

                                return (
                                    <GcodeEditorLine
                                        key={index}
                                        line={line}
                                        index={index}
                                        isSelected={isSelected}
                                        isMatch={isMatch}
                                        isCurrentMatch={isCurrentMatch}
                                        lineStatus={lineStatus}
                                        isEditing={editingLineIndex === index}
                                        isJobRunning={isJobRunning}
                                        isScrolling={isScrolling}
                                        enableDarkMode={enableDarkMode}
                                        lineInputsRef={lineInputsRef}
                                        handleCheckboxClick={
                                            handleCheckboxClick
                                        }
                                        handleLineChange={handleLineChange}
                                        setEditingLineIndex={
                                            setEditingLineIndex
                                        }
                                    />
                                );
                            })}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GcodeEditor;
