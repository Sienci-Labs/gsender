import Tooltip from 'app/components/Tooltip';
import { translateKey, useAppTranslation } from 'app/i18n';
import { Copy, Eraser, ExternalLink } from 'lucide-react';
import { CONSOLE_FILTERS, type ConsoleFilter } from '../definitions';

/**
 * Dots echo the row icon colours so a filter reads as the same family as the
 * messages it shows. 'all' gets none; 'faults' takes the colour of the most
 * severe thing it can contain.
 */
const FILTER_DOT: Partial<Record<ConsoleFilter, string>> = {
    gcode: 'bg-blue-500',
    response: 'bg-gray-400',
    system: 'bg-green-500',
    faults: 'bg-red-600',
};

const toggleClass = (selected: boolean) =>
    `flex items-center gap-1 shrink-0 h-8 px-2 rounded text-xs font-medium transition-colors ${
        selected
            ? 'bg-blue-600 text-white'
            : 'text-gray-600 hover:bg-gray-100 dark:text-content-secondary dark:hover:bg-overlay-hover'
    }`;

type Props = {
    filter: ConsoleFilter;
    onFilterChange: (filter: ConsoleFilter) => void;
    hideOk: boolean;
    onHideOkChange: (hideOk: boolean) => void;
    onCopy: () => void;
    onClear: () => void;
    onPopout?: () => void;
    showPopout?: boolean;
    // Hides copy/clear/pop-out entirely — for hosts too narrow to fit them
    // (e.g. the pendant's console tab).
    showActions?: boolean;
};

function ToolbarAction({
    label,
    onClick,
    children,
}: {
    label: string;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <Tooltip content={label}>
            <button
                type="button"
                onClick={onClick}
                aria-label={label}
                className="flex items-center justify-center w-8 h-8 rounded text-gray-600 hover:text-gray-800 hover:bg-gray-100 active:bg-gray-200 dark:text-content-muted dark:hover:text-content-primary dark:hover:bg-overlay-hover dark:active:bg-overlay-active"
            >
                {children}
            </button>
        </Tooltip>
    );
}

export function ConsoleToolbar({
    filter,
    onFilterChange,
    hideOk,
    onHideOkChange,
    onCopy,
    onClear,
    onPopout,
    showPopout = true,
    showActions = true,
}: Props) {
    const { t } = useAppTranslation();
    return (
        <div className="flex min-w-0 items-center justify-between gap-2">
            <div
                role="group"
                aria-label={t('workspace:console.filterLabel')}
                className="flex items-center gap-0.5 overflow-x-auto"
                style={{ scrollbarWidth: 'none' }}
            >
                {CONSOLE_FILTERS.map(({ id, label }) => {
                    const selected = filter === id;
                    const dot = FILTER_DOT[id];

                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => onFilterChange(id)}
                            aria-pressed={selected}
                            className={toggleClass(selected)}
                        >
                            {dot && (
                                <span
                                    aria-hidden="true"
                                    className={`w-1.5 h-1.5 rounded-full ${
                                        selected ? 'bg-white' : dot
                                    }`}
                                />
                            )}
                            {translateKey(label)}
                        </button>
                    );
                })}
            </div>

            {/* Outside the scrolling filters so it stays reachable when narrow. */}
            <button
                type="button"
                onClick={() => onHideOkChange(!hideOk)}
                aria-pressed={hideOk}
                className={`mr-auto ${toggleClass(hideOk)}`}
            >
                {t('workspace:console.hideOk')}
            </button>

            {showActions && (
                <div className="flex items-center gap-0.5 shrink-0">
                    <ToolbarAction
                        label={t('workspace:console.copyLast', {
                            limit: 50,
                        })}
                        onClick={onCopy}
                    >
                        <Copy className="w-4 h-4" />
                    </ToolbarAction>
                    <ToolbarAction
                        label={t('workspace:console.clear')}
                        onClick={onClear}
                    >
                        <Eraser className="w-4 h-4" />
                    </ToolbarAction>
                    {showPopout && onPopout && (
                        <ToolbarAction
                            label={t('workspace:console.popOut')}
                            onClick={onPopout}
                        >
                            <ExternalLink className="w-4 h-4" />
                        </ToolbarAction>
                    )}
                </div>
            )}
        </div>
    );
}

export default ConsoleToolbar;
