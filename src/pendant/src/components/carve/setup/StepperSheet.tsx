import { IMPERIAL_UNITS } from 'app/constants';
import GCodeSourcePanel from 'app/features/GcodeStepper/components/GCodeSourcePanel';
import StepThroughScrubber from 'app/features/GcodeStepper/components/StepThroughScrubber';
import {
    grblModals,
    MODAL_LABELS,
} from 'app/features/GcodeStepper/components/StepThroughStatus';
import ModalReadout, {
    modalMeaning,
} from 'app/features/GcodeStepper/components/ModalReadout';
import { useLinePositionIndex } from 'app/features/GcodeStepper/hooks/useLinePositionIndex';
import {
    modalsAtLine,
    positionAtLine,
} from 'app/features/GcodeStepper/utils/linePositionIndex';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { translateKey, useAppTranslation } from 'app/i18n';
import type { RootState } from 'app/store/redux';
import cn from 'classnames';
import { X } from 'lucide-react';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type PointerEvent,
} from 'react';
import type { StepPreview } from '../viz/VizStage';

const MM_PER_INCH = 25.4;

const LABEL =
    'font-mono text-[9.5px] tracking-[0.06em] uppercase text-content-disabled';

const AXES = [
    { key: 'x', label: 'X', text: 'text-axis-x' },
    { key: 'y', label: 'Y', text: 'text-axis-y' },
    { key: 'z', label: 'Z', text: 'text-axis-z' },
    { key: 'a', label: 'A', text: 'text-axis-a' },
] as const;

// 11 modal groups on a 12-column grid: two rows of four (span 3), then a
// full-width row of three (span 4), so no row is left with a lone cell.
const modalSpan = (i: number) => (i < 8 ? 'col-span-3' : 'col-span-4');

const STEPS = [-100, -10, -1, 1, 10, 100] as const;

// Holding a step button repeats it, so walking through a few dozen lines
// doesn't take a few dozen taps.
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 70;

