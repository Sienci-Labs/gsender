import { usePostHog } from '@posthog/react';
import { Button } from 'app/components/Button';
import { Label } from 'app/components/Label';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from 'app/components/shadcn/AlertDialog';
import {
    AXIS_A,
    AXIS_X,
    AXIS_Y,
    AXIS_Z,
    GRBL_ACTIVE_STATE_IDLE,
    GRBL_ACTIVE_STATE_JOG,
    LOCATION_CATEGORY,
    METRIC_UNITS,
    WORKFLOW_STATE_RUNNING,
} from 'app/constants';
import { AxisRow } from 'app/features/DRO/component/AxisRow.tsx';
import { GoTo } from 'app/features/DRO/component/GoTo.tsx';
import { HomingSwitch } from 'app/features/DRO/component/HomingSwitch.tsx';
import { Parking } from 'app/features/DRO/component/Parking.tsx';
import { RapidPositionButtons } from 'app/features/DRO/component/RapidPositionButtons.tsx';
import { UnitBadge } from 'app/features/DRO/component/UnitBadge.tsx';
import {
    type LimitedAxis,
    rangeToUnits,
    zeroingRange,
} from 'app/features/DRO/utils/machineLimits';
import { useMachineEnvelope } from 'app/features/DRO/utils/useMachineEnvelope';
import type { AxisRange } from 'app/lib/valueRange';
import {
    type AxesArray,
    type DROPosition,
    defaultDROPosition,
    gotoZero,
    goXYAxes,
    zeroAllAxes,
    zeroWCS,
} from 'app/features/DRO/utils/DRO';
import useShuttleEvents from 'app/hooks/useShuttleEvents';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import { mapPositionToMetricUnits, mapPositionToUnits } from 'app/lib/units.ts';
import useKeybinding from 'app/lib/useKeybinding';
import { cn } from 'app/lib/utils';
import store from 'app/store';
import reduxStore from 'app/store/redux';
import get from 'lodash/get';
import includes from 'lodash/includes';
import mapValues from 'lodash/mapValues';
import { useCallback, useEffect, useRef, useState } from 'react';
import { VscTarget } from 'react-icons/vsc';
import { connect } from 'react-redux';
import {
    BACK_LEFT,
    BACK_RIGHT,
    FRONT_LEFT,
    FRONT_RIGHT,
    getMovementGCode,
} from './utils/RapidPosition';

interface DROProps {
    axes: AxesArray;
    mposController: DROPosition;
    wposController: DROPosition;
    unitLabel: string;
    homingEnabled: boolean;
    workflowState: string;
    isConnected: boolean;
    activeState: string;
    singleAxisHoming: boolean;
    isRemote?: boolean;
}

