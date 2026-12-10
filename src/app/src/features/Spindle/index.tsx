import Widget from 'app/components/Widget';
import type { UNITS_EN, UNITS_GCODE } from 'app/definitions/general';
import { ATCI_SUPPORTED_VERSION } from 'app/features/ATC/utils/ATCiConstants.ts';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import controller from 'app/lib/controller';
import { firmwarePastVersion } from 'app/lib/firmwareSemver.ts';
import { convertToImperial } from 'app/lib/units';
import store from 'app/store';
import reduxStore from 'app/store/redux';
import {
    clearSpindles,
    updatePartialControllerSettings,
} from 'app/store/redux/slices/controller.slice';
import debounce from 'lodash/debounce';
import findIndex from 'lodash/findIndex';
import get from 'lodash/get';
import posthog from 'posthog-js';
import pubsub from 'pubsub-js';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, shallowEqual } from 'react-redux';
import {
    GRBL,
    GRBL_ACTIVE_STATE_IDLE,
    GRBLHAL,
    IMPERIAL_UNITS,
    LASER_MODE,
    SPINDLE_LASER_CATEGORY,
    SPINDLE_MODE,
    WORKFLOW_STATE_RUNNING,
} from '../../constants';
import { round, roundMetric } from '../../lib/rounding';
import WidgetConfig from '../WidgetConfig/WidgetConfig';
import LaserControls from './components/LaserControls';
import ModalToggle from './components/ModalToggle';
import SpindleControls from './components/SpindleControls';
import SpindleSelector from './components/SpindleSelector';
import type { SendM5Type, SPINDLE_LASER_T } from './definitions';

interface SpindleState {
    minimized: boolean;
    isFullscreen: boolean;
    canClick: boolean;
    mode: SPINDLE_LASER_T;
    spindleSpeed: number;
    laser: {
        duration: number;
        power: number;
        maxPower: number;
    };
    spindleMax: number;
    spindleMin: number;
}

const SLB_LASERS = ['SLB_LASER', 'PWM2'];

