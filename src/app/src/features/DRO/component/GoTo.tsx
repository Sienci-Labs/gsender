import { Button } from 'app/components/Button';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from 'app/components/shadcn/Popover';
import Tooltip from 'app/components/Tooltip';
import { MathUnitInput } from 'app/components/MathUnitInput';
import { METRIC_UNITS } from 'app/constants';
import type { DROPosition } from 'app/features/DRO/utils/DRO';
import {
    goToRange,
    type LimitedAxis,
    rangeToUnits,
} from 'app/features/DRO/utils/machineLimits';
import { useMachineEnvelope } from 'app/features/DRO/utils/useMachineEnvelope';
import { type AxisRange, isInRange } from 'app/lib/valueRange';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import store from 'app/store';
import type { RootState } from 'app/store/redux';
import { get } from 'lodash';
import { useEffect, useMemo, useState } from 'react';
import { FaPaperPlane } from 'react-icons/fa6';

type MovementMode = 'abs' | 'inc' | 'mcs';

interface GotoProps {
    units: string;
    wpos: DROPosition;
    disabled: boolean;
}

export function GoTo({ units, wpos, disabled }: GotoProps) {
    const { t } = useAppTranslation();
    const { mode } = useWorkspaceState();
    const [hasAAxisReported, setHasAAxisReported] = useState<boolean>(false);

    const axes = useTypedSelector(
        (state: RootState) => state.controller.state.axes?.axes,
    );
    const controllerType = useTypedSelector((state) => state.controller.type);
    const hasHomed = useTypedSelector(
        (state: RootState) => state.controller.hasHomed,
    );
    const homingSetting = useTypedSelector((state: RootState) =>
        Number(get(state, 'controller.settings.settings.$22', 0)),
    );
    const mcsAvailable = hasHomed && homingSetting !== 0;

    // Fields showing an invalid formula; Go! is disabled while any are, so it
    // never moves to an older value than the one on screen
    const [invalidAxes, setInvalidAxes] = useState<Record<string, boolean>>({});
    const validityHandlers = useMemo(() => {
        const handler = (axis: string) => (valid: boolean) =>
            setInvalidAxes((prev) =>
                !!prev[axis] === !valid ? prev : { ...prev, [axis]: !valid },
            );
        return {
            x: handler('x'),
            y: handler('y'),
            z: handler('z'),
            a: handler('a'),
        };
    }, []);
    const hasInvalidAxis = Object.values(invalidAxes).some(Boolean);

    // Where each axis can go from here without leaving the machine, in the
    // units shown. Unlimited until the machine has homed.
    const envelope = useMachineEnvelope();
    const machinePos = useTypedSelector((state: RootState) =>
        get(state, 'controller.mpos', {}),
    ) as Record<string, string | number>;
    const workPos = useTypedSelector((state: RootState) =>
        get(state, 'controller.wpos', {}),
    ) as Record<string, string | number>;

    const [movementMode, setMovementMode] = useState<MovementMode>('abs');
    const [movementPos, setMovementPos] = useState({
        x: 0,
        y: 0,
        z: 0,
        a: 0,
        b: 0,
        c: 0,
    });

    useEffect(() => {
        if (axes) {
            setHasAAxisReported(axes.includes('A'));
        } else {
            setHasAAxisReported(false);
        }
    }, [axes]);

    useEffect(() => {
        if (movementMode === 'inc') {
            setMovementPos({ x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 });
        } else if (movementMode === 'abs') {
            setMovementPos({
                ...movementPos,
                x: Number(wpos.x),
                y: Number(wpos.y),
                z: Number(wpos.z),
                a: Number(wpos.a),
            });
        } else if (movementMode === 'mcs') {
            const mpos = get(controller, 'state.status.mpos', {});
            setMovementPos({
                ...movementPos,
                x: Number(mpos.x ?? 0),
                y: Number(mpos.y ?? 0),
                z: Number(mpos.z ?? 0),
                a: Number(mpos.a ?? 0),
            });
        }
    }, [movementMode]);

    // If MCS becomes unavailable while selected, fall back to abs
    useEffect(() => {
        if (movementMode === 'mcs' && !mcsAvailable) {
            setMovementMode('abs');
        }
    }, [mcsAvailable]);

    const isInRotaryMode = mode === 'ROTARY';
    const aAxisIsAvailable =
        isInRotaryMode || (controllerType === 'grblHAL' && hasAAxisReported);
    const yAxisIsAvailable = !isInRotaryMode;

    const onModeChange = (newMode: MovementMode) => {
        setMovementMode(newMode);
    };

    const rangeFor = (axis: LimitedAxis): AxisRange | null => {
        const machine = envelope?.[axis];
        if (!machine || (axis === 'y' && !yAxisIsAvailable)) {
            return null;
        }
        const range = goToRange(
            machine,
            movementMode,
            Number(machinePos[axis] ?? 0),
            Number(workPos[axis] ?? 0),
        );
        return rangeToUnits(range, units);
    };
    const ranges = { x: rangeFor('x'), y: rangeFor('y'), z: rangeFor('z') };
    // Also checked here, not just in the fields, since the position or mode
    // can change after a value was entered
    const isOffMachine = (['x', 'y', 'z'] as const).some((axis) => {
        const range = ranges[axis];
        return range !== null && !isInRange(Number(movementPos[axis]), range);
    });
    const cannotGo = hasInvalidAxis || isOffMachine;

    function goToLocation() {
        if (cannotGo) {
            return;
        }

        const code = [];
        const unitModal = units === METRIC_UNITS ? 'G21' : 'G20';
        const originalZ = Number(get(controller, 'state.status.wpos.z', 0));

        const axisValues = [];
        axisValues.push(`X${movementPos.x}`);
        if (yAxisIsAvailable) {
            axisValues.push(`Y${movementPos.y}`);
        }
        if (aAxisIsAvailable) {
            axisValues.push(`A${movementPos.a}`);
        }

        if (axisValues.length === 0) {
            return;
        }

        if (movementMode === 'mcs') {
            code.push(`G53 G0 ${axisValues.join(' ')}`);
        } else {
            const movementModal = movementMode === 'inc' ? 'G91' : 'G90';
            const retractHeight = Number(
                store.get('workspace.safeRetractHeight', -1),
            );
            const settings = get(controller.settings, 'settings', {});
            const homingSettingVal = Number(get(settings, '$22', 0));
            const homingEnabled = homingSettingVal !== 0;

            if (retractHeight !== 0) {
                if (homingEnabled) {
                    const currentZ = Number(
                        get(controller, 'state.status.mpos.z', 0),
                    );
                    const retract = Math.abs(retractHeight) * -1;
                    if (currentZ < retract) {
                        code.push(`G53 G0 Z${retract}`);
                    }
                } else {
                    code.push('G91');
                    code.push(`G0Z${retractHeight}`);
                }
            }

            code.push(movementModal, `G0 ${axisValues.join(' ')}`);

            // if relative, move z back down safe height
            if (
                retractHeight !== 0 &&
                !homingEnabled &&
                movementModal === 'G91'
            ) {
                const zMove = Number(movementPos.z) + Number(originalZ);
                code.push(`G90 G0 Z${zMove}`); // go to the absolute position of where the previous Z pos was + the incremental move
            } else {
                code.push(movementModal, `G0 Z${movementPos.z}`);
            }
        }

        controller.command('gcode:safe', code, unitModal);
    }

    function onValueEdit(value: number, axis: string) {
        setMovementPos((prev) => ({ ...prev, [axis]: value }));
    }

    function onPopoverOpen(open: boolean) {
        if (open) {
            setInvalidAxes({});
            if (movementMode === 'inc') {
                setMovementPos({ ...movementPos, x: 0, y: 0, z: 0, a: 0 });
            } else if (movementMode === 'mcs') {
                const mpos = get(controller, 'state.status.mpos', {});
                setMovementPos({
                    ...movementPos,
                    x: Number(mpos.x ?? 0),
                    y: Number(mpos.y ?? 0),
                    z: Number(mpos.z ?? 0),
                    a: Number(mpos.a ?? 0),
                });
            } else {
                setMovementPos({
                    ...movementPos,
                    x: Number(wpos.x),
                    y: Number(wpos.y),
                    z: Number(wpos.z),
                    a: Number(wpos.a),
                });
            }
        }
    }

    const modeLabels: { key: MovementMode; label: string }[] = [
        { key: 'abs', label: 'ABS' },
        { key: 'inc', label: 'INC' },
        ...(homingSetting !== 0
            ? [{ key: 'mcs' as MovementMode, label: 'MCS' }]
            : []),
    ];

    return (
        <Popover onOpenChange={onPopoverOpen}>
            <Tooltip content={t('workspace:dro.goTo.title')}>
                <PopoverTrigger asChild>
                    <Button
                        disabled={disabled}
                        icon={<FaPaperPlane />}
                        variant="secondary"
                        size="sm"
                        aria-label={t('workspace:dro.goTo.openAriaLabel')}
                    />
                </PopoverTrigger>
            </Tooltip>
            <PopoverContent className="bg-white">
                <div className="w-full gap-2 flex flex-col">
                    <h1>{t('workspace:dro.goTo.title')}</h1>
                    <div className="flex flex-row text-sm border rounded overflow-hidden">
                        {modeLabels.map(({ key, label }) => {
                            const isActive = movementMode === key;
                            const isDisabled = key === 'mcs' && !mcsAvailable;
                            return (
                                <button
                                    key={key}
                                    onClick={() =>
                                        !isDisabled && onModeChange(key)
                                    }
                                    className={`flex-1 py-1 text-xs font-medium transition-colors
                                        ${isActive ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-content-primary dark:hover:bg-surface-hover'}
                                        ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                                    disabled={isDisabled}
                                    title={
                                        isDisabled
                                            ? t(
                                                  'workspace:dro.goTo.mcsUnavailable',
                                              )
                                            : label
                                    }
                                    aria-pressed={isActive}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                    <MathUnitInput
                        units={units}
                        label="X"
                        value={movementPos.x}
                        onValueChange={(v) => onValueEdit(v, 'x')}
                        onValidityChange={validityHandlers.x}
                        range={ranges.x}
                    />
                    <MathUnitInput
                        units={units}
                        label="Y"
                        value={movementPos.y}
                        onValueChange={(v) => onValueEdit(v, 'y')}
                        onValidityChange={validityHandlers.y}
                        range={ranges.y}
                        disabled={!yAxisIsAvailable}
                    />
                    <MathUnitInput
                        units={units}
                        label="Z"
                        value={movementPos.z}
                        onValueChange={(v) => onValueEdit(v, 'z')}
                        onValidityChange={validityHandlers.z}
                        range={ranges.z}
                    />
                    <MathUnitInput
                        units="deg"
                        label="A"
                        value={movementPos.a}
                        onValueChange={(v) => onValueEdit(v, 'a')}
                        onValidityChange={validityHandlers.a}
                        disabled={!aAxisIsAvailable}
                    />

                    <Button
                        variant="alt"
                        onClick={goToLocation}
                        disabled={cannotGo}
                        aria-label={t('workspace:dro.goTo.executeAriaLabel')}
                    >
                        {t('workspace:dro.goTo.go')}
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}