function StepButton({
    delta,
    disabled,
    onStep,
}: {
    delta: number;
    disabled: boolean;
    onStep: (delta: number) => void;
}) {
    const timers = useRef<{ delay?: number; repeat?: number }>({});

    const stop = () => {
        window.clearTimeout(timers.current.delay);
        window.clearInterval(timers.current.repeat);
        timers.current = {};
    };
    useEffect(() => stop, []);
    // A disabled button gets no pointerup, so a hold that runs into the
    // start/end of the file has to be stopped here.
    useEffect(() => {
        if (disabled) stop();
    }, [disabled]);

    const start = (e: PointerEvent<HTMLButtonElement>) => {
        if (disabled || e.isPrimary === false) return;
        stop();
        onStep(delta);
        timers.current.delay = window.setTimeout(() => {
            timers.current.repeat = window.setInterval(
                () => onStep(delta),
                REPEAT_INTERVAL_MS,
            );
        }, REPEAT_DELAY_MS);
    };

    return (
        <button
            type="button"
            disabled={disabled}
            aria-label={`${delta > 0 ? 'Forward' : 'Back'} ${Math.abs(delta)} line${Math.abs(delta) === 1 ? '' : 's'}`}
            onPointerDown={start}
            onPointerUp={stop}
            onPointerCancel={stop}
            onPointerLeave={stop}
            // Keyboard activation (Enter/Space) arrives as a click with no
            // pointer behind it; pointer presses already stepped on pointerdown
            onClick={(e) => {
                if (e.detail === 0) onStep(delta);
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="h-11 rounded-md border border-outline-strong bg-surface-elevated font-mono text-[13px] font-semibold tabular-nums text-content-primary touch-none select-none active:bg-robin-600/30 disabled:opacity-40"
        >
            {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
        </button>
    );
}

/** Line-by-line inspection of the loaded file: the work position and modal
 * state each line leaves the machine in. The crosshair on the stage above
 * follows the stepped line (see `onPreviewChange`). */
export default function StepperSheet({
    onClose,
    onPreviewChange,
}: {
    onClose: () => void;
    onPreviewChange: (preview: StepPreview) => void;
}) {
    const content = useTypedSelector((s: RootState) => s.file.content);
    const usedAxes = useTypedSelector((s: RootState) => s.file.usedAxes);
    const { units } = useWorkspaceState();
    const { t } = useAppTranslation();
    const imperial = units === IMPERIAL_UNITS;

    const lines = useMemo(
        () => (content ? content.split(/\r?\n/) : []),
        [content],
    );
    const totalLines = lines.length;
    const { index, progress } = useLinePositionIndex(lines);

    const [currentLine, setCurrentLine] = useState(1);
    const [scrubbing, setScrubbing] = useState(false);

    const clamp = useCallback(
        (line: number) =>
            Math.min(Math.max(1, totalLines), Math.max(1, Math.round(line))),
        [totalLines],
    );
    const goToLine = useCallback(
        (line: number) => setCurrentLine(clamp(line)),
        [clamp],
    );
    // Functional so a held, auto-repeating button never steps from a stale line
    const step = useCallback(
        (delta: number) => setCurrentLine((prev) => clamp(prev + delta)),
        [clamp],
    );

    // A different file means a different line count; start over
    useEffect(() => setCurrentLine(1), [content]);

    const position = useMemo(
        () => (index ? positionAtLine(index, currentLine) : null),
        [index, currentLine],
    );
    const current = grblModals(modalsAtLine(index, currentLine));
    const previous =
        currentLine > 1
            ? grblModals(modalsAtLine(index, currentLine - 1))
            : null;

    useEffect(() => {
        onPreviewChange({
            line: currentLine,
            totalLines,
            position: position
                ? { x: position.x, y: position.y, z: position.z }
                : null,
        });
    }, [currentLine, totalLines, position, onPreviewChange]);

    const axes = AXES.filter(
        ({ key }) => key !== 'a' || usedAxes?.includes('A'),
    );
    const formatAxis = (key: (typeof AXES)[number]['key'], mm: number) =>
        key === 'a'
            ? `${mm.toFixed(2)}°`
            : (imperial ? mm / MM_PER_INCH : mm).toFixed(imperial ? 4 : 3);

    return (
        <div className="flex flex-col h-full min-h-0 gap-2 p-2.5">
            <div className="flex shrink-0 items-center gap-2">
                {/* The line number is on the scrubber and the stage pill */}
                <span className="flex-1 font-mono text-[11px] font-semibold tracking-[0.06em] uppercase text-content-primary">
                    {t('workspace:gcodeStepper.shortTitle')}
                </span>
                <button
                    type="button"
                    aria-label={t('workspace:gcodeStepper.close')}
                    onClick={onClose}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-content-muted active:text-content-primary"
                >
                    <X className="h-5 w-5" aria-hidden />
                </button>
            </div>

            <div className="grid flex-1 min-h-0 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-2.5">
                <div className="min-h-0">
                    <GCodeSourcePanel
                        lines={lines}
                        currentLine={currentLine}
                        onSelectLine={goToLine}
                        deferScroll={scrubbing}
                    />
                </div>

                <div className="flex flex-col min-h-0 gap-2 overflow-auto">
                    <div
                        data-testid="stepper-position"
                        className="flex flex-col gap-1 px-2.5 py-1.5 rounded-md bg-surface-raised"
                    >
                        <div className="flex items-baseline justify-between">
                            <span className={LABEL}>
                                {t('workspace:gcodeStepper.workPositionLabel')}
                            </span>
                            <span className={LABEL}>
                                {imperial ? 'in' : 'mm'}
                            </span>
                        </div>
                        {position ? (
                            <div
                                className="grid gap-2"
                                style={{
                                    gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))`,
                                }}
                            >
                                {axes.map(({ key, label, text }) => (
                                    <div
                                        key={key}
                                        className="flex flex-col min-w-0"
                                    >
                                        <span
                                            className={cn(
                                                'font-mono text-[12px] font-bold',
                                                text,
                                            )}
                                        >
                                            {label}
                                        </span>
                                        <span className="font-mono text-[17px] font-semibold tabular-nums text-content-primary truncate">
                                            {formatAxis(key, position[key])}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <span className="py-2 font-mono text-[11px] text-content-muted">
                                {t('workspace:gcodeStepper.readingPositions', {
                                    percent: Math.round(progress * 100),
                                })}
                            </span>
                        )}
                    </div>

                    {/* Fills the column's remaining height; rows stretch with it */}
                    <div className="flex flex-1 flex-col gap-1.5 px-2.5 py-1.5 rounded-md bg-surface-raised">
                        <span className={LABEL}>
                            {t('workspace:gcodeStepper.modalsLabel')}
                        </span>
                        {current ? (
                            <div className="grid flex-1 grid-cols-12 auto-rows-[minmax(2rem,1fr)] gap-1">
                                {MODAL_LABELS.map(([key, label], i) => (
                                    <ModalReadout
                                        key={key}
                                        label={translateKey(label)}
                                        value={current[key]}
                                        meaning={modalMeaning(key, current, t)}
                                        changed={
                                            previous !== null &&
                                            previous[key] !== current[key]
                                        }
                                        className={cn(
                                            'justify-center',
                                            modalSpan(i),
                                        )}
                                    />
                                ))}
                            </div>
                        ) : (
                            <span className="font-mono text-[11px] text-content-muted">
                                —
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="grid shrink-0 grid-cols-6 gap-1.5">
                {STEPS.map((delta) => (
                    <StepButton
                        key={delta}
                        delta={delta}
                        disabled={
                            delta > 0
                                ? currentLine >= totalLines
                                : currentLine <= 1
                        }
                        onStep={step}
                    />
                ))}
            </div>

            <div className="shrink-0">
                <StepThroughScrubber
                    currentLine={currentLine}
                    totalLines={totalLines}
                    onScrub={(line) => {
                        setScrubbing(true);
                        goToLine(line);
                    }}
                    onScrubEnd={(line) => {
                        goToLine(line);
                        setScrubbing(false);
                    }}
                />
            </div>
        </div>
    );
}
