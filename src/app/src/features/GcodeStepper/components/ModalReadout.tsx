import { type TranslationKey, tk, type useAppTranslation } from 'app/i18n';
import { cn } from 'app/lib/utils';
import type React from 'react';
import { useEffect, useRef } from 'react';
import type { GrblModals } from './StepThroughStatus';

type Translate = ReturnType<typeof useAppTranslation>['t'];

const MEANING_KEYS: Record<string, TranslationKey> = {
    G0: tk('workspace:gcodeStepper.meaning.rapid'),
    G1: tk('workspace:gcodeStepper.meaning.linear'),
    G2: tk('workspace:gcodeStepper.meaning.arcCw'),
    G3: tk('workspace:gcodeStepper.meaning.arcCcw'),
    G17: tk('workspace:gcodeStepper.meaning.planeXY'),
    G18: tk('workspace:gcodeStepper.meaning.planeXZ'),
    G19: tk('workspace:gcodeStepper.meaning.planeYZ'),
    G20: tk('workspace:gcodeStepper.meaning.inches'),
    G21: tk('workspace:gcodeStepper.meaning.millimetres'),
    G90: tk('workspace:gcodeStepper.meaning.absolute'),
    G91: tk('workspace:gcodeStepper.meaning.incremental'),
    G93: tk('workspace:gcodeStepper.meaning.inverseTime'),
    G94: tk('workspace:gcodeStepper.meaning.perMinute'),
    M3: tk('workspace:gcodeStepper.meaning.clockwise'),
    M4: tk('workspace:gcodeStepper.meaning.counterClockwise'),
    M5: tk('workspace:gcodeStepper.meaning.off'),
    M7: tk('workspace:gcodeStepper.meaning.mist'),
    M8: tk('workspace:gcodeStepper.meaning.flood'),
    M9: tk('workspace:gcodeStepper.meaning.off'),
};

// G54..G59 are work offsets P1..P6; G59.1..G59.3 are P7..P9
const WCS_SLOT: Record<string, number> = {
    G54: 1,
    G55: 2,
    G56: 3,
    G57: 4,
    G58: 5,
    G59: 6,
    'G59.1': 7,
    'G59.2': 8,
    'G59.3': 9,
};

/**
 * A short plain-language reading of one modal value ("Absolute", "Arc CW",
 * "mm/min"), so the grid explains itself instead of being a wall of codes.
 * Null when there's nothing useful to add.
 */
export function modalMeaning(
    key: keyof GrblModals,
    modals: GrblModals,
    t: Translate,
): string | null {
    const value = modals[key];

    switch (key) {
        case 'coordinateSystem': {
            const slot = WCS_SLOT[value];
            return slot
                ? (t('workspace:gcodeStepper.meaning.workOffset', {
                      slot,
                  }) as string)
                : null;
        }
        case 'tool':
            return value === 'T0'
                ? (t('workspace:gcodeStepper.meaning.noTool') as string)
                : null;
        case 'feedRate':
            // F is in the file's own units, or a time when in inverse-time mode
            if (modals.feedMode === 'G93') {
                return t(
                    'workspace:gcodeStepper.meaning.inverseTime',
                ) as string;
            }
            return (
                modals.units === 'G20'
                    ? t('workspace:gcodeStepper.meaning.inPerMin')
                    : t('workspace:gcodeStepper.meaning.mmPerMin')
            ) as string;
        case 'spindleSpeed':
            return t('workspace:gcodeStepper.meaning.rpm') as string;
        default: {
            const meaningKey = MEANING_KEYS[value];
            return meaningKey ? (t(meaningKey) as string) : null;
        }
    }
}

const FLASH_MS = 700;

/**
 * One modal group, styled as a recessed readout well rather than a control:
 * a slightly darker inset field with no border or raised surface, holding a
 * label, the code and what it means. Each well is self-contained, so rows
 * that span different column counts (the pendant's 4/4/3) still read cleanly.
 * A line that changes the group gets an orange wash and value, and a brief
 * flash as it lands.
 *
 * `detailed` (the pendant) is left-aligned with a plain-language meaning
 * beside the code. `compact` (the desktop's status bar) keeps the original
 * small centred label-over-code cell so all eleven groups fit in one strip.
 */
export const ModalReadout: React.FC<{
    label: string;
    value: string;
    meaning?: string | null;
    changed: boolean;
    variant?: 'detailed' | 'compact';
    /**
     * The card the wells sit on. On a raised card they darken it; on a card
     * that's already the darkest surface (the desktop's dark theme) there's
     * nothing darker to step down to, so they lift it a touch instead.
     */
    surface?: 'raised' | 'sunken';
    className?: string;
}> = ({
    label,
    value,
    meaning = null,
    changed,
    variant = 'detailed',
    surface = 'raised',
    className,
}) => {
    const compact = variant === 'compact';
    const flashRef = useRef<HTMLSpanElement>(null);

    // Flash each time a changed value lands, including stepping from one
    // change straight onto another of the same group.
    useEffect(() => {
        const el = flashRef.current;
        if (!changed || !el || typeof el.animate !== 'function') {
            return;
        }
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        const animation = el.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: FLASH_MS,
            easing: 'ease-out',
        });
        return () => animation.cancel();
    }, [changed, value]);

    return (
        <div
            data-changed={changed || undefined}
            className={cn(
                'relative flex min-w-0 flex-col rounded',
                compact ? 'items-center px-1 py-0.5' : 'px-2 py-1',
                // Darkens whatever card it sits on, so it reads as recessed on
                // both the desktop's and the pendant's card colours. Orange,
                // not blue, when changed: the toolpath and controls around
                // this are already blue, so a blue highlight disappears.
                changed
                    ? 'bg-orange-500/10 dark:bg-yellow-400/10'
                    : surface === 'sunken'
                      ? 'bg-black/[0.04] dark:bg-white/[0.05]'
                      : 'bg-black/[0.04] dark:bg-black/25',
                className,
            )}
        >
            {changed && (
                <span
                    ref={flashRef}
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded bg-orange-500/30 opacity-0 dark:bg-yellow-400/25"
                />
            )}
            <span
                className={cn(
                    'relative max-w-full truncate text-[10px] uppercase tracking-wide',
                    compact
                        ? 'text-gray-600 dark:text-content-muted'
                        : 'leading-tight text-gray-500 dark:text-content-disabled',
                )}
            >
                {label}
            </span>
            <span className="relative flex min-w-0 max-w-full items-baseline gap-1.5">
                <span
                    className={cn(
                        'shrink-0 font-mono tabular-nums',
                        compact ? 'text-sm' : 'text-[15px] leading-tight',
                        changed
                            ? 'font-bold text-orange-600 dark:text-yellow-300'
                            : compact
                              ? 'text-gray-700 dark:text-content-secondary'
                              : 'font-semibold text-gray-800 dark:text-content-primary',
                    )}
                >
                    {value}
                </span>
                {!compact && meaning && (
                    <span className="truncate text-[11px] leading-tight text-gray-500 dark:text-content-muted">
                        {meaning}
                    </span>
                )}
            </span>
        </div>
    );
};

export default ModalReadout;
