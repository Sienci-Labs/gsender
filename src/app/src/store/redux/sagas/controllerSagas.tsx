/*
 * Copyright (C) 2021 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */
import _get from 'lodash/get';
import _throttle from 'lodash/throttle';
import pubsub from 'pubsub-js';
import isElectron from 'is-electron';

import store from 'app/store';
import { store as reduxStore } from 'app/store/redux';
import controller from 'app/lib/controller';
import manualToolChange from 'app/wizards/manualToolchange';
import semiautoToolChange from 'app/wizards/semiautoToolchange';
import { determineFixedSensorInstructions } from 'app/lib/toolChangeUtils';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
// TODO: add worker types
// @ts-ignore
import VisualizeWorker from 'app/workers/Visualize.worker';
import {
    setActiveVisualizeJobId,
    shouldVisualize,
    visualizeResponse,
} from 'app/workers/Visualize.response';
import { isLaserMode } from 'app/lib/laserMode';
import { getVisualizerTheme } from 'app/lib/getVisualizerTheme';
import {
    RENDER_LOADING,
    RENDER_RENDERED,
    VISUALIZER_PRIMARY,
    VISUALIZER_SECONDARY,
    GRBL_ACTIVE_STATE_RUN,
    GRBL_ACTIVE_STATE_IDLE,
    GRBL_ACTIVE_STATE_HOLD,
    GRBL_ACTIVE_STATE_HOME,
    GRBL_ACTIVE_STATE_ALARM,
    FILE_TYPE,
    WORKSPACE_MODE,
    RENDER_NO_FILE,
    ALARM_ERROR_TYPES,
    ALARM,
    isHomingRequiredAlarm,
    ERROR,
    JOB_TYPES,
    JOB_STATUS,
    GRBL,
    LIGHTWEIGHT_OPTIONS,
    GRBL_ACTIVE_STATE_CHECK,
    METRIC_UNITS,
} from 'app/constants';
import {
    closeConnection,
    openConnection,
    scanNetwork,
    setConnectionState,
} from '../slices/connection.slice';
import { listPorts } from '../slices/connection.slice';
import {
    resetHoming,
    clearControllerState,
    updateControllerSettings,
    updateControllerState,
    updateFeederStatus,
    updateWorkflowState,
    addSpindle,
    clearSpindles,
    updateAlarmDescriptions,
    updateSettingsDescriptions,
    updateHomingFlag,
    updateHasHomed,
    updateSenderStatus,
    updateControllerType,
    addSDCardFileToList,
} from '../slices/controller.slice';
import {
    FILE_TYPE_T,
    PortInfo,
    SDCardFile,
    SerialPortOptions,
    WORKFLOW_STATES_T,
} from '../../definitions';
import { ControllerSettings } from '../../definitions';
import { FeederStatus } from 'app/lib/definitions/sender_feeder';
import {
    EEPROMDescriptions,
    FIRMWARE_TYPES_T,
    MachineProfile,
} from 'app/definitions/firmware';
import { BasicObject, GRBL_ACTIVE_STATES_T } from 'app/definitions/general';
import { TOOL } from 'app/lib/definitions/gcode_virtualization';
import { WORKSPACE_MODE_T } from 'app/workspace/definitions';
import { connectToLastDevice } from 'app/lib/connection';
import { updateWorkspaceMode } from 'app/lib/rotary';
import api from 'app/api';
import {
    unloadFileInfo,
    updateFileContent,
    updateFileProcessing,
    updateFileRenderState,
} from '../slices/fileInfo.slice';
import { setIpList } from '../slices/preferences.slice';
import { updateJobOverrides } from '../slices/visualizer.slice';
import { toast } from 'app/lib/toaster';
import { Job } from 'app/features/Stats/utils/StatContext';
import { updateToolchangeContext } from 'app/features/Helper/Wizard.tsx';
import { Spindle } from 'app/features/Spindle/definitions';
import { AlarmsErrors } from 'app/definitions/alarms_errors';
import { KeepoutToggle } from 'app/features/ATC/components/KeepOut/KeepOutToggle.tsx';
import get from 'lodash/get';
import posthog from 'posthog-js';

