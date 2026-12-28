import { useAppTranslation } from 'app/i18n';
import { ArrowDown } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import type { ConsoleMessage } from '../definitions';
import { MessageIcon } from './MessageIcon';

/**
 * A job alternates command/reply the whole way down, so the two highest-volume
 * types are separated by weight rather than hue: what gSender sent reads as the
 * anchor line, what the machine answered sits back. Adding a colour here would
 * tint most of the console during a job.
 */
// The console content is always dark-styled, regardless of the app's
// light/dark mode, so these are unconditional rather than `dark:` variants.
const TEXT_BY_TYPE: Record<string, string> = {
    gcode: 'text-content-primary',
    response: 'text-content-muted',
    warning: 'text-orange-300',
    error: 'text-yellow-400',
    alarm: 'text-red-500 font-medium',
    system: 'text-green-300',
};

const DEFAULT_TEXT = 'text-content-secondary';

const SURFACE = 'h-full rounded bg-surface-sunken border border-white/10';

function ConsoleRow({ message }: { message: ConsoleMessage }) {
    return (
        <div className="flex items-center gap-2 px-2 py-1 min-h-[34px] border-b border-white/[0.03]">
            <span className="flex items-center justify-center w-4 shrink-0">
                <MessageIcon type={message.type} />
            </span>
            <span
                className={`console-text flex-1 select-text cursor-text text-xs leading-[1.45] whitespace-pre-wrap break-words ${
                    TEXT_BY_TYPE[message.type] ?? DEFAULT_TEXT
                }`}
            >
                {message.message}
            </span>
        </div>
    );
}

// A momentary not-at-bottom blip from remeasuring a freshly appended row
// shouldn't flash the FAB, so its "show" transition is debounced below.
const FAB_HIDE_DEBOUNCE_MS = 180;

// Answered from Virtuoso's own live position rather than app state: a value
// derived from React state reaches Virtuoso's internal follow-check one
// commit late, which during rapid streaming can race a batch of appends and
// leave the list stuck not-following.
function followOutput(atBottom: boolean) {
    return atBottom ? 'auto' : false;
}

function ConsoleLog({ messages }: { messages: ConsoleMessage[] }) {
    const { t } = useAppTranslation();
    const virtuosoRef = useRef<VirtuosoHandle>(null);
    const [isAtBottom, setIsAtBottom] = useState(true);
    const hideFabTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearHideFabTimeout = useCallback(() => {
        if (hideFabTimeout.current !== null) {
            clearTimeout(hideFabTimeout.current);
            hideFabTimeout.current = null;
        }
    }, []);

    const handleAtBottomStateChange = useCallback(
        (atBottom: boolean) => {
            clearHideFabTimeout();

            if (atBottom) {
                setIsAtBottom(true);
                return;
            }

            hideFabTimeout.current = setTimeout(() => {
                hideFabTimeout.current = null;
                setIsAtBottom(false);
            }, FAB_HIDE_DEBOUNCE_MS);
        },
        [clearHideFabTimeout],
    );

    const scrollToLatest = useCallback(() => {
        clearHideFabTimeout();
        setIsAtBottom(true);
        virtuosoRef.current?.scrollToIndex({
            index: 'LAST',
            behavior: 'auto',
        });
    }, [clearHideFabTimeout]);

    useEffect(() => clearHideFabTimeout, [clearHideFabTimeout]);

    return (
        <div className={`relative overflow-hidden ${SURFACE}`}>
            <Virtuoso
                ref={virtuosoRef}
                data={messages}
                // Height goes in the inline style, not a Tailwind class: this
                // project sets `important: true`, so `h-full` would outrank
                // the inline sizing Virtuoso manages on its own scroller.
                className="console-scroll"
                style={{ height: '100%' }}
                // 'auto' rather than 'smooth': a streaming job appends
                // continuously and animating every append is just noise.
                followOutput={followOutput}
                atBottomStateChange={handleAtBottomStateChange}
                atBottomThreshold={64}
                // Open on the newest line, however much history is already
                // buffered.
                initialTopMostItemIndex={{ index: 'LAST', align: 'end' }}
                computeItemKey={(_index, message) => message.id}
                itemContent={(_index, message) => (
                    <ConsoleRow message={message} />
                )}
            />

            {!isAtBottom && (
                <button
                    type="button"
                    onClick={scrollToLatest}
                    aria-label={t('workspace:console.scrollToLatest')}
                    className="absolute bottom-2 right-3 flex items-center justify-center w-11 h-11 rounded-full shadow-lg bg-robin-500 text-white hover:bg-robin-600 active:bg-robin-700"
                >
                    <ArrowDown className="w-4 h-4" />
                </button>
            )}
        </div>
    );
}

type Props = {
    messages: ConsoleMessage[];
    isActive?: boolean;
    isFiltered?: boolean;
};

export function ConsoleList({
    messages,
    isActive = true,
    isFiltered = false,
}: Props) {
    const { t } = useAppTranslation();
    // The tool tabs stay mounted and hide with display:none, where Virtuoso
    // measures a zero-height viewport. Keeping it unmounted while hidden means
    // it always mounts against a laid-out box, and re-enters on the newest
    // line rather than wherever the stale measurement left it.
    if (!isActive) {
        return <div className={SURFACE} />;
    }

    if (messages.length === 0) {
        return (
            <div className={`flex items-center justify-center ${SURFACE}`}>
                <span className="console-text text-xs italic text-content-muted">
                    {isFiltered
                        ? t('workspace:console.noMatchingMessages')
                        : t('workspace:console.noOutput')}
                </span>
            </div>
        );
    }

    return <ConsoleLog messages={messages} />;
}

export default ConsoleList;