const SpindleWidget = () => {
    const dispatch = useDispatch();
    const config = new WidgetConfig('spindle');

    const [state, setState] = useState<SpindleState>(() => ({
        minimized: config.get('minimized', false),
        isFullscreen: false,
        canClick: true,
        mode: config.get('mode', ''),
        spindleSpeed: config.get('speed', 1000),
        laser: config.get('laser', { duration: 0, power: 0, maxPower: 0 }),
        spindleMax: config.get('spindleMax', 0),
        spindleMin: config.get('spindleMin', 0),
    }));

    const stateRef = useRef<SpindleState>(state);

    const {
        workflow,
        isConnected,
        controllerState,
        controllerType,
        spindleModal,
        spindleMin,
        spindleMax,
        laserAsSpindle,
        hasLaserSetting,
        wcs,
        wpos,
        units,
        availableSpindles,
        $13,
        laserMax,
        laserMin,
        laserXOffset,
        laserYOffset,
    } = useTypedSelector(
        (state) => ({
            workflow: state.controller.workflow,
            isConnected: state.connection.isConnected ?? false,
            controllerState: state.controller.state ?? {},
            controllerType: state.controller.type ?? 'grbl',
            spindleModal: state.controller.modal.spindle ?? 'M5',
            spindleMin: Number(state.controller.settings.settings.$31 ?? 1000),
            spindleMax: Number(state.controller.settings.settings.$30 ?? 30000),
            laserAsSpindle: Number(state.controller.settings.settings.$32 ?? 0),
            hasLaserSetting:
                state.controller.settings.settings.$32 !== undefined,
            wcs: state.controller.modal.wcs ?? '',
            wpos: state.controller.wpos ?? { x: 0, y: 0 },
            units: state.controller.modal.units ?? {},
            availableSpindles: state.controller.spindles ?? [],
            $13: state.controller.settings.settings.$13 ?? '0',
            laserMax: Number(state.controller.settings.settings.$730 ?? 255),
            laserMin: Number(state.controller.settings.settings.$731 ?? 0),
            laserXOffset: Number(
                state.controller.settings.settings.$770 ??
                    state.controller.settings.settings.$741 ??
                    0,
            ),
            laserYOffset: Number(
                state.controller.settings.settings.$771 ??
                    state.controller.settings.settings.$742 ??
                    0,
            ),
        }),
        shallowEqual,
    );

    const [isLaserOn, setIsLaserOn] = useState<boolean>(false);
    const [isSpindleOn, setIsSpindleOn] = useState<boolean>(false);
    const pendingSpindleIdRef = useRef<string | number | null>(null);
    const lastKnownSpindleRef = useRef<{
        label: string;
        id: string | number;
        enabled: boolean;
        capabilities: string;
        laser: boolean;
        raw: string;
        order: number;
    } | null>(null);

    const fallbackSpindle = {
        label: 'Default Spindle',
        id: '0',
        enabled: true,
        capabilities: '',
        laser: false,
        raw: '',
        order: 0,
    };

    const enabledSpindle = availableSpindles.find((s) => s.enabled) ?? null;
    const pendingSpindle =
        pendingSpindleIdRef.current !== null
            ? (availableSpindles.find(
                  (s) => s.id === pendingSpindleIdRef.current,
              ) ?? null)
            : null;
    const spindle =
        enabledSpindle ??
        pendingSpindle ??
        lastKnownSpindleRef.current ??
        fallbackSpindle;

    // if connected and $32 is populated, check $32 (aka laserAsSpindle)
    // otherwise use the saved setting
    const displayedMode: SPINDLE_LASER_T =
        isConnected && hasLaserSetting
            ? laserAsSpindle
                ? LASER_MODE
                : SPINDLE_MODE
            : state.mode === LASER_MODE
              ? LASER_MODE
              : SPINDLE_MODE;
    const displayedModeRef = useRef<SPINDLE_LASER_T>(displayedMode);
    displayedModeRef.current = displayedMode;

    useEffect(() => {
        const tokens = [
            pubsub.subscribe(
                'laser:updated',
                (_: string, data: Partial<SpindleState['laser']>) => {
                    setState((prevState) => ({
                        ...prevState,
                        laser: { ...prevState.laser, ...data },
                    }));
                },
            ),
            pubsub.subscribe(
                'spindle:updated',
                (
                    _: string,
                    data: { spindleMax: number; spindleMin: number },
                ) => {
                    setState((prevState) => ({
                        ...prevState,
                        spindleMax: data.spindleMax,
                        spindleMin: data.spindleMin,
                    }));
                },
            ),
        ];

        return () => {
            tokens.forEach((token) => pubsub.unsubscribe(token));
        };
    }, []);

    useEffect(() => {
        config.set('laser.duration', state.laser.duration);
        config.set('laser.power', state.laser.power);
        config.set('mode', state.mode);
        config.set('minimized', state.minimized);

        if (state.mode === SPINDLE_MODE && !laserAsSpindle) {
            let newSpindleSpeed = state.spindleSpeed;
            if (state.spindleSpeed > spindleMax) {
                newSpindleSpeed = spindleMax;
            } else if (state.spindleSpeed < spindleMin) {
                newSpindleSpeed = spindleMin;
            }
            config.set('speed', newSpindleSpeed);
            updateSpindleSpeed(newSpindleSpeed);
        }

        if (
            spindleMax !== state.spindleMax ||
            spindleMin !== state.spindleMin
        ) {
            setState((prev) => ({
                ...prev,
                spindleMax,
                spindleMin,
            }));
        }
    }, [state, laserAsSpindle, spindleMax, spindleMin]);

    useEffect(() => {
        stateRef.current = state;
    }, [state]);

    // The saved mode in settings and $32 can drift apart
    // (ex. connecting to a new machine with a diff $32)
    // so resync the saved mode and let the visualizer redraw
    useEffect(() => {
        if (!isConnected || !hasLaserSetting) {
            return;
        }
        if (stateRef.current.mode !== displayedModeRef.current) {
            setState((prevState) => ({
                ...prevState,
                mode: displayedModeRef.current,
            }));
            pubsub.publish('spindle:mode', displayedModeRef.current);
        }
    }, [isConnected, hasLaserSetting, laserAsSpindle]);

    useEffect(() => {
        if (enabledSpindle) {
            lastKnownSpindleRef.current = enabledSpindle;
            if (pendingSpindleIdRef.current === enabledSpindle.id) {
                pendingSpindleIdRef.current = null;
            }
            return;
        }

        if (pendingSpindle) {
            lastKnownSpindleRef.current = pendingSpindle;
        }
    }, [enabledSpindle, pendingSpindle]);

    useEffect(() => {
        if (!isConnected) {
            pendingSpindleIdRef.current = null;
            lastKnownSpindleRef.current = null;
        }
    }, [isConnected]);

    const updateSpindleSpeed = useCallback(
        (speed: number) => {
            if (state.spindleSpeed !== speed) {
                setState((prevState) => ({
                    ...prevState,
                    spindleSpeed: speed,
                }));
                if (isSpindleOn) {
                    debounceSpindleSpeed(speed);
                }
            }
        },
        [state.spindleSpeed, isSpindleOn],
    );

    const debounceSpindleSpeed = useCallback(
        debounce((speed: number) => {
            controller.command('spindlespeed:change', speed);
        }, 300),
        [],
    );

    const debounceLaserPower = useCallback(
        debounce((power: number, maxPower: number) => {
            controller.command('laserpower:change', power, maxPower);
        }, 300),
        [],
    );

    const updateControllerSettings = useCallback(
        (max: number, min: number, mode: string) => {
            dispatch(
                updatePartialControllerSettings({
                    $30: max.toString(),
                    $31: min.toString(),
                    $32: `${mode}`,
                }),
            );
        },
        [dispatch],
    );

    const canClick = useCallback((): boolean => {
        if (!isConnected) return false;
        if (workflow.state === WORKFLOW_STATE_RUNNING) return false;
        if (![GRBL, GRBLHAL].includes(controllerType)) return false;

        const activeState = controllerState?.status?.activeState;
        return activeState === GRBL_ACTIVE_STATE_IDLE;
    }, [
        isConnected,
        workflow.state,
        controllerType,
        controllerState?.status?.activeState,
    ]);

    const canClickShortcut = (): boolean => {
        const isConnected = get(
            reduxStore.getState(),
            'connection.isConnected',
        );
        const workflow = get(reduxStore.getState(), 'controller.workflow');
        const controllerType = get(reduxStore.getState(), 'controller.type');
        const controllerState = get(reduxStore.getState(), 'controller.state');

        if (!isConnected) return false;
        if (workflow.state === WORKFLOW_STATE_RUNNING) return false;
        if (![GRBL, GRBLHAL].includes(controllerType)) return false;

        const activeState = controllerState?.status?.activeState;
        return activeState === GRBL_ACTIVE_STATE_IDLE;
    };

    const getSpindleActiveState = useCallback((): boolean => {
        return spindleModal !== 'M5';
    }, [spindleModal]);

    const getLaserOffsetCode = (preferredUnits: UNITS_GCODE | UNITS_EN) => {
        const laser = config.get('laser', {
            minPower: 0,
            maxPower: 0,
        });

        setState((prevState) => ({
            ...prevState,
            laser,
        }));
        let { xOffset, yOffset } = laser;

        // If using grblHAL AND SLB_LASER, use the eeprom laser offset values
        if (controllerType === GRBLHAL) {
            xOffset = laserXOffset;
            yOffset = laserYOffset;
        }

        if (preferredUnits === 'G20') {
            xOffset = convertToImperial(xOffset);
            yOffset = convertToImperial(yOffset);
        } else {
            xOffset = roundMetric(xOffset);
            yOffset = roundMetric(yOffset);
        }
        const [xoffsetAdjusted, yOffsetAdjusted] =
            actions.calculateAdjustedOffsets(xOffset, yOffset, preferredUnits);

        const currentWCS = actions.getWCS();

        let offsetQuery = [];
        if (xOffset === 0 && yOffset !== 0) {
            offsetQuery = [`G10 L20 P${currentWCS} Y${yOffsetAdjusted}`];
        } else if (xOffset !== 0 && yOffset === 0) {
            offsetQuery = [`G10 L20 P${currentWCS} X${xoffsetAdjusted}`];
        } else if (xOffset !== 0 && yOffset !== 0) {
            offsetQuery = [
                `G10 L20 P${currentWCS} X${xoffsetAdjusted} Y${yOffsetAdjusted}`,
            ];
        } else {
            offsetQuery = [''];
        }
        return offsetQuery;
    };

    const enableSpindleMode = () => {
        const preferredUnits =
            store.get('workspace.units') === IMPERIAL_UNITS ? 'G20' : 'G21';
        const active = getSpindleActiveState();

        // get previously saved spindle values
        const prevSpindleMin = config.get('spindleMin', 0);
        const prevSpindleMax = config.get('spindleMax', 0);

        availableSpindles.forEach((o) => {
            console.log(SLB_LASERS.includes(o.label));
        });
        const SLBLaserExists =
            controllerType === GRBLHAL &&
            findIndex(availableSpindles, (o) =>
                SLB_LASERS.includes(o.label),
            ) !== -1;

        // save current laser values if laser spindle doesnt exist
        if (!SLBLaserExists) {
            const laser = config.get('laser', {
                maxPower: 0,
                minPower: 0,
            });
            laser.maxPower = spindleMax;
            laser.minPower = spindleMin;
            config.set('laser', laser);
        }

        const powerCommands = SLBLaserExists
            ? []
            : [`$30=${prevSpindleMax}`, `$31=${prevSpindleMin}`];

        if (active) {
            setIsSpindleOn(false);
            controller.command('gcode', 'M5');
            //this.setInactive();
        }
        const commands = [
            preferredUnits,
            ...actions.getSpindleOffsetCode(preferredUnits),
            ...powerCommands,
            '$32=0',
            units,
        ];

        // only update max/min if slb laser doesnt exist
        if (!SLBLaserExists) {
            updateControllerSettings(prevSpindleMax, prevSpindleMin, '0');
        } else {
            // update only laser/spindle mode eeprom if slb laser exists
            dispatch(
                updatePartialControllerSettings({
                    $32: '0',
                }),
            );
        }

        controller.command('gcode', commands);
    };

    const enableLaserMode = () => {
        const preferredUnits =
            store.get('workspace.units') === IMPERIAL_UNITS ? 'G20' : 'G21';
        const active = getSpindleActiveState();

        // get previously saved laser values
        const laser = config.get('laser', {
            minPower: 0,
            maxPower: 0,
        });
        const { minPower, maxPower } = laser;

        const SLBLaserExists = controllerType === GRBLHAL;

        // save current spindle values if laser spindle doesnt exist
        if (!SLBLaserExists) {
            config.set('spindleMin', spindleMin);
            config.set('spindleMax', spindleMax);
        }

        const powerCommands = SLBLaserExists
            ? []
            : [`$30=${maxPower}`, `$31=${minPower}`];

        if (active) {
            setIsLaserOn(false);
            controller.command('gcode', 'M5');
        }
        const commands = [
            preferredUnits,
            ...getLaserOffsetCode(preferredUnits),
            ...powerCommands,
            '$32=1',
            units,
        ];

        // only update max/min if slb laser doesnt exist
        if (!SLBLaserExists) {
            updateControllerSettings(maxPower, minPower, '1');
        } else {
            // update only laser/spindle mode eeprom if slb laser exists
            dispatch(
                updatePartialControllerSettings({
                    $32: '1',
                }),
            );
        }
        controller.command('gcode', commands);
    };

    // refresh spindle list if it didn't populate
    const refreshSpindles = () => {
        if (availableSpindles.length === 0) {
            const spindleCommand = firmwarePastVersion(ATCI_SUPPORTED_VERSION)
                ? '$spindlesh'
                : '$spindles';
            controller.writeln(spindleCommand);
        }
    };

    const actions = {
        handleModeToggle: () => {
            // flip from what the toggle shows, not from the saved mode
            const newMode =
                displayedModeRef.current === LASER_MODE
                    ? SPINDLE_MODE
                    : LASER_MODE;
            setState((prevState) => ({ ...prevState, mode: newMode }));
            if (newMode === SPINDLE_MODE) {
                enableSpindleMode();
            } else {
                enableLaserMode();
            }
            // make the visualizer reparse
            pubsub.publish('spindle:mode', newMode);

            posthog?.capture('spindle_mode_changed', { mode: newMode });
        },
        sendM3: () => {
            setIsSpindleOn(true);
            controller.command('gcode', `M3 S${stateRef.current.spindleSpeed}`);

            posthog?.capture('spindle_forward');
        },
        sendM4: () => {
            setIsSpindleOn(true);
            controller.command('gcode', `M4 S${stateRef.current.spindleSpeed}`);

            posthog?.capture('spindle_reverse');
        },
        sendM5: ({
            type = 'spindle',
            ignorePosthog = false,
        }: SendM5Type = {}) => {
            setIsLaserOn(false);
            setIsSpindleOn(false);
            controller.command('gcode', 'M5 S0');

            if (!ignorePosthog) posthog?.capture(`${type}_stopped`);
        },
        sendLaserM3: () => {
            const laserMaxx =
                controller.type === GRBLHAL
                    ? laserMax
                    : stateRef.current.laser.maxPower;
            const laserPower = laserMaxx * (stateRef.current.laser.power / 100);

            setIsLaserOn(true);
            controller.command('gcode', `G1F1 M3 S${laserPower}`);

            posthog?.capture('laser_on');
        },
        handleSpindleSpeedChange: (value: number) => {
            if (isSpindleOn) {
                debounceSpindleSpeed(value);
            }
            setState((prevState) => ({ ...prevState, spindleSpeed: value }));
        },
        handleLaserPowerChange: (value: number) => {
            if (isLaserOn) {
                debounceLaserPower(
                    value,
                    controller.type === GRBLHAL
                        ? laserMax
                        : state.laser.maxPower,
                );
            }
            setState((prevState) => ({
                ...prevState,
                laser: { ...prevState.laser, power: value },
            }));
        },
        handleLaserDurationChange: (e: React.ChangeEvent<HTMLInputElement>) => {
            const value = Math.abs(Number(e.target.value) || 0);
            setState((prevState) => ({
                ...prevState,
                laser: { ...prevState.laser, duration: value },
            }));
        },
        runLaserTest: () => {
            const { power, duration } = state.laser;
            const maxPower =
                controller.type === GRBLHAL ? laserMax : state.laser.maxPower;
            controller.command('lasertest:on', power, duration, maxPower);
            setTimeout(() => {
                actions.sendM5({ type: 'laser', ignorePosthog: true }); // ignore posthog capture, adds unecessary extra laser_stopped event
            }, duration * 1000);

            posthog?.capture('laser_test_run', { power, duration });
        },
        runShortcutLaserTest: () => {
            const { power, duration } = stateRef.current.laser;
            const maxPower =
                controller.type === GRBLHAL
                    ? laserMax
                    : stateRef.current.laser.maxPower;

            controller.command('lasertest:on', power, duration, maxPower);
            setTimeout(() => {
                actions.sendM5({ type: 'laser' });
            }, duration * 1000);
        },
        handleHALSpindleSelect: (selectedSpindle: {
            label: string;
            value: string | number;
        }) => {
            pendingSpindleIdRef.current = selectedSpindle.value;
            dispatch(clearSpindles());
            const isModernFirmware = firmwarePastVersion(
                ATCI_SUPPORTED_VERSION,
            );

            const spindleCommand = isModernFirmware
                ? '$spindlesh'
                : '$spindles';

            controller.command('gcode', [
                `M104 Q${selectedSpindle.value}`,
                `${spindleCommand}`,
            ]);

            posthog?.capture('spindle_selected', {
                spindle: selectedSpindle.label,
            });
        },
        getSpindleOffsetCode(preferredUnits: UNITS_GCODE | UNITS_EN): string[] {
            const laser = config.get('laser', {
                maxPower: 0,
                minPower: 0,
            });

            setState((prevState) => ({
                ...prevState,
                laser,
            }));

            let offsetQuery = [];

            let { xOffset, yOffset } = laser;

            // If using grblHAL AND SLB_LASER, use the eeprom laser offset values
            if (controllerType === GRBLHAL) {
                xOffset = laserXOffset;
                yOffset = laserYOffset;
            }

            xOffset = Number(xOffset) * -1;
            yOffset = Number(yOffset) * -1;
            if (preferredUnits === 'G20') {
                xOffset = convertToImperial(xOffset);
                yOffset = convertToImperial(yOffset);
            } else {
                xOffset = roundMetric(xOffset);
                yOffset = roundMetric(yOffset);
            }

            const currentWCS = actions.getWCS();

            const [xoffsetAdjusted, yOffsetAdjusted] =
                actions.calculateAdjustedOffsets(
                    xOffset,
                    yOffset,
                    preferredUnits,
                );
            if (xOffset === 0 && yOffset !== 0) {
                offsetQuery = [`G10 L20 P${currentWCS} Y${yOffsetAdjusted}`];
            } else if (xOffset !== 0 && yOffset === 0) {
                offsetQuery = [`G10 L20 P${currentWCS} X${xoffsetAdjusted}`];
            } else if (xOffset !== 0 && yOffset !== 0) {
                offsetQuery = [
                    `G10 L20 P${currentWCS} X${xoffsetAdjusted} Y${yOffsetAdjusted}`,
                ];
            } else {
                offsetQuery = [''];
            }

            return offsetQuery;
        },
        // Take into account the current wpos when setting offsets
        calculateAdjustedOffsets(
            xOffset: number,
            yOffset: number,
            units: UNITS_GCODE | UNITS_EN,
        ): [number, number] {
            let { x, y } = wpos;

            if ($13 === '1' || units === 'G20') {
                units = 'G20';
                x /= 25.4;
                y /= 25.4;
            }
            return [
                round(Number(x) + Number(xOffset), units),
                round(Number(y) + Number(yOffset), units),
            ];
        },
        getWCS(): number {
            const p: number =
                {
                    G54: 1,
                    G55: 2,
                    G56: 3,
                    G57: 4,
                    G58: 5,
                    G59: 6,
                }[wcs] || 0;

            return p;
        },
    };

    const subscribe = () => {
        return [
            pubsub.subscribe('shortcut:TOGGLE_SPINDLE_LASER_MODE', () => {
                if (!canClickShortcut()) {
                    return;
                }
                actions.handleModeToggle();
            }),
            pubsub.subscribe('shortcut:CW_LASER_ON', () => {
                if (!canClickShortcut()) {
                    return;
                }
                stateRef.current.mode === LASER_MODE
                    ? actions.sendLaserM3()
                    : actions.sendM3();
            }),
            pubsub.subscribe('shortcut:CCW_LASER_TEST', () => {
                if (!canClickShortcut()) {
                    return;
                }
                stateRef.current.mode === LASER_MODE
                    ? actions.runShortcutLaserTest()
                    : actions.sendM4();
            }),
            pubsub.subscribe('shortcut:STOP_LASER_OFF', () => {
                if (!canClickShortcut()) {
                    return;
                }
                actions.sendM5({ type: 'laser' });
            }),
        ];
    };

    useEffect(() => {
        const tokens = subscribe();
        return () => {
            tokens.forEach((token) => {
                pubsub.unsubscribe(token);
            });
        };
    }, []);

    // const active = getSpindleActiveState();

    const givenMode = laserAsSpindle ? LASER_MODE : SPINDLE_MODE;

    return (
        <Widget>
            <div className="flex flex-col gap-2 justify-center items-center h-full">
                <div className="flex gap-2 justify-center w-full">
                    <ModalToggle
                        mode={givenMode}
                        onChange={actions.handleModeToggle}
                        disabled={!canClick()}
                    />
                    {controllerType === GRBLHAL && (
                        <SpindleSelector
                            onMenuOpen={refreshSpindles}
                            spindles={availableSpindles}
                            onChange={actions.handleHALSpindleSelect}
                            spindle={spindle}
                            disabled={!canClick()}
                        />
                    )}
                </div>
                {!laserAsSpindle ? (
                    <SpindleControls
                        state={state}
                        actions={actions}
                        canClick={canClick()}
                        isConnected={isConnected}
                    />
                ) : (
                    <LaserControls
                        state={state}
                        actions={actions}
                        canClick={canClick()}
                        isConnected={isConnected}
                    />
                )}
            </div>
        </Widget>
    );
};

export default SpindleWidget;