export function* initialize(): Generator<any, void, any> {
    let visualizeWorker: typeof VisualizeWorker | null = null;
    let visualizeJobId = 0;
    // let estimateWorker: EstimateWorker | null = null;
    let currentState: GRBL_ACTIVE_STATES_T = GRBL_ACTIVE_STATE_IDLE;
    let prevState: GRBL_ACTIVE_STATES_T = GRBL_ACTIVE_STATE_IDLE;
    let errors: any[] = [];
    let latestEstimateData: { estimates: number[]; estimatedTime: number } = {
        estimates: [],
        estimatedTime: 0,
    };
    let hasEstimateData = false;

    const getFileType = () => {
        if (isLaserMode()) return 'laser';

        if (store.get('workspace.mode') === WORKSPACE_MODE.ROTARY)
            return 'rotary';

        return 'mill';
    };

    const getMachineAnalyticsContext = () => {
        const state = reduxStore.getState();
        const firmware = _get(state, 'controller.type') || null;
        const machineProfile: MachineProfile | undefined = store.get(
            'workspace.machineProfile',
        );

        posthog.register({
            firmware,
            units: store.get('workspace.units', METRIC_UNITS),
            machine_profile: machineProfile?.name || null,
        });

        return {
            firmware,
            file_name: _get(state, 'file.name') || null,
            total_lines: _get(state, 'file.total') || 0,
        };
    };

    const clearEstimateDataCache = () => {
        latestEstimateData = {
            estimates: [],
            estimatedTime: 0,
        };
        hasEstimateData = false;
    };

    /* Health check - every 3 minutes */
    setInterval(
        () => {
            controller.healthCheck();
        },
        1000 * 60 * 3,
    );

    const updateJobStats = async (status: any) => {
        const controllerType = _get(reduxStore.getState(), 'controller.type');
        const port = _get(reduxStore.getState(), 'connection.port');
        const path = _get(reduxStore.getState(), 'file.path');

        try {
            let res = await api.jobStats.fetch();
            const jobStats = res.data;

            const job: Job = {
                id:
                    jobStats.jobs.length > 0
                        ? jobStats.jobs.length.toString()
                        : '0',
                type: JOB_TYPES.JOB,
                file: status.name,
                path: path,
                totalLines: status.total,
                port: port,
                controller: controllerType,
                startTime: new Date(status.startTime),
                endTime:
                    status.finishTime === 0
                        ? null
                        : new Date(status.finishTime),
                duration: status.elapsedTime,
                jobStatus: status.finishTime
                    ? JOB_STATUS.COMPLETE
                    : JOB_STATUS.STOPPED,
            };

            const newJobStats = {
                finishTime: status.finishTime,
                timeRunning: status.timeRunning,
                job: job,
            };

            api.jobStats.update(newJobStats);
            pubsub.publish('lastJob', job);
        } catch (error) {
            console.error(error);
        }
    };

    const updateMaintenanceTasks = async (status: any) => {
        try {
            let res = await api.maintenance.fetch();
            const tasks = res.data;
            let newTasks = tasks.map((task: any) => {
                let newTask = task;
                newTask.currentTime += status.timeRunning / 1000 / 3600;
                return newTask;
            });
            api.maintenance.update(newTasks);
        } catch (error) {
            console.error(error);
        }
    };

    const shouldVisualizeSVG = () => {
        return (
            store.get(
                'widgets.visualizer.liteOption',
                LIGHTWEIGHT_OPTIONS.LIGHT,
            ) === LIGHTWEIGHT_OPTIONS.LIGHT
        );
    };

    const parseGCode = async (
        content: string,
        size: number,
        name: string,
        visualizer: string,
    ) => {
        const reduxState = reduxStore.getState();
        const isLaser = isLaserMode();
        // Keep SVG path generation tied to lightweight option selection so
        // users can switch to SVG view instantly after a file is loaded.
        const shouldIncludeSVG = shouldVisualizeSVG();
        const profileWorker = store.get(
            'widgets.visualizer.debug.profileWorker',
            false,
        );
        const profileSampleEvery = Number(
            store.get('widgets.visualizer.debug.profileSampleEvery', 10000),
        );
        const accelerations = {
            xAccel: _get(reduxState, 'controller.settings.settings.$120'),
            yAccel: _get(reduxState, 'controller.settings.settings.$121'),
            zAccel: _get(reduxState, 'controller.settings.settings.$122'),
            aAccel: _get(reduxState, 'controller.settings.settings.$123'),
        };
        const maxFeedrates = {
            xMaxFeed: Number(
                _get(reduxState, 'controller.settings.settings.$110', 4000.0),
            ),
            yMaxFeed: Number(
                _get(reduxState, 'controller.settings.settings.$111', 4000.0),
            ),
            zMaxFeed: Number(
                _get(reduxState, 'controller.settings.settings.$112', 3000.0),
            ),
            aMaxFeed: Number(
                _get(reduxState, 'controller.settings.settings.$113', 3000.0),
            ),
        };
        const rotaryDiameterOffsetEnabled = store.get(
            'widgets.visualizer.rotaryDiameterOffsetEnabled',
            false,
        );
        const atcFlag: string = get(
            reduxStore,
            'controller.settings.info.NEWOPT.ATC',
            '0',
        );
        const atcEnabled = atcFlag === '1';

        // compare previous file data to see if it's a new file and we need to reparse
        let isNewFile = true;
        const fileData = _get(reduxState, 'file');
        const {
            content: prevContent,
            size: prevSize,
            name: prevName,
        } = fileData;
        if (content === prevContent && size === prevSize && name === prevName) {
            isNewFile = false;
        }

        if (isNewFile && visualizer !== VISUALIZER_SECONDARY) {
            const context = getMachineAnalyticsContext();
            posthog.capture('file_loaded', {
                firmware: context.firmware,
                file_name: name,
                file_size_bytes: size,
                file_type: getFileType(),
            });
        }

        // Ensure a previous parse worker does not continue emitting stale messages.
        visualizeWorker?.terminate();

        if (visualizer === VISUALIZER_SECONDARY) {
            reduxStore.dispatch(
                updateFileRenderState({ renderState: RENDER_LOADING }),
            );
            setTimeout(() => {
                const renderState = _get(
                    reduxStore.getState(), // pull from redux again so we have the current render state
                    'file.renderState',
                );
                if (renderState === RENDER_NO_FILE) {
                    reduxStore.dispatch(
                        updateFileRenderState({ renderState: RENDER_LOADING }),
                    );
                }
            }, 1000);

            const needsVisualization = shouldVisualize();

            if (needsVisualization) {
                visualizeWorker = new Worker(
                    new URL(
                        '../../../workers/Visualize.worker.ts',
                        import.meta.url,
                    ),
                    { type: 'module' },
                );
                visualizeWorker.onmessage = visualizeResponse;
                const jobId = ++visualizeJobId;
                setActiveVisualizeJobId(jobId);
                visualizeWorker.postMessage({
                    jobId,
                    content,
                    visualizer,
                    activeVisualizer: visualizer,
                    isSecondary: visualizer === VISUALIZER_SECONDARY,
                    isNewFile,
                    isLaser,
                    accelerations,
                    maxFeedrates,
                    atcEnabled,
                    rotaryDiameterOffsetEnabled,
                    theme: getVisualizerTheme(),
                    profile: profileWorker,
                    profileSampleEvery,
                });
            } else {
                reduxStore.dispatch(
                    updateFileRenderState({
                        renderState: RENDER_RENDERED,
                    }),
                );
            }

            return;
        }

        // Basic file content
        reduxStore.dispatch(updateFileContent({ content, size, name }));
        // sending gcode data to the visualizer
        // so it can save it and give it to the normal or svg visualizer

        // TODO: ensure this is the correct way to do it, try to avoid pubsub as it's deprecated
        pubsub.publish('file:content', { content, size, name });
        // Processing started for gcodeProcessor
        reduxStore.dispatch(updateFileProcessing({ fileProcessing: true }));
        reduxStore.dispatch(
            updateFileRenderState({ renderState: RENDER_NO_FILE }),
        );
        setTimeout(() => {
            const renderState = _get(reduxStore.getState(), 'file.renderState');
            if (renderState === RENDER_NO_FILE) {
                reduxStore.dispatch(
                    updateFileRenderState({
                        renderState: RENDER_LOADING,
                    }),
                );
            }
        }, 1000);

        const needsVisualization = shouldVisualize();

        visualizeWorker = new Worker(
            new URL('../../../workers/Visualize.worker.ts', import.meta.url),
            { type: 'module' },
        );
        visualizeWorker.onmessage = visualizeResponse;
        const jobId = ++visualizeJobId;
        setActiveVisualizeJobId(jobId);
        console.time('gSender:fileLoad');
        visualizeWorker.postMessage({
            jobId,
            content,
            visualizer,
            activeVisualizer: visualizer,
            isSecondary: visualizer === VISUALIZER_SECONDARY,
            isLaser,
            shouldIncludeSVG,
            needsVisualization,
            isNewFile,
            accelerations,
            maxFeedrates,
            atcEnabled,
            rotaryDiameterOffsetEnabled,
            theme: getVisualizerTheme(),
            profile: profileWorker,
            profileSampleEvery,
        });
    };

    const updateAlarmsErrors = async (error: any) => {
        try {
            let res = await api.alarmList.fetch();
            const alarmList = res.data;

            const alarmError: AlarmsErrors = {
                id:
                    alarmList.list.length > 0
                        ? alarmList.list.length.toString()
                        : '0',
                type: error.type.includes('ALARM') ? ALARM : ERROR,
                source: error.origin,
                time: new Date(),
                CODE: error.code,
                MESSAGE: error.description,
                lineNumber: error.lineNumber,
                line: error.line,
                controller: error.controller,
            };
            api.alarmList.update(alarmError);
        } catch (error) {
            console.error(error);
        }
    };

    controller.addListener(
        'controller:settings',
        (type: string, settings: ControllerSettings) => {
            reduxStore.dispatch(
                updateControllerSettings({
                    type,
                    settings,
                }),
            );
        },
    );

    controller.addListener(
        'controller:state',
        (type: string, state: any, tool: TOOL) => {
            // if state is the same, don't update the prev and current state
            if (currentState !== state.status.activeState) {
                prevState = currentState;
                currentState = state.status.activeState;

                if (currentState === GRBL_ACTIVE_STATE_HOME) {
                    posthog.capture('homing_started', { firmware: type });
                } else if (
                    prevState === GRBL_ACTIVE_STATE_HOME &&
                    currentState === GRBL_ACTIVE_STATE_IDLE
                ) {
                    posthog.capture('homing_completed', { firmware: type });
                } else if (
                    prevState === GRBL_ACTIVE_STATE_HOME &&
                    currentState === GRBL_ACTIVE_STATE_ALARM
                ) {
                    posthog.capture('homing_failed', {
                        firmware: type,
                        alarm_code: state.status?.alarmCode,
                    });
                }
            }
            if (tool) {
                state.parserstate.modal.tool = tool;
            }
            reduxStore.dispatch(updateControllerState({ type, state }));
        },
    );

    controller.addListener('feeder:status', (status: FeederStatus) => {
        reduxStore.dispatch(updateFeederStatus({ status }));
    });

    controller.addListener('sender:status', (status: any) => {
        // finished job or cancelled job
        // because elapsed time and time running only update on sender.next(), they may not be entirely accurate for stopped jobs
        if (
            (status.finishTime > 0 &&
                status.sent === 0 &&
                prevState === GRBL_ACTIVE_STATE_RUN) ||
            (status.elapsedTime > 0 &&
                status.sent === 0 &&
                (currentState === GRBL_ACTIVE_STATE_RUN ||
                    currentState === GRBL_ACTIVE_STATE_HOLD ||
                    (errors.length > 0 && prevState === GRBL_ACTIVE_STATE_RUN)))
        ) {
            updateJobStats(status);
            updateMaintenanceTasks(status);
            reduxStore.dispatch(
                updateJobOverrides({
                    isChecked: false,
                    toggleStatus: 'jobStatus',
                }),
            );
            pubsub.publish('job:end', { status, errors });

            if (status.finishTime > 0) {
                posthog.capture('job_completed', {
                    ...getMachineAnalyticsContext(),
                    duration_ms: status.elapsedTime,
                    error_count: errors.length,
                });
            }

            errors = [];
        }

        reduxStore.dispatch(updateSenderStatus({ status }));
    });

    controller.addListener('workflow:state', (state: WORKFLOW_STATES_T) => {
        reduxStore.dispatch(updateWorkflowState({ state }));
    });

    controller.addListener(
        'serialport:open',
        (options: {
            port: string;
            baudrate: string;
            controllerType: string;
            inuse: boolean;
        }) => {
            if (isElectron()) {
                const { ipcRenderer } = window.require('electron');
                ipcRenderer.send('reconnect-main', options);
            }

            // The server sends serialport:open before replaying state to a
            // joining client, so anything held now is from an earlier session.
            reduxStore.dispatch(clearControllerState());

            reduxStore.dispatch(
                openConnection({
                    port: options.port,
                    baudrate: options.baudrate,
                    isConnected: false,
                }),
            );
            reduxStore.dispatch(
                updateControllerType({ type: options.controllerType }),
            );
        },
    );

    controller.addListener(
        'serialport:openController',
        (
            controllerType: FIRMWARE_TYPES_T,
            detection?: {
                type: FIRMWARE_TYPES_T;
                method: string;
                verified: boolean;
            } | null,
        ) => {
            // The board never identified itself (silent through the 0x87/?
            // probes and one soft reset), so this controller type is the
            // user's fallback setting, not a detection.
            if (detection && detection.verified === false) {
                toast.info(
                    `Controller did not identify its firmware - using fallback firmware: ${controllerType}`,
                    { position: 'bottom-right' },
                );
            }

            const machineProfile: MachineProfile = store.get(
                'workspace.machineProfile',
            );
            const showLineWarnings: boolean = store.get(
                'widgets.visualizer.showLineWarnings',
            );
            const delay: number = store.get('widgets.spindle.delay');
            const useAaxisForGrbl: boolean = store.get(
                'workspace.rotaryAxis.useAaxisForGrbl',
                false,
            );
            reduxStore.dispatch(clearSpindles());
            // Reset homing run flag to prevent rapid position without running homing
            reduxStore.dispatch(resetHoming());

            if (machineProfile) {
                controller.command('machineprofile:load', machineProfile);
            }

            if (showLineWarnings) {
                controller.command('settings:updated', { showLineWarnings });
            }

            if (delay !== undefined) {
                controller.command('settings:updated', { spindleDelay: delay });
            }

            controller.command('settings:updated', { useAaxisForGrbl });

            updateToolchangeContext();

            store.set('widgets.connection.controller.type', controllerType);
            reduxStore.dispatch(updateControllerType({ type: controllerType }));
            // Don't show as connected until controller open
            setTimeout(() => {
                reduxStore.dispatch(
                    setConnectionState({
                        isConnected: true,
                    }),
                );
            }, 300);

            pubsub.publish('machine:connected');
        },
    );

    controller.addListener(
        'serialport:close',
        (_options: SerialPortOptions, _received: number) => {
            reduxStore.dispatch(clearSpindles());
            // Reset homing run flag to prevent rapid position without running homing
            reduxStore.dispatch(resetHoming());
            reduxStore.dispatch(clearControllerState());
            reduxStore.dispatch(closeConnection());

            pubsub.publish('machine:disconnected');
        },
    );

    controller.addListener(
        'serialport:closeController',
        (_options: SerialPortOptions, currentLineRunning: number) => {
            // if the connection was closed unexpectedly (not by the user),
            // the number of lines sent will be defined.
            // create a pop up so the user can connect to the last active port
            // and resume from the last line
            if (currentLineRunning) {
                posthog.capture('connection_lost', {
                    ...getMachineAnalyticsContext(),
                    last_line: currentLineRunning,
                });
                const homingEnabled: string = _get(
                    reduxStore.getState(),
                    'controller.settings.settings.$22',
                );
                const msg =
                    homingEnabled === '1'
                        ? 'The machine connection has been disrupted. To attempt to reconnect to the last active port, ' +
                          'home, and choose which line to continue from, press Resume.'
                        : 'The machine connection has been disrupted. To attempt to reconnect to the last active port, ' +
                          'press Resume. After that, you can set your Workspace 0 and use the Start From Line function to continue the job. ' +
                          'Suggested line to start from: ' +
                          currentLineRunning;

                const content = (
                    <div>
                        <p>{msg}</p>
                    </div>
                );

                Confirm({
                    title: 'Port Disconnected',
                    content,
                    confirmLabel: 'Resume',
                    cancelLabel: 'Close',
                    onConfirm: () => {
                        // TODO: add this back in
                        connectToLastDevice(() => {
                            // prompt recovery, either with homing or a prompt to start from line
                            pubsub.publish('disconnect:recovery', {
                                currentLineRunning,
                                homingEnabled,
                            });
                        });
                    },
                });
            }
        },
    );

    controller.addListener(
        'serialport:list',
        (
            ports: PortInfo[],
            unrecognizedPorts: PortInfo[],
            networkPorts: PortInfo[],
        ) => {
            reduxStore.dispatch(
                listPorts({ ports, unrecognizedPorts, networkPorts }),
            );
        },
    );

    controller.addListener(
        'gcode:toolChange',
        async (context: any, comment = '') => {
            const payload = {
                context,
                comment,
            };
            const skipDialog = store.get(
                'workspace.toolChange.skipDialog',
                false,
            );

            const { option, count } = context;
            if (option === 'Pause') {
                const msg =
                    'Toolchange pause' + (comment ? ` - ${comment}` : '');
                if (!skipDialog) {
                    toast.info(msg, { position: 'bottom-right' });
                }
            } else {
                let title, instructions;

                if (option === 'Standard Re-zero') {
                    title = 'Standard Re-zero Tool Change';
                    instructions = manualToolChange;
                } else if (option === 'Flexible Re-zero') {
                    title = 'Flexible Re-zero Tool Change';
                    instructions = semiautoToolChange(count);
                } else if (option === 'Fixed Tool Sensor') {
                    title = 'Fixed Tool Sensor Tool Change';
                    instructions = await determineFixedSensorInstructions(
                        count,
                        comment,
                    );
                } else {
                    console.error('Invalid toolchange option passed');
                    return;
                }

                if (instructions.onStart) {
                    const onStart = instructions.onStart();
                    controller.command('wizard:start', onStart);
                }

                pubsub.publish('wizard:load', {
                    ...payload,
                    title,
                    instructions,
                });
            }
        },
    );

    controller.addListener('toolchange:preHookComplete', (comment = '') => {
        const onConfirmhandler = () => {
            controller.command('toolchange:post');
        };

        const content =
            comment.length > 0 ? (
                <div>
                    <p>
                        A toolchange command (M6) was found - click confirm to
                        verify the tool has been changed and run your
                        post-toolchange code.
                    </p>
                    <p>
                        Comment: <b>{comment}</b>
                    </p>
                </div>
            ) : (
                'A toolchange command (M6) was found - click confirm to verify the tool has been changed and run your post-toolchange code.'
            );

        Confirm({
            title: 'Confirm Toolchange',
            content,
            confirmLabel: 'Confirm toolchange',
            onConfirm: onConfirmhandler,
        });
    });

    controller.addListener('gcode:load', (name: string, content: string) => {
        clearEstimateDataCache();
        const size = new Blob([content]).size;
        reduxStore.dispatch(updateFileContent({ content, size, name }));
    });

    controller.addListener(
        'file:load',
        (content: string, size: number, name: string, visualizer: string) => {
            parseGCode(content, size, name, visualizer);
        },
    );

    controller.addListener('gcode:unload', () => {
        clearEstimateDataCache();
        reduxStore.dispatch(unloadFileInfo());
    });

    controller.addListener(
        'electronErrors:errorList',
        (errorList: string[]) => {
            store.set('electron-error-list', errorList);
        },
    );

    controller.addListener('ip:list', (ipList: string[]) => {
        reduxStore.dispatch(setIpList(ipList));
    });

    controller.addListener(
        'feeder:pause',
        (payload: { data: string; comment: string }) => {
            const msg = 'Press Resume to continue.';
            const content =
                payload.comment.length > 0 ? (
                    <div>
                        <p>{msg}</p>
                        <p>
                            Comment: <b>{payload.comment}</b>
                        </p>
                    </div>
                ) : (
                    msg
                );
            Confirm({
                title: `${payload.data} pause detected`,
                confirmLabel: 'Resume',
                content,

                cancelLabel: 'Stop',
                onConfirm: () => {
                    controller.command('feeder:start');
                },
                onClose: () => {
                    controller.command('feeder:stop');
                },
            });
        },
    );

    controller.addListener('requestEstimateData', () => {
        if (hasEstimateData) {
            controller.command('updateEstimateData', latestEstimateData);
        }
    });

    // // Need this to handle unload when machine not connected since controller event isn't sent
    pubsub.subscribe('gcode:unload', () => {
        clearEstimateDataCache();
        reduxStore.dispatch(unloadFileInfo());
    });

    // TODO: uncomment when worker types are defined
    pubsub.subscribe('visualizeWorker:terminate', () => {
        visualizeWorker?.terminate();
    });

    pubsub.subscribe(
        'estimateData:ready',
        (
            _msg,
            value: { estimates?: number[]; estimatedTime?: number } = {},
        ) => {
            latestEstimateData = {
                estimates: Array.isArray(value?.estimates)
                    ? value.estimates
                    : [],
                estimatedTime: Number(value?.estimatedTime) || 0,
            };
            hasEstimateData = true;
            controller.command('updateEstimateData', latestEstimateData);
        },
    );

    // // for when you don't want to send file to backend
    // pubsub.subscribe(
    //     'visualizer:load',
    //     (_, { content, size, name, visualizer }) => {
    //         parseGCode(content, size, name, visualizer);
    //     },
    // );

    // TODO: this is where the estimate worker should be terminated, estimate worker is not defined anywhere for some reason
    pubsub.subscribe('estimate:done', (_msg, _data) => {
        // estimateWorker?.terminate();
    });

    pubsub.subscribe(
        'reparseGCode',
        (_msg: string, { content, size, name, visualizer }) => {
            parseGCode(content, size, name, visualizer);
        },
    );

    // the worker draws laser and spindle toolpaths differently (isLaser)
    // so a loaded file has to be parsed again when the mode is toggled
    pubsub.subscribe('spindle:mode', () => {
        const fileState = _get(reduxStore.getState(), 'file');
        const content: string | undefined = fileState.content;
        const size: number = fileState.size || 0;
        const name: string = fileState.name || '';
        if (content) {
            parseGCode(content, size, name, VISUALIZER_PRIMARY);
        }
    });

    controller.addListener('workflow:pause', (opts: { data: string }) => {
        const { data } = opts;

        toast.info(
            `'${data}' pause command found in file - press "Resume Job" to continue running.`,
            { position: 'bottom-right' },
        );
    });

    controller.addListener(
        'sender:M0M1',
        (opts: { comment: string; ignoreEvent: boolean }) => {
            const { comment = '', ignoreEvent = false } = opts;
            const msg =
                'Hit ‘Close Window‘ if you want to do a tool change, jog, set a new zero, or perform any other operation then hit the standard ‘Resume Job’ button to keep cutting when you’re ready.';

            const content =
                comment.length > 0 ? (
                    <div>
                        <p>{msg}</p>
                        <p>
                            Comment: <b>{comment}</b>
                        </p>
                    </div>
                ) : (
                    msg
                );

            Confirm({
                title: 'M0/M1 Pause',
                content,
                confirmLabel: 'Resume Job',
                cancelLabel: 'Close Window',
                onConfirm: () => {
                    controller.command('gcode:resume', ignoreEvent);
                },
            });
        },
    );

    controller.addListener('outline:start', () => {
        toast.success('Running file outline', { position: 'bottom-right' });
    });

    controller.addListener('homing:flag', (flag: boolean) => {
        reduxStore.dispatch(updateHomingFlag({ homingFlag: flag }));
        pubsub.publish('softlimits:check');
    });

    controller.addListener('homing:has-homed', (hasHomed: boolean) => {
        reduxStore.dispatch(updateHasHomed({ hasHomed }));
    });

    controller.addListener('firmware:ready', (status: string) => {
        pubsub.publish('firmware:update', status);
    });

    controller.addListener(
        'error',
        (
            error: {
                type: typeof ALARM | typeof ERROR;
                lineNumber: number;
                code: number;
                line: string;
            },
            _wasRunning: boolean,
        ) => {
            // const homingEnabled = _get(
            //     reduxStore.getState(),
            //     'controller.settings.settings.$22',
            // );

            const showLineWarnings = store.get(
                'widgets.visualizer.showLineWarnings',
                false,
            );
            if (showLineWarnings && error.type === ERROR) {
                pubsub.publish('helper:info', {
                    title: 'Invalid Line',
                    description: (
                        <div className="flex flex-col gap-2">
                            <p>
                                The following line caused an{' '}
                                <b>error {error.code}</b>: <i>'{error.line}'</i>
                            </p>
                            <p>Press Start to resume the job.</p>
                        </div>
                    ),
                });
            }

            // A "homing required" alarm is an expected prompt on connect, not a
            // fault, so it is ignored entirely: neither recorded in the alarm
            // history nor toasted at the user.
            if (
                ALARM_ERROR_TYPES.includes(error.type) &&
                !isHomingRequiredAlarm(error)
            ) {
                updateAlarmsErrors(error);
                toast.error(
                    `${error.type === ALARM ? 'Alarm' : 'Error'} ${error.code}: ${error.description}`,
                    { position: 'bottom-right' },
                );

                posthog.capture(
                    error.type === ALARM ? 'alarm_raised' : 'controller_error',
                    {
                        code: error.code,
                        was_job_running: Boolean(_wasRunning),
                    },
                );
            }

            pubsub.publish('error', error);

            // TODO: utilize this if needed, currently not used in new app, try not to use pubsubs
            // set need recovery for start from line when alarm happens
            // if (error.type === ALARM && wasRunning) {
            //     pubsub.publish(
            //         'disconnect:recovery',
            //         error.lineNumber,
            //         homingEnabled,
            //     );
            // }
        },
    );

    controller.addListener(
        'wizard:next',
        (stepIndex: number, substepIndex: number) => {
            pubsub.publish('wizard:next', { stepIndex, substepIndex });
        },
    );

    controller.addListener('filetype', (type: FILE_TYPE_T) => {
        if (type === FILE_TYPE.ROTARY) {
            const workspaceMode: WORKSPACE_MODE_T | null =
                store.get('workspace.mode');

            if (workspaceMode !== WORKSPACE_MODE.ROTARY) {
                Confirm({
                    title: 'Rotary File Loaded',
                    content:
                        'G-Code contains A-axis command, please enable Rotary mode if your machine is equipped with a rotary axis unit.',
                    confirmLabel: 'Enable Rotary Mode',
                    cancelLabel: 'Close',
                    onConfirm: () => {
                        updateWorkspaceMode(WORKSPACE_MODE.ROTARY);
                    },
                });
            }
        }

        if (type === FILE_TYPE.FOUR_AXIS && controller.type === GRBL) {
            Confirm({
                title: '4 Axis File Loaded',
                content:
                    'G-Code contains 4 simultaneous axis commands which are not supported at this time and cannot be run.',
                confirmLabel: 'OK',
                cancelLabel: 'Close',
            });
        }
    });

    controller.addListener('connection:new', (content: string) => {
        console.log('connection:new', content);
    });

    controller.addListener(
        'gcode_error',
        _throttle(
            (error: string) => {
                errors.push(error);
            },
            250,
            { trailing: false },
        ),
    );

    controller.addListener(
        'settings:description',
        (data: EEPROMDescriptions) => {
            reduxStore.dispatch(
                updateSettingsDescriptions({ descriptions: data }),
            );
        },
    );

    controller.addListener('settings:alarms', (data: BasicObject) => {
        reduxStore.dispatch(updateAlarmDescriptions({ alarms: data }));
    });

    controller.addListener('networkScan:status', (isScanning: boolean) => {
        reduxStore.dispatch(scanNetwork({ isScanning }));

        if (!isScanning) {
            pubsub.publish('networkScan:finished');
        }
    });

    controller.addListener('spindle:add', (spindle: Spindle) => {
        console.log(spindle);
        if (Object.hasOwn(spindle, 'id') && spindle.id !== null) {
            reduxStore.dispatch(addSpindle(spindle));
        }
    });

    controller.addListener('job:start', (startFromLine = false) => {
        errors = [];
        posthog.capture('job_started', {
            ...getMachineAnalyticsContext(),
            check_mode: currentState === GRBL_ACTIVE_STATE_CHECK,
            start_from_line: Boolean(startFromLine),
        });
    });

    controller.addListener('sdcard:files', (file: SDCardFile) => {
        if (!file) return;
        reduxStore.dispatch(addSDCardFileToList({ file }));
    });

    controller.addListener(
        'atci',
        (payload: {
            subtype: string;
            message: string;
            description: string;
        }) => {
            if (payload.subtype === '0') {
                Confirm({
                    title: payload.message,
                    content: payload.description,
                    confirmLabel: 'Resume',
                    cancelLabel: 'Reset',
                    onConfirm: () => {
                        controller.command('cyclestart');
                    },
                    onClose: () => {
                        controller.command('reset');
                    },
                });
            } else if (payload.subtype === '1') {
                Confirm({
                    title: payload.message,
                    content: payload.description,
                    confirmLabel: 'OK',
                    cancelLabel: 'Reset',
                    onConfirm: () => {
                        controller.command('cyclestart');
                    },
                    hideClose: true,
                });
            } else if (payload.subtype === '2') {
                Confirm({
                    title: payload.message,
                    content: payload.description,
                    confirmLabel: 'Reset',
                    onConfirm: () => {
                        controller.command('reset');
                    },
                    hideClose: true,
                });
            } else if ((payload.subtype = '10')) {
                pubsub.publish('helper:info', {
                    title: 'Jogging Inside Keepout Area',
                    content: (
                        <div className="flex flex-row gap-4 items-centerx`">
                            <span>Keepout:</span>
                            <KeepoutToggle />
                        </div>
                    ),
                    description:
                        'You are attempting to jog inside the keepout area.  Disable keepout using the switch below and then re-enable to continue',
                });
            } else {
                Confirm({
                    title: 'ATC requested a dialog.',
                    content: 'Continue to unhold, Reset to stop action.',
                    confirmLabel: 'Continue',
                    cancelLabel: 'Reset',
                });
            }
        },
    );

    controller.addListener('job:stop', () => {
        const revertWorkspace = store.get('workspace.revertWorkspace');
        const activeState = _get(
            reduxStore.getState(),
            'controller.state.status.activeState',
        );
        // if revert workspace is off, set the current workspace back to what it was when the job started
        if (!revertWorkspace) {
            if (activeState === GRBL_ACTIVE_STATE_CHECK) {
                controller.command('gcode', '[global.state.testWCS]');
            } else {
                controller.command('gcode', '[global.state.workspace]');
            }
        }
    });

    yield null;
}

export function* process(): Generator<null, void, unknown> {
    yield null;
}