function DRO({
    axes,
    mposController,
    wposController,
    workflowState,
    isConnected,
    activeState,
    homingEnabled,
    singleAxisHoming,
    isRemote,
}: DROProps) {
    const { t } = useAppTranslation();
    const [homingMode, setHomingMode] = useState<boolean>(false);
    const { units: preferredUnits } = useWorkspaceState();
    const [rotaryFunctionsEnabled, setRotaryFunctionsEnabled] = useState(false);
    const [useAaxisForGrbl, setUseAaxisForGrbl] = useState(
        store.get('workspace.rotaryAxis.useAaxisForGrbl', false),
    );
    const { shouldWarnZero, mode } = useWorkspaceState();
    const homingFlag = useTypedSelector((state) => state.controller.homingFlag);
    const homingDirection = useTypedSelector((state) =>
        get(state, 'controller.settings.settings.$23', '0'),
    );
    const pullOff = useTypedSelector((state) =>
        get(state, 'controller.settings.settings.$27', 1),
    );

    // Shortcut refs
    const homingFlagRef = useRef(homingFlag);
    const homingDirectionRef = useRef(homingDirection);
    const pullOffRef = useRef(pullOff);

    useEffect(() => {
        homingFlagRef.current = homingFlag;
        homingDirectionRef.current = homingDirection;
        pullOffRef.current = pullOff;
    }, [homingFlag, homingDirection, pullOff]);

    useEffect(() => {
        setRotaryFunctionsEnabled(store.get('widgets.rotary.tab.show', false));
        setUseAaxisForGrbl(
            store.get('workspace.rotaryAxis.useAaxisForGrbl', false),
        );
        store.on('change', () => {
            setRotaryFunctionsEnabled(
                store.get('widgets.rotary.tab.show', false),
            );
            setUseAaxisForGrbl(
                store.get('workspace.rotaryAxis.useAaxisForGrbl', false),
            );
        });
    }, []);

    const jogToCorner = useCallback((corner: string) => {
        const gcode = getMovementGCode(
            corner,
            homingDirectionRef.current,
            homingFlagRef.current,
            Number(pullOffRef.current),
        );
        controller.command('gcode', gcode);
    }, []);

    const posthog = usePostHog();

    function toggleHoming() {
        setHomingMode((prev) => !prev);
        posthog?.capture('homing_mode_toggled', { value: !homingMode });
    }

    const canClick = useCallback((): boolean => {
        if (!isConnected) return false;
        if (workflowState === WORKFLOW_STATE_RUNNING) return false;

        const states = [GRBL_ACTIVE_STATE_IDLE, GRBL_ACTIVE_STATE_JOG];

        return includes(states, activeState);
    }, [isConnected, workflowState, activeState])();

    const canRunShortcut = (needsHoming?: boolean): boolean => {
        const isConnected = get(
            reduxStore.getState(),
            'connection.isConnected',
        );
        const workflowState = get(
            reduxStore.getState(),
            'controller.workflow.state',
        );
        const activeState = get(
            reduxStore.getState(),
            'controller.state.status.activeState',
        );
        const homingValue = get(
            reduxStore.getState(),
            'controller.settings.settings.$22',
        );
        const homingEnabled = Number(homingValue) > 0;

        if (!isConnected) return false;
        if (workflowState === WORKFLOW_STATE_RUNNING) return false;
        if (needsHoming && !homingEnabled) return false;

        const states = [GRBL_ACTIVE_STATE_IDLE, GRBL_ACTIVE_STATE_JOG];

        return includes(states, activeState);
    };

    const shuttleControlEvents = {
        ZERO_X_AXIS: {
            title: 'Zero X-axis',
            keys: ['shift', 'w'].join('+'),
            cmd: 'ZERO_X_AXIS',
            preventDefault: true,
            payload: { axis: AXIS_X },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                zeroWCS('X', 0);
            },
        },
        ZERO_Y_AXIS: {
            title: 'Zero Y-axis',
            keys: ['shift', 'e'].join('+'),
            cmd: 'ZERO_Y_AXIS',
            preventDefault: true,
            payload: { axis: AXIS_Y },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                zeroWCS('Y', 0);
            },
        },
        ZERO_Z_AXIS: {
            title: 'Zero Z-axis',
            keys: ['shift', 'r'].join('+'),
            cmd: 'ZERO_Z_AXIS',
            preventDefault: true,
            payload: { axis: AXIS_Z },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                zeroWCS('Z', 0);
            },
        },
        ZERO_A_AXIS: {
            id: 72,
            title: 'Zero A-axis',
            keys: ['shift', 'y'].join('+'),
            cmd: 'ZERO_A_AXIS',
            preventDefault: true,
            payload: { axis: AXIS_A },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                zeroWCS('A', 0);
            },
        },
        ZERO_ALL_AXIS: {
            title: 'Zero all axes',
            keys: ['shift', 'q'].join('+'),
            cmd: 'ZERO_ALL_AXIS',
            payload: { axis: 'all' },
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                zeroAllAxes();
            },
        },
        GO_TO_A_AXIS_ZERO: {
            id: 73,
            title: 'Go to A zero',
            keys: ['shift', 't'].join('+'),
            cmd: 'GO_TO_A_AXIS_ZERO',
            preventDefault: true,
            payload: { axisList: [AXIS_A] },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                gotoZero('A');
            },
        },
        GO_TO_X_AXIS_ZERO: {
            title: 'Go to X zero',
            keys: ['shift', 's'].join('+'),
            cmd: 'GO_TO_X_AXIS_ZERO',
            preventDefault: true,
            payload: { axisList: [AXIS_X] },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                gotoZero('X');
            },
        },
        GO_TO_Y_AXIS_ZERO: {
            title: 'Go to Y zero',
            keys: ['shift', 'd'].join('+'),
            cmd: 'GO_TO_Y_AXIS_ZERO',
            preventDefault: true,
            payload: { axisList: [AXIS_Y] },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                gotoZero('Y');
            },
        },
        GO_TO_Z_AXIS_ZERO: {
            title: 'Go to Z zero',
            keys: ['shift', 'f'].join('+'),
            cmd: 'GO_TO_Z_AXIS_ZERO',
            preventDefault: true,
            payload: { axisList: [AXIS_Z] },
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                gotoZero('Z');
            },
        },
        GO_TO_XY_AXIS_ZERO: {
            title: 'Go to XY zero',
            keys: ['shift', 'a'].join('+'),
            cmd: 'GO_TO_XY_AXIS_ZERO',
            payload: { axisList: [AXIS_X, AXIS_Y] },
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut()) {
                    return;
                }
                goXYAxes();
            },
        },
        HOMING_GO_TO_BACK_LEFT_CORNER: {
            title: 'Go to Back Left corner',
            keys: '',
            cmd: 'HOMING_GO_TO_BACK_LEFT_CORNER',
            payload: {},
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut(true)) {
                    return;
                }
                jogToCorner(BACK_LEFT);
            },
        },
        HOMING_GO_TO_BACK_RIGHT_CORNER: {
            title: 'Go to Back Right corner',
            keys: '',
            cmd: 'HOMING_GO_TO_BACK_RIGHT_CORNER',
            payload: {},
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut(true)) {
                    return;
                }
                jogToCorner(BACK_RIGHT);
            },
        },
        HOMING_GO_TO_FRONT_LEFT_CORNER: {
            title: 'Go to Front Left corner',
            keys: '',
            cmd: 'HOMING_GO_TO_FRONT_LEFT_CORNER',
            payload: {},
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut(true)) {
                    return;
                }
                jogToCorner(FRONT_LEFT);
            },
        },
        HOMING_GO_TO_FRONT_RIGHT_CORNER: {
            title: 'Go to Front Right corner',
            keys: '',
            cmd: 'HOMING_GO_TO_FRONT_RIGHT_CORNER',
            payload: {},
            preventDefault: true,
            isActive: true,
            category: LOCATION_CATEGORY,
            callback: () => {
                if (!canRunShortcut(true)) {
                    return;
                }
                jogToCorner(FRONT_RIGHT);
            },
        },
    };

    useShuttleEvents(shuttleControlEvents);
    useEffect(() => {
        useKeybinding(shuttleControlEvents);
    }, []);

    const isRotaryMode = mode === 'ROTARY';

    const wpos = mapValues(wposController, (pos, axis) => {
        if (axis === 'a') return String(mapPositionToMetricUnits(pos));
        return String(mapPositionToUnits(pos, preferredUnits));
    });

    // Work positions each DRO field accepts: ones that keep work zero on
    // the machine. Unlimited until the machine has homed.
    const envelope = useMachineEnvelope();
    const zeroRange = (axis: LimitedAxis): AxisRange | null => {
        const machine = envelope?.[axis];
        if (!machine) {
            return null;
        }
        const range = zeroingRange(machine, Number(mposController[axis]));
        return rangeToUnits(range, preferredUnits);
    };

    const mpos = mapValues(mposController, (pos, axis) => {
        if (axis === 'a') return String(mapPositionToMetricUnits(pos));
        return String(mapPositionToUnits(pos, preferredUnits));
    });

    return (
        <div className="relative">
            <UnitBadge isRemote={isRemote} />
            <div
                className={cn(
                    'w-full min-h-10 flex flex-row align-bottom items-center justify-center relative gap-2',
                    {
                        'gap-1': isConnected && homingEnabled,
                        // 'gap-36 max-xl:gap-32': isRotaryMode,
                        // 'gap-32 max-xl:gap-28': !isRotaryMode,
                    },
                )}
            >
                <GoTo wpos={wpos} units={preferredUnits} disabled={!canClick} />

                {isConnected && homingEnabled && (
                    <RapidPositionButtons disabled={!canClick} />
                )}

                <Parking
                    disabled={!canClick}
                    isConnected={isConnected}
                    homingEnabled={homingEnabled}
                />
            </div>
            <div className="w-full flex flex-row justify-between px-3 max-xl:px-5 max-xl:-mt-[4px] max-xl:-mb-[4px]">
                <Label>
                    {homingMode
                        ? t('workspace:dro.labels.home')
                        : t('workspace:dro.labels.zero')}
                </Label>
                <Label>{t('workspace:dro.labels.goTo')}</Label>
            </div>
            <div className="flex flex-col w-full gap-1 portrait:gap-2 space-between">
                <AxisRow
                    label={'X'}
                    axis={'X'}
                    mpos={mpos.x}
                    wpos={wpos.x}
                    disabled={!canClick}
                    homingMode={homingMode}
                    zeroRange={zeroRange('x')}
                />
                <AxisRow
                    label={'Y'}
                    axis={'Y'}
                    mpos={mpos.y}
                    wpos={wpos.y}
                    disabled={!canClick || isRotaryMode}
                    homingMode={homingMode}
                    disablePositionUpdate={isRotaryMode}
                    zeroRange={isRotaryMode ? null : zeroRange('y')}
                />
                <AxisRow
                    label={'Z'}
                    axis={'Z'}
                    mpos={mpos.z}
                    wpos={wpos.z}
                    disabled={!canClick}
                    homingMode={homingMode}
                    disableGotoZero={isRotaryMode}
                    zeroRange={zeroRange('z')}
                />
                {(isRotaryMode ||
                    (rotaryFunctionsEnabled && axes.includes('A')) ||
                    useAaxisForGrbl) && (
                    <AxisRow
                        label={'A'}
                        axis={isRotaryMode ? 'Y' : 'A'}
                        mpos={isRotaryMode ? mpos.y : mpos.a}
                        wpos={isRotaryMode ? wpos.y : wpos.a}
                        disabled={!canClick}
                        homingMode={homingMode}
                    />
                )}
            </div>
            <div className="flex flex-row justify-between w-full max-xl:scale-95 mt-2 max-xl:mt-1 items-center">
                {!shouldWarnZero ? (
                    <Button
                        tooltip={{
                            content: t('workspace:dro.zeroAll.tooltip'),
                            side: 'left',
                        }}
                        text={t('workspace:dro.zeroAll.button')}
                        icon={<VscTarget className="w-5 h-5" />}
                        onClick={() => {
                            zeroAllAxes();
                            posthog?.capture('zero_all_axes');
                        }}
                        disabled={!canClick}
                        aria-label={t('workspace:dro.zeroAll.ariaLabel')}
                        size="responsive"
                    />
                ) : (
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button
                                text={t('workspace:dro.zeroAll.button')}
                                icon={<VscTarget className="w-5 h-5" />}
                                disabled={!canClick}
                                aria-label={t(
                                    'workspace:dro.zeroAll.ariaLabel',
                                )}
                                size="responsive"
                            />
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-white">
                            <AlertDialogHeader>
                                <AlertDialogTitle>
                                    {t('workspace:dro.zeroAll.confirmTitle')}
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                    {t('workspace:dro.zeroAll.confirmContent')}
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>
                                    {t('common:actions.cancel')}
                                </AlertDialogCancel>
                                <AlertDialogAction
                                    onClick={() => {
                                        zeroAllAxes();
                                        posthog?.capture('zero_all_axes', {
                                            with_warning: true,
                                        });
                                    }}
                                >
                                    {t('common:actions.continue')}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}
                {homingEnabled && (
                    <HomingSwitch
                        onChange={toggleHoming}
                        homingValue={homingMode}
                        disabled={!canClick}
                        singleAxisHoming={singleAxisHoming}
                    />
                )}

                <Button
                    variant="alt"
                    onClick={() => {
                        goXYAxes();
                        posthog?.capture(
                            isRotaryMode ? 'go_to_xa_axes' : 'go_to_xy_axes',
                        );
                    }}
                    disabled={!canClick}
                    tooltip={{
                        content: t('workspace:dro.goToXY.tooltip'),
                        side: 'bottom',
                    }}
                    aria-label={
                        isRotaryMode
                            ? t('workspace:dro.goToXY.ariaLabelXA')
                            : t('workspace:dro.goToXY.ariaLabelXY')
                    }
                    size="responsive"
                >
                    <span className="font-mono text-lg">
                        {isRotaryMode ? 'XA' : 'XY'}
                    </span>
                </Button>
            </div>
        </div>
    );
}

export default connect((redux) => {
    const mposController = get(redux, 'controller.mpos', defaultDROPosition);
    const wposController = get(redux, 'controller.wpos', defaultDROPosition);
    const axes: AxesArray = get(redux, 'controller.state.axes.axes', [
        'X',
        'Y',
        'Z',
    ]);
    const settings = get(redux, 'controller.settings.settings', {});
    const homingValue = Number(get(settings, '$22', 0));
    const homingEnabled = homingValue > 0;
    const singleAxisValue = homingValue & 2;
    const singleAxisHoming = singleAxisValue > 0;
    const preferredUnits = store.get('workspace.units', METRIC_UNITS);
    const unitLabel = preferredUnits === METRIC_UNITS ? 'mm' : 'in';

    const workflowState = get(redux, 'controller.workflow.state', 'idle');
    const activeState = get(
        redux,
        'controller.state.status.activeState',
        'Idle',
    );
    const isConnected = get(redux, 'connection.isConnected', false);

    return {
        isConnected,
        homingEnabled,
        axes,
        wposController,
        mposController,
        unitLabel,
        workflowState,
        activeState,
        singleAxisHoming,
    };
})(DRO);
