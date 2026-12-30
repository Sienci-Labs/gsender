import { usePostHog } from '@posthog/react';
import type { GRBL_ACTIVE_STATES_T } from 'app/definitions/general';
import useShuttleEvents from 'app/hooks/useShuttleEvents';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import { useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import useKeybinding from 'app/lib/useKeybinding';
import type { WORKFLOW_STATES_T } from 'app/store/definitions';
import reduxStore, { type RootState } from 'app/store/redux';
import cx from 'classnames';
import get from 'lodash/get';
import includes from 'lodash/includes';
import pubsub from 'pubsub-js';
import {
    type ComponentType,
    type JSX,
    type ReactNode,
    useEffect,
    useState,
} from 'react';
import { FiOctagon } from 'react-icons/fi';
import { IoPlayOutline } from 'react-icons/io5';
import { PiPause } from 'react-icons/pi';
import {
    CARVING_CATEGORY,
    GRBL,
    GRBL_ACTIVE_STATE_CHECK,
    GRBL_ACTIVE_STATE_HOLD,
    GRBL_ACTIVE_STATE_IDLE,
    GRBL_ACTIVE_STATE_JOG,
    GRBL_ACTIVE_STATE_RUN,
    GRBLHAL,
    type MACHINE_CONTROL_BUTTONS,
    PAUSE,
    START,
    STOP,
    WORKFLOW_STATE_IDLE,
    WORKFLOW_STATE_PAUSED,
    WORKFLOW_STATE_RUNNING,
} from '../../constants';
import { runOutline } from './OutlineButton';

type MACHINE_CONTROL_BUTTONS_T =
    (typeof MACHINE_CONTROL_BUTTONS)[keyof typeof MACHINE_CONTROL_BUTTONS];

interface ControlButtonProps {
    type: MACHINE_CONTROL_BUTTONS_T;
    workflow: { state: WORKFLOW_STATES_T };
    activeState: GRBL_ACTIVE_STATES_T;
    isConnected: boolean;
    fileLoaded: boolean;
    validateATC?: () => [
        boolean,
        {
            type: string;
            title: string;
            body: JSX.Element;
        },
    ];
    onStop?: () => void;
    /** Pendant carve screen look; the default is the desktop button. */
    variant?: 'default' | 'pendantCompact';
    /** Replaces the Start/Pause/Stop label (e.g. "Resume"). */
    labelOverride?: string;
    /** pendantCompact only: renders the button through this component
     * instead of a plain <button> (the pendant passes a hold-to-confirm
     * button). It receives the action as `onActivate`. */
    ButtonComponent?: ComponentType<{
        onActivate: () => void;
        disabled?: boolean;
        className?: string;
        children: ReactNode;
    }>;
}

interface Message {
    [key: MACHINE_CONTROL_BUTTONS_T]: string;
}

interface Icons {
    [key: MACHINE_CONTROL_BUTTONS_T]: React.ReactNode;
}

interface OnClick {
    [key: MACHINE_CONTROL_BUTTONS_T]: () => void;
}

const ControlButton: React.FC<ControlButtonProps> = ({
    type,
    workflow,
    activeState,
    isConnected,
    fileLoaded,
    onStop,
    validateATC,
    variant = 'default',
    labelOverride,
    ButtonComponent,
}) => {
    const posthog = usePostHog();
    const { t } = useAppTranslation();
    const [isRunningSDFile, setIsRunningSDFile] = useState<boolean>(false);
    // If we have a name, we a running a SD file - convert to boolean in following useEffect
    const sdRunReported = useTypedSelector(
        (state: RootState) => state.controller.state.status?.SD?.name,
    );
    useEffect(() => {
        if (sdRunReported !== null && sdRunReported !== undefined) {
            setIsRunningSDFile(true);
        } else {
            setIsRunningSDFile(false);
        }
    }, [sdRunReported]);

    function canRun(
        reduxActiveState?: GRBL_ACTIVE_STATES_T,
        reduxWorkflow?: { state: WORKFLOW_STATES_T },
    ) {
        const currentActiveState = reduxActiveState || activeState;
        const currentWorkflow = reduxWorkflow || workflow;
        const { state } = currentWorkflow;
        return (
            !isRunningSDFile &&
            (currentActiveState === GRBL_ACTIVE_STATE_IDLE ||
                currentActiveState === GRBL_ACTIVE_STATE_HOLD ||
                currentActiveState === GRBL_ACTIVE_STATE_CHECK) &&
            state !== WORKFLOW_STATE_RUNNING
        );
    }

    function canPause(
        reduxActiveState?: GRBL_ACTIVE_STATES_T,
        reduxWorkflow?: { state: WORKFLOW_STATES_T },
    ) {
        const currentActiveState = reduxActiveState || activeState;
        const currentWorkflow = reduxWorkflow || workflow;
        const { state } = currentWorkflow;

        return (
            state === WORKFLOW_STATE_RUNNING &&
            currentActiveState === GRBL_ACTIVE_STATE_RUN
        );
    }

    function canStop(reduxWorkflow?: { state: WORKFLOW_STATES_T }) {
        const currentWorkflow = reduxWorkflow || workflow;
        const { state } = currentWorkflow;
        return includes([WORKFLOW_STATE_RUNNING, WORKFLOW_STATE_PAUSED], state);
    }

    const isDisabled = (): boolean => {
        if (!isConnected || !fileLoaded) {
            return true;
        } else if (
            (type === START && canRun()) ||
            (type === PAUSE && canPause()) ||
            (type === STOP && canStop())
        ) {
            return false;
        }
        return true;
    };

    const shortcutIsDisabled = () => {
        const isConnected = get(
            reduxStore.getState(),
            'connection.isConnected',
        );
        const fileLoaded = get(reduxStore.getState(), 'file.fileLoaded');
        const activeState = get(
            reduxStore.getState(),
            'controller.state.status.activeState',
        );
        const workflow = get(reduxStore.getState(), 'controller.workflow');

        if (!isConnected || !fileLoaded) {
            return true;
        } else if (
            (type === START && canRun(activeState, workflow)) ||
            (type === PAUSE && canPause(activeState, workflow)) ||
            (type === STOP && canStop(workflow))
        ) {
            return false;
        }
        return true;
    };

    const [disabled, setDisabled] = useState(isDisabled());

    useEffect(() => {
        setDisabled(isDisabled());
    });

    // only include the shortcut for the current button
    // it doesn't matter where runOutline goes, so I just put it with the start button
    const getShuttleEvent = () => {
        switch (type) {
            case 'START':
                return {
                    START_JOB: {
                        title: 'Start job',
                        keys: '~',
                        gamepadKeys: '9',
                        keysName: 'Start',
                        cmd: 'START_JOB',
                        payload: {
                            type: GRBL,
                        },
                        preventDefault: true,
                        isActive: true,
                        category: CARVING_CATEGORY,
                        callback: () => {
                            const activeState = get(
                                reduxStore.getState(),
                                'controller.state.status.activeState',
                            );
                            const workflow = get(
                                reduxStore.getState(),
                                'controller.workflow',
                            );

                            if (shortcutIsDisabled()) {
                                return;
                            }
                            handleRun(activeState, workflow);
                        },
                    },
                    RUN_OUTLINE: {
                        title: 'Run outline',
                        preventDefault: false,
                        isActive: true,
                        category: CARVING_CATEGORY,
                        keys: '',
                        cmd: 'RUN_OUTLINE',
                        callback: () => {
                            if (shortcutIsDisabled()) {
                                return;
                            }
                            // Same entry point as the Outline button, so
                            // lightweight mode outlines from the file bbox.
                            runOutline(posthog);
                        },
                    },
                };
            case 'PAUSE':
                return {
                    PAUSE_JOB: {
                        title: 'Pause job',
                        keys: '!',
                        gamepadKeys: '2',
                        keysName: 'X',
                        cmd: 'PAUSE_JOB',
                        payload: {
                            type: GRBL,
                        },
                        preventDefault: true,
                        isActive: true,
                        category: CARVING_CATEGORY,
                        callback: () => {
                            if (shortcutIsDisabled()) {
                                return;
                            }
                            handlePause();
                        },
                    },
                };
            case 'STOP':
                return {
                    STOP_JOB: {
                        title: 'Global Stop',
                        keys: '@',
                        gamepadKeys: '3',
                        keysName: 'Y',
                        cmd: 'STOP_JOB',
                        preventDefault: true,
                        isActive: true,
                        category: CARVING_CATEGORY,
                        callback: () => {
                            const activeState = get(
                                reduxStore.getState(),
                                'controller.state.status.activeState',
                            );
                            const firmwareType = get(
                                reduxStore.getState(),
                                'controller.type',
                            );
                            // if shortcut is disabled (aka job isnt running) it works as a jog stop shortcut
                            if (shortcutIsDisabled()) {
                                if (activeState === GRBL_ACTIVE_STATE_JOG) {
                                    return controller.command('jog:cancel');
                                }
                                if (activeState === GRBL_ACTIVE_STATE_IDLE) {
                                    return;
                                }
                                if (firmwareType === GRBLHAL) {
                                    return controller.command('reset:soft');
                                }
                                controller.command('reset');
                                return;
                            }
                            handleStop(activeState);
                        },
                    },
                };
        }
    };

    const shuttleControlEvents = getShuttleEvent();

    useShuttleEvents(shuttleControlEvents);
    useEffect(() => {
        useKeybinding(shuttleControlEvents);
    }, []);

    const handleRun = (
        reduxActiveState?: GRBL_ACTIVE_STATES_T,
        reduxWorkflow?: { state: WORKFLOW_STATES_T },
    ): void => {
        const currentActiveState = reduxActiveState || activeState;
        const currentWorkflow = reduxWorkflow || workflow;
        const { state } = currentWorkflow;

        console.assert(
            includes([WORKFLOW_STATE_IDLE, WORKFLOW_STATE_PAUSED], state) ||
                currentActiveState === GRBL_ACTIVE_STATE_HOLD,
        );

        if (
            state === WORKFLOW_STATE_PAUSED ||
            currentActiveState === GRBL_ACTIVE_STATE_HOLD
        ) {
            controller.command('gcode:resume');
            posthog?.capture('job_resumed', {
                active_state: currentActiveState,
            });
            return;
        }

        if (state === WORKFLOW_STATE_IDLE) {
            const [atcInvalid, payload] = validateATC();
            if (currentActiveState === GRBL_ACTIVE_STATE_CHECK) {
                controller.command('gcode', '%global.state.testWCS=modal.wcs'); // go in test wcs before starting
            }
            if (atcInvalid) {
                pubsub.publish('atc_validator', payload);
                return;
            }
            controller.command('gcode:start');
            return;
        }
    };
    const handlePause = (): void => {
        controller.command('gcode:pause');
        posthog?.capture('job_paused');
    };
    const handleStop = (reduxActiveState?: GRBL_ACTIVE_STATES_T): void => {
        const currentActiveState = reduxActiveState || activeState;
        // useLastRunningLine records where the job got to for Start From Line
        pubsub.publish('job:stopRequested');
        onStop?.();
        controller.command('gcode:stop', { force: true });
        posthog?.capture('job_stopped', { active_state: currentActiveState });
        if (currentActiveState === GRBL_ACTIVE_STATE_CHECK) {
            controller.command('gcode', '$C');
        }
    };

    const message: Message = {
        START: t('workspace:jobControl.start'),
        PAUSE: t('workspace:jobControl.pause'),
        STOP: t('workspace:jobControl.stop'),
    };

    const icons: Icons = {
        START: <IoPlayOutline className="text-4xl" />,
        PAUSE: <PiPause className="text-3xl" />,
        STOP: <FiOctagon className="text-3xl" />,
    };

    const compactIcons: Icons = {
        START: <IoPlayOutline className="text-lg" />,
        PAUSE: <PiPause className="text-lg" />,
        STOP: <FiOctagon className="text-lg" />,
    };

    const onClick: OnClick = {
        START: handleRun,
        PAUSE: handlePause,
        STOP: handleStop,
    };

    if (variant === 'pendantCompact') {
        const compactClass = cx(
            'flex items-center justify-center gap-2 w-[100px] h-[50px] shrink-0 rounded-md border border-black/30 shadow-[0_1px_2px_rgba(0,0,0,0.4)] font-mono text-[12.5px] font-bold uppercase tracking-[0.05em] transition-[colors,transform] duration-75 enabled:active:scale-[0.96]',
            {
                'bg-surface-raised text-content-disabled cursor-not-allowed':
                    disabled,
                'bg-state-run text-white': !disabled && type === START,
                'bg-state-pause text-white': !disabled && type === PAUSE,
                'bg-action-stop text-white': !disabled && type === STOP,
            },
        );
        const content = (
            <>
                {compactIcons[type]}
                <span>{labelOverride ?? message[type]}</span>
            </>
        );
        if (ButtonComponent) {
            return (
                <ButtonComponent
                    onActivate={() => onClick[type]()}
                    disabled={disabled}
                    className={compactClass}
                >
                    {content}
                </ButtonComponent>
            );
        }
        return (
            <button
                type="button"
                className={compactClass}
                onClick={() => {
                    onClick[type]();
                }}
                disabled={disabled}
            >
                {content}
            </button>
        );
    }

    return (
        <div className="flex justify-center items-center">
            <button
                type="button"
                className={cx(
                    'grid grid-cols-[1fr_2fr] gap-[1px] items-center portrait:h-14 h-12 max-xl:h-11 w-24 max-xl:w-22 portrait:w-28 px-2 text-base portrait:text-xl rounded border-solid border-gray-600 duration-150 ease-in-out',
                    '[box-shadow:_0.4px_0.4px_2px_2px_var(--tw-shadow-color)] shadow-gray-500',
                    {
                        'bg-gray-300 text-gray-600 dark:bg-surface-raised dark:text-content-muted cursor-not-allowed':
                            disabled,
                        'bg-green-600 dark:bg-green-700 text-white':
                            !disabled && type === START,
                        'bg-orange-400 dark:bg-orange-700 text-white':
                            !disabled && type === PAUSE,
                        'bg-red-500 dark:bg-red-700 text-white':
                            !disabled && type === STOP,
                    },
                )}
                onClick={() => {
                    // keep this anonymous function or it will pass the onclick event
                    onClick[type]();
                }}
                disabled={disabled}
            >
                {icons[type]}
                {labelOverride ?? message[type]}
            </button>
        </div>
    );
};

export default ControlButton;
