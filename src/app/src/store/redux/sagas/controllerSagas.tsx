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

import api from 'app/api';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
import {
    ALARM,
    ALARM_ERROR_TYPES,
    ERROR,
    FILE_TYPE,
    GRBL,
    GRBL_ACTIVE_STATE_ALARM,
    GRBL_ACTIVE_STATE_CHECK,
    GRBL_ACTIVE_STATE_HOLD,
    GRBL_ACTIVE_STATE_HOME,
    GRBL_ACTIVE_STATE_IDLE,
    GRBL_ACTIVE_STATE_RUN,
    isHomingRequiredAlarm,
    JOB_STATUS,
    JOB_TYPES,
    METRIC_UNITS,
    RENDER_LOADING,
    RENDER_NO_FILE,
    RENDER_RENDERED,
    VISUALIZER_PRIMARY,
    VISUALIZER_SECONDARY,
    WORKFLOW_STATE_RUNNING,
    WORKSPACE_MODE,
} from 'app/constants';
import type {
    EEPROMDescriptions,
    FIRMWARE_TYPES_T,
    MachineProfile,
} from 'app/definitions/firmware';
import type {
    BasicObject,
    GRBL_ACTIVE_STATES_T,
} from 'app/definitions/general';
import {
    ACCESSORY_AUTOCONFIG_KEYS,
    type AccessoryAutoconfigKey,
    isAccessoryConnected,
} from 'app/features/AccessoryConnectivity/accessoryAutoconfigKeys';
import { showAccessoryConnectivityToast } from 'app/features/AccessoryConnectivity/showAccessoryConnectivityToast';
import type {
    Job,
    MaintenanceTask,
} from 'app/features/Stats/utils/StatContext';
import { i18n, TransKey, tk, translateKey } from 'app/i18n';
import { connectToLastDevice } from 'app/lib/connection';
import controller from 'app/lib/controller';
import type { TOOL } from 'app/lib/definitions/gcode_virtualization';
import type {
    FeederStatus,
    SenderStatus,
} from 'app/lib/definitions/sender_feeder';
import { getVisualizerTheme } from 'app/lib/getVisualizerTheme';
import { isLaserMode } from 'app/lib/laserMode';
import {
    getEstimatorConfig,
    getEstimatorSignature,
} from 'app/lib/timeEstimator/getEstimatorConfig';
import { updateWorkspaceMode } from 'app/lib/rotary';
import { toast } from 'app/lib/toaster';
import { determineFixedSensorInstructions } from 'app/lib/toolChangeUtils';
import store from 'app/store';
import { store as reduxStore } from 'app/store/redux';
import type { WizardInstructions } from 'app/wizards/definitions';
import { clearJobQueue } from 'app/store/redux/slices/jobQueue.slice';
import automaticToolChange from 'app/wizards/automaticToolchange';
import {
    adaptForJobQueue,
    getQueueComment,
    getQueueToolLabel,
    getQueueToolString,
    type JobQueueWizardInfo,
} from 'app/wizards/jobQueueChange';
import manualToolChange from 'app/wizards/manualToolchange';
import probeToolLength from 'app/wizards/probeToolLength';
import { showQueueFirstFilePrompt } from 'app/wizards/queueFirstFilePrompt';
import semiautoToolChange from 'app/wizards/semiautoToolchange';
import {
    setActiveVisualizeJobId,
    shouldVisualize,
    visualizeResponse,
} from 'app/workers/Visualize.response';
// TODO: add worker types
// @ts-expect-error
import type VisualizeWorker from 'app/workers/Visualize.worker';
import type { WORKSPACE_MODE_T } from 'app/workspace/definitions';
import isElectron from 'is-electron';
import _get from 'lodash/get';
import _debounce from 'lodash/debounce';
import _throttle from 'lodash/throttle';
import pubsub from 'pubsub-js';
import {
    AlarmsData,
    ControllerSettings,
    ControllerStateState,
    FILE_TYPE_T,
    NetworkAddress,
    PortInfo,
    SDCardFile,
    SerialPortOptions,
    WORKFLOW_STATES_T,
} from '../../definitions';
import {
    closeConnection,
    listPorts,
    openConnection,
    scanNetwork,
    setConnectionState,
} from '../slices/connection.slice';
import {
    addSDCardFileToList,
    addSpindle,
    clearControllerState,
    clearSpindles,
    resetHoming,
    updateAlarmDescriptions,
    updateAutoconfig,
    updateControllerSettings,
    updateControllerState,
    updateControllerType,
    updateFeederStatus,
    updateHasHomed,
    updateHomingFlag,
    updateSenderStatus,
    updateSettingsDescriptions,
    updateWorkflowState,
} from '../slices/controller.slice';
import {
    unloadFileInfo,
    updateFileContent,
    updateFileInfo,
    updateFileProcessing,
    updateFileRenderState,
} from '../slices/fileInfo.slice';
import { setIpList } from '../slices/preferences.slice';
import { updateJobOverrides } from '../slices/visualizer.slice';
import { updateToolchangeContext } from 'app/features/Helper/Wizard.tsx';
import posthog from 'posthog-js';
import { AlarmsErrors } from 'app/definitions/alarms_errors';
import { Spindle } from 'app/features/Spindle/definitions';
import { KeepoutToggle } from 'app/features/ATC/components/KeepOut/KeepOutToggle';

// Display labels for the stored tool change strategy values.
const TOOLCHANGE_STRATEGY_LABELS: Record<string, string> = {
    Ignore: tk('config:options.toolChangeStrategy.ignore'),
    Pause: tk('config:options.toolChangeStrategy.pause'),
    'Standard Re-zero': tk('config:options.toolChangeStrategy.standardRezero'),
    'Flexible Re-zero': tk('config:options.toolChangeStrategy.flexibleRezero'),
    'Fixed Tool Sensor': tk(
        'config:options.toolChangeStrategy.fixedToolSensor',
    ),
    Code: tk('config:options.toolChangeStrategy.code'),
};

interface Error {
    type: typeof ALARM | typeof ERROR;
    lineNumber: number;
    code: number;
    line: string;
    description: string;
    origin: string;
    controller: 'grblHAL' | 'GRBL';
}

interface EstimatePayload {
    lineTime: ArrayBuffer;
    lineKind: ArrayBuffer;
    estimatedTime: number;
}

const toExactBuffer = (view?: ArrayBufferView): ArrayBuffer => {
    if (!view || !ArrayBuffer.isView(view)) {
        return new ArrayBuffer(0);
    }
    const { buffer, byteOffset, byteLength } = view;
    if (byteOffset === 0 && byteLength === buffer.byteLength) {
        return buffer as ArrayBuffer;
    }
    return buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
};

export function* initialize(): Generator<null, void, unknown> {
    let visualizeWorker: typeof VisualizeWorker | null = null;
    let visualizeJobId = 0;
    let estimateWorker: Worker | null = null;
    let estimateJobId = 0;
    // Estimator inputs the current estimate was computed with
    let lastEstimateSignature = '';
    let currentState: GRBL_ACTIVE_STATES_T = GRBL_ACTIVE_STATE_IDLE;
    let prevState: GRBL_ACTIVE_STATES_T = GRBL_ACTIVE_STATE_IDLE;
    let errors: string[] = [];
    // Per-line time estimates (one per Sender line) sent to the server, which
    // tracks job progress from them.
    let latestEstimateData: EstimatePayload = {
        lineTime: new ArrayBuffer(0),
        lineKind: new ArrayBuffer(0),
        estimatedTime: 0,
    };
    let hasEstimateData = false;
    // The last primary parse that ran to completion, and the one in flight. A
    // server file:load is re-emitted on every controller (re)connect; when the
    // file and every input that shapes the worker's output are unchanged, what
    // is on screen is already right and the parse can be skipped.
    type PrimaryParseRecord = {
        content: string;
        size: number;
        name: string;
        inputsKey: string;
    };
    let lastPrimaryParse: PrimaryParseRecord | null = null;
    let pendingPrimaryParse: (PrimaryParseRecord & { jobId: number }) | null =
        null;
    // Seeded from [NEWOPT:...] on connect (via $I), then kept in sync with
    // live [MSG:Info: Autoconfig: ...] updates — the reference point the
    // accessory connectivity toast diffs against.
    let accessoryBaselineConnected: Partial<
        Record<AccessoryAutoconfigKey, boolean>
    > = {};
    // Once per connection — a repeated $I shouldn't re-raise the warning.
    let atcToolchangeChecked = false;

    // ATC macros only see M6 when gSender passes it through untouched:
    // passthrough on (otherwise M6 is commented out) and strategy Ignore
    // (otherwise gSender runs its own tool change flow).
    const checkAtcToolchangeConfig = (
        newopt: Record<string, string | null>,
    ) => {
        if (atcToolchangeChecked || newopt.ATC !== '1') {
            return;
        }
        atcToolchangeChecked = true;

        const passthroughOff = !store.get(
            'workspace.toolChange.passthrough',
            false,
        );
        const strategy = store.get('workspace.toolChangeOption', 'Ignore');
        const strategyWrong = strategy !== 'Ignore';
        if (!passthroughOff && !strategyWrong) {
            return;
        }

        pubsub.publish('helper:info', {
            kind: 'reminder',
            weight: 'compact',
            title: i18n.t('notifications:atc.toolchangeConfig.title'),
            description: (
                <>
                    {i18n.t('notifications:atc.toolchangeConfig.intro')}
                    <ul className="mt-2 list-disc list-inside">
                        {passthroughOff && (
                            <li>
                                <TransKey
                                    i18nKey="notifications:atc.toolchangeConfig.passthroughOff"
                                    components={{ bold: <b /> }}
                                />
                            </li>
                        )}
                        {strategyWrong && (
                            <li>
                                <TransKey
                                    i18nKey="notifications:atc.toolchangeConfig.strategyWrong"
                                    values={{
                                        strategy: translateKey(
                                            TOOLCHANGE_STRATEGY_LABELS[
                                                strategy
                                            ] ?? strategy,
                                        ),
                                    }}
                                    components={{ bold: <b /> }}
                                />
                            </li>
                        )}
                    </ul>
                    <p className="mt-2">
                        {i18n.t('notifications:atc.toolchangeConfig.question')}
                    </p>
                </>
            ),
            primaryAction: {
                label:
                    passthroughOff && !strategyWrong
                        ? i18n.t(
                              'notifications:atc.toolchangeConfig.enablePassthrough',
                          )
                        : i18n.t(
                              'notifications:atc.toolchangeConfig.updateSettings',
                          ),
                onClick: () => {
                    if (passthroughOff) {
                        store.set('workspace.toolChange.passthrough', true);
                    }
                    if (strategyWrong) {
                        store.set('workspace.toolChangeOption', 'Ignore');
                    }
                    updateToolchangeContext();
                },
            },
            secondaryAction: {
                label: i18n.t(
                    'notifications:atc.toolchangeConfig.keepSettings',
                ),
            },
            dismissKey: 'atc-toolchange-config',
        });
    };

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
            lineTime: new ArrayBuffer(0),
            lineKind: new ArrayBuffer(0),
            estimatedTime: 0,
        };
        hasEstimateData = false;
        lastPrimaryParse = null;
        pendingPrimaryParse = null;
    };

    // Re-run the time estimate for the loaded file when machine settings that
    // feed it change - most commonly connecting after the file was opened.
    const scheduleReestimate = _debounce(() => {
        const state = reduxStore.getState();
        const content = _get(state, 'file.content');
        if (!content || _get(state, 'file.fileProcessing')) {
            return;
        }
        // Never swap estimates under a running job
        if (
            _get(state, 'controller.workflow.state') === WORKFLOW_STATE_RUNNING
        ) {
            return;
        }
        const signature = getEstimatorSignature();
        if (signature === lastEstimateSignature) {
            return;
        }
        lastEstimateSignature = signature;

        estimateWorker?.terminate();
        const jobId = ++estimateJobId;
        const worker = new Worker(
            new URL('../../../workers/Estimate.worker.ts', import.meta.url),
            { type: 'module' },
        );
        estimateWorker = worker;
        worker.onmessage = ({ data }) => {
            worker.terminate();
            if (estimateWorker === worker) {
                estimateWorker = null;
            }
            if (data?.jobId !== estimateJobId) {
                return;
            }
            reduxStore.dispatch(
                updateFileInfo({ estimatedTime: data.estimatedTime }),
            );
            pubsub.publish('estimateData:ready', {
                ...data,
                source: 'reestimate',
            });
        };
        worker.postMessage({
            jobId,
            content,
            estimatorConfig: getEstimatorConfig(),
        });
    }, 750);

    /* Health check - every 3 minutes */
    setInterval(
        () => {
            controller.healthCheck();
        },
        1000 * 60 * 3,
    );

    const updateJobStats = async (status: SenderStatus) => {
        const controllerType = _get(reduxStore.getState(), 'controller.type');
        const port = _get(reduxStore.getState(), 'connection.port');
        const path = _get(reduxStore.getState(), 'file.path');

        try {
            const res = await api.jobStats.fetch();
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

    const updateMaintenanceTasks = async (status: SenderStatus) => {
        try {
            const res = await api.maintenance.fetch();
            const tasks: MaintenanceTask[] = res.data;
            const newTasks = tasks.map((task: MaintenanceTask) => {
                const newTask = task;
                newTask.currentTime += status.timeRunning / 1000 / 3600;
                return newTask;
            });
            api.maintenance.update(newTasks);
        } catch (error) {
            console.error(error);
        }
    };

    const parseGCode = async (
        content: string,
        size: number,
        name: string,
        visualizer: string,
        { skipIfUnchanged = false }: { skipIfUnchanged?: boolean } = {},
    ) => {
        const reduxState = reduxStore.getState();
        const isLaser = isLaserMode();
        const profileWorker = store.get(
            'widgets.visualizer.debug.profileWorker',
            false,
        );
        const profileSampleEvery = Number(
            store.get('widgets.visualizer.debug.profileSampleEvery', 10000),
        );
        const rotaryDiameterOffsetEnabled = store.get(
            'widgets.visualizer.rotaryDiameterOffsetEnabled',
            false,
        );
        const estimatorConfig = getEstimatorConfig();
        const estimatorSignature = getEstimatorSignature();
        lastEstimateSignature = estimatorSignature;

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

        const isPrimary = visualizer !== VISUALIZER_SECONDARY;
        const parseInputsKey = JSON.stringify({
            isLaser,
            estimatorSignature,
            rotaryDiameterOffsetEnabled,
            needsVisualization: shouldVisualize(),
            theme: Array.from(getVisualizerTheme()),
        });

        if (
            skipIfUnchanged &&
            isPrimary &&
            !isNewFile &&
            lastPrimaryParse !== null &&
            lastPrimaryParse.inputsKey === parseInputsKey &&
            lastPrimaryParse.size === size &&
            lastPrimaryParse.name === name &&
            lastPrimaryParse.content === content
        ) {
            // Same file, same inputs, and that parse finished: the viewer,
            // file info and cached estimates are already correct.
            return;
        }
        if (isPrimary) {
            lastPrimaryParse = null;
        }

        if (isNewFile && isPrimary) {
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
                    estimatorConfig,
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
        pendingPrimaryParse = {
            jobId,
            content,
            size,
            name,
            inputsKey: parseInputsKey,
        };
        console.time('gSender:fileLoad');
        visualizeWorker.postMessage({
            jobId,
            content,
            visualizer,
            activeVisualizer: visualizer,
            isSecondary: visualizer === VISUALIZER_SECONDARY,
            isLaser,
            needsVisualization,
            isNewFile,
            estimatorConfig,
            rotaryDiameterOffsetEnabled,
            theme: getVisualizerTheme(),
            profile: profileWorker,
            profileSampleEvery,
        });
    };

    const updateAlarmsErrors = async (error: Error) => {
        try {
            const res = await api.alarmList.fetch();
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
            scheduleReestimate();
        },
    );

    controller.addListener(
        'controller:state',
        (type: string, state: ControllerStateState, tool: TOOL) => {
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

    controller.addListener('sender:status', (status: SenderStatus) => {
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
            // So a reconnect re-baselines cleanly from the next $I/NEWOPT response.
            accessoryBaselineConnected = {};
            atcToolchangeChecked = false;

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
                        ? i18n.t(
                              'notifications:controller.portDisconnected.contentHoming',
                          )
                        : i18n.t(
                              'notifications:controller.portDisconnected.content',
                              {
                                  line: currentLineRunning,
                              },
                          );

                const content = (
                    <div>
                        <p>{msg}</p>
                    </div>
                );

                Confirm({
                    title: i18n.t(
                        'notifications:controller.portDisconnected.title',
                    ),
                    content,
                    confirmLabel: i18n.t('notifications:controller.resume'),
                    cancelLabel: i18n.t('common:actions.close'),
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
        async (context: BasicObject, comment = '') => {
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
                const msg = comment
                    ? i18n.t(
                          'notifications:controller.toolchangePauseWithComment',
                          { comment },
                      )
                    : i18n.t('notifications:controller.toolchangePause');
                if (!skipDialog) {
                    toast.info(msg, { position: 'bottom-right' });
                }
            } else {
                let title: string, instructions: WizardInstructions;

                if (
                    option !== 'Standard Re-zero' &&
                    option !== 'Flexible Re-zero' &&
                    option !== 'Fixed Tool Sensor'
                ) {
                    console.error('Invalid toolchange option passed');
                    return;
                }

                // Job queue file boundary: same wizard, reworded for the next
                // file, with an XY zero check instead of the return move
                let queueInfo: JobQueueWizardInfo | null = null;
                // First file with its bit already installed: only take the Z
                // reference, skipping the bit change
                let referenceOnly = false;
                // First file with XYZ zero already set: no zeroing at all
                // (tool length modes still measure the installed bit)
                let useExistingZero = false;
                if (context.queue) {
                    const { entries } = reduxStore.getState().jobQueue;
                    const index =
                        Number(_get(context, 'queue.index', 0)) ||
                        (count as number);
                    const entry = entries[index - 1] ?? {
                        // Manifest lost (e.g. the page reloaded mid-queue):
                        // the marker comment still names the file
                        name: comment || `#${index}`,
                        bitLabel: '',
                        toolNumber: null,
                    };
                    queueInfo = {
                        entry,
                        index,
                        total: Math.max(entries.length, index),
                    };

                    if (index === 1) {
                        const probeLengthOnly =
                            option === 'Fixed Tool Sensor' &&
                            store.get(
                                'workspace.toolChange.firstToolBehaviour',
                            ) === 'Always probe length only';
                        const choice = probeLengthOnly
                            ? 'reference'
                            : await showQueueFirstFilePrompt(entry, {
                                  needsToolLength:
                                      option !== 'Standard Re-zero',
                              });
                        useExistingZero = choice === 'existing';
                        referenceOnly = choice !== 'change';
                    }
                }
                const wizardOptions = queueInfo
                    ? {
                          toolString: getQueueToolString(queueInfo),
                          referenceOnly,
                      }
                    : {};

                if (option === 'Standard Re-zero') {
                    title = i18n.t('wizards:manualToolchange.title');
                    instructions = manualToolChange(wizardOptions);
                } else if (option === 'Flexible Re-zero') {
                    title = i18n.t('wizards:semiautoToolchange.title');
                    instructions = semiautoToolChange(
                        count as number,
                        wizardOptions,
                    );
                } else {
                    title = i18n.t('wizards:automaticToolchange.title');
                    if (!queueInfo) {
                        instructions = await determineFixedSensorInstructions(
                            count as number,
                            comment,
                        );
                    } else if (referenceOnly) {
                        instructions = probeToolLength();
                    } else {
                        // The queue asked about the first bit already; skip
                        // the first-tool setting's own prompt
                        instructions = automaticToolChange(
                            count as number,
                            wizardOptions,
                        );
                    }
                }

                if (queueInfo) {
                    instructions = adaptForJobQueue(instructions, queueInfo, {
                        referenceOnly,
                        useExistingZero,
                        // Standard Re-zero carries nothing between bit
                        // changes; the others need the bit's length recorded
                        skipBaseSteps: option === 'Standard Re-zero',
                    });
                    title = i18n.t('wizards:jobQueue.title', {
                        index: queueInfo.index,
                        total: queueInfo.total,
                    });
                    payload.comment = getQueueComment(queueInfo);
                    payload.context = {
                        ...context,
                        queueLabel: getQueueToolLabel(queueInfo),
                    };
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
                        {i18n.t(
                            'notifications:controller.confirmToolchange.content',
                        )}
                    </p>
                    <p>
                        {i18n.t('notifications:controller.commentLabel')}{' '}
                        <b>{comment}</b>
                    </p>
                </div>
            ) : (
                i18n.t('notifications:controller.confirmToolchange.content')
            );

        Confirm({
            title: i18n.t('notifications:controller.confirmToolchange.title'),
            content,
            confirmLabel: i18n.t(
                'notifications:controller.confirmToolchange.confirm',
            ),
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
            // A job queue only applies to the stitched program it was built
            // for; any other file replaces it
            const { jobQueue } = reduxStore.getState();
            if (jobQueue.active && jobQueue.fileName !== name) {
                reduxStore.dispatch(clearJobQueue());
            }
            parseGCode(content, size, name, visualizer, {
                skipIfUnchanged: true,
            });
        },
    );

    controller.addListener('gcode:unload', () => {
        clearEstimateDataCache();
        reduxStore.dispatch(unloadFileInfo());
        reduxStore.dispatch(clearJobQueue());
    });

    // The server answers gcode:unload with file:unload (e.g. another client
    // closed the file); the queue belongs to the closed program
    controller.addListener('file:unload', () => {
        reduxStore.dispatch(clearJobQueue());
    });

    controller.addListener(
        'electronErrors:errorList',
        (errorList: string[]) => {
            store.set('electron-error-list', errorList);
        },
    );

    controller.addListener('ip:list', (ipList: NetworkAddress[]) => {
        reduxStore.dispatch(setIpList(ipList));
    });

    controller.addListener(
        'feeder:pause',
        (payload: { data: string; comment: string }) => {
            const msg = i18n.t('notifications:controller.feederPause.content');
            const content =
                payload.comment.length > 0 ? (
                    <div>
                        <p>{msg}</p>
                        <p>
                            {i18n.t('notifications:controller.commentLabel')}{' '}
                            <b>{payload.comment}</b>
                        </p>
                    </div>
                ) : (
                    msg
                );
            Confirm({
                title: i18n.t('notifications:controller.feederPause.title', {
                    command: payload.data,
                }),
                confirmLabel: i18n.t('notifications:controller.resume'),
                content,

                cancelLabel: i18n.t(
                    'notifications:controller.feederPause.stop',
                ),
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
        reduxStore.dispatch(clearJobQueue());
    });

    // Close file button / shortcut publish this one, connected or not
    pubsub.subscribe('unload:file', () => {
        reduxStore.dispatch(clearJobQueue());
    });

    // TODO: uncomment when worker types are defined
    pubsub.subscribe('visualizeWorker:terminate', () => {
        visualizeWorker?.terminate();
    });

    pubsub.subscribe(
        'estimateData:ready',
        (
            _msg,
            value: {
                lineTime?: Float32Array;
                lineKind?: Uint8Array;
                estimatedTime?: number;
                jobId?: number;
                source?: 'reestimate';
            } = {},
        ) => {
            // Sent as raw buffers - socket.io carries binary without JSON-encoding
            // one number per line.
            latestEstimateData = {
                lineTime: toExactBuffer(value?.lineTime),
                lineKind: toExactBuffer(value?.lineKind),
                estimatedTime: Number(value?.estimatedTime) || 0,
            };
            hasEstimateData = true;
            if (value?.source === 'reestimate') {
                // Same file re-estimated from new machine settings. Its jobId is
                // from a separate counter, so it says nothing about the parse
                // records; a stale inputsKey just means the next file:load reparses.
            } else if (
                pendingPrimaryParse &&
                value?.jobId === pendingPrimaryParse.jobId
            ) {
                const { jobId: _jobId, ...record } = pendingPrimaryParse;
                lastPrimaryParse = record;
                pendingPrimaryParse = null;
            } else {
                // Another job's estimates (e.g. a surfacing preview) replaced the
                // cache, so the next file:load must reparse to restore the file's own.
                lastPrimaryParse = null;
            }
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

    pubsub.subscribe(
        'reparseGCode',
        (_msg: string, { content, size, name, visualizer }) => {
            parseGCode(content, size, name, visualizer);
        },
    );

    // the worker draws laser and spindle toolpaths differently (isLaser)
    // so a loaded file has to be parsed again when the mode is toggled
    pubsub.subscribe('spindle:mode', () => {
        const state = reduxStore.getState();
        const content: string | undefined = _get(state, 'file.content');
        const size: number = _get(state, 'file.size', 0);
        const name: string = _get(state, 'file.name', '');
        if (content) {
            parseGCode(content, size, name, VISUALIZER_PRIMARY);
        }
    });

    controller.addListener('workflow:pause', (opts: { data: string }) => {
        const { data } = opts;

        toast.info(
            i18n.t('notifications:controller.workflowPause', { command: data }),
            { position: 'bottom-right' },
        );
    });

    controller.addListener(
        'sender:M0M1',
        (opts: { comment: string; ignoreEvent: boolean }) => {
            const { comment = '', ignoreEvent = false } = opts;
            const msg = i18n.t('notifications:controller.programPause.content');

            const content =
                comment.length > 0 ? (
                    <div>
                        <p>{msg}</p>
                        <p>
                            {i18n.t('notifications:controller.commentLabel')}{' '}
                            <b>{comment}</b>
                        </p>
                    </div>
                ) : (
                    msg
                );

            Confirm({
                title: i18n.t('notifications:controller.programPause.title'),
                content,
                confirmLabel: i18n.t(
                    'notifications:controller.programPause.confirm',
                ),
                cancelLabel: i18n.t(
                    'notifications:controller.programPause.cancel',
                ),
                onConfirm: () => {
                    controller.command('gcode:resume', ignoreEvent);
                },
            });
        },
    );

    controller.addListener('outline:start', () => {
        toast.success(i18n.t('notifications:jobControl.outlineRunning'), {
            position: 'bottom-right',
        });
    });

    controller.addListener('homing:flag', (flag: boolean) => {
        reduxStore.dispatch(updateHomingFlag({ homingFlag: flag }));
    });

    controller.addListener('homing:has-homed', (hasHomed: boolean) => {
        reduxStore.dispatch(updateHasHomed({ hasHomed }));
    });

    controller.addListener('firmware:ready', (status: string) => {
        pubsub.publish('firmware:update', status);
    });

    controller.addListener('error', (error: Error, _wasRunning: boolean) => {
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
                kind: 'error',
                code: error.code,
                content: (
                    <div className="flex flex-col gap-2 dark:text-gray-200">
                        <p>
                            {i18n.t('notifications:controller.rejectedLine')}{' '}
                            <code className="font-mono font-bold">
                                {error.line}
                            </code>
                        </p>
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
                error.type === ALARM
                    ? i18n.t('notifications:controller.alarm', {
                          code: error.code,
                          description: error.description,
                      })
                    : i18n.t('notifications:controller.error', {
                          code: error.code,
                          description: error.description,
                      }),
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
    });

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
                    title: i18n.t(
                        'notifications:controller.rotaryFileLoaded.title',
                    ),
                    content: i18n.t(
                        'notifications:controller.rotaryFileLoaded.content',
                    ),
                    confirmLabel: i18n.t(
                        'notifications:controller.rotaryFileLoaded.confirm',
                    ),
                    cancelLabel: i18n.t('common:actions.close'),
                    onConfirm: () => {
                        updateWorkspaceMode(WORKSPACE_MODE.ROTARY);
                    },
                });
            }
        }

        if (type === FILE_TYPE.FOUR_AXIS && controller.type === GRBL) {
            Confirm({
                title: i18n.t(
                    'notifications:controller.fourAxisFileLoaded.title',
                ),
                content: i18n.t(
                    'notifications:controller.fourAxisFileLoaded.content',
                ),
                confirmLabel: i18n.t('common:actions.ok'),
                cancelLabel: i18n.t('common:actions.close'),
            });
        }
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

    controller.addListener('settings:alarms', (data: AlarmsData) => {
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
        'grblHal:info',
        (payload: { name: string; value: unknown }) => {
            if (
                payload.name !== 'NEWOPT' ||
                typeof payload.value !== 'object' ||
                !payload.value
            ) {
                return;
            }

            const newopt = payload.value as Record<string, string | null>;
            const accessoryValues: Record<string, string> = {};
            ACCESSORY_AUTOCONFIG_KEYS.forEach((key) => {
                if (key in newopt) {
                    accessoryBaselineConnected[key] = isAccessoryConnected(
                        newopt[key],
                    );
                    accessoryValues[key] = newopt[key] ?? '0';
                }
            });

            if (Object.keys(accessoryValues).length > 0) {
                reduxStore.dispatch(
                    updateAutoconfig({ values: accessoryValues }),
                );
            }

            checkAtcToolchangeConfig(newopt);
        },
    );

    controller.addListener(
        'grblHal:autoconfig',
        (payload: { values: Record<string, string> }) => {
            Object.entries(payload.values).forEach(([key, value]) => {
                if (
                    !ACCESSORY_AUTOCONFIG_KEYS.includes(
                        key as AccessoryAutoconfigKey,
                    )
                ) {
                    return;
                }

                const nowConnected = isAccessoryConnected(value);
                const previouslyConnected =
                    accessoryBaselineConnected[key as AccessoryAutoconfigKey];
                if (
                    previouslyConnected !== undefined &&
                    previouslyConnected !== nowConnected
                ) {
                    showAccessoryConnectivityToast(
                        key,
                        nowConnected ? 'connected' : 'disconnected',
                    );
                }
                accessoryBaselineConnected[key as AccessoryAutoconfigKey] =
                    nowConnected;
            });

            reduxStore.dispatch(updateAutoconfig(payload));
        },
    );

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
                    confirmLabel: i18n.t('notifications:atc.dialog.resume'),
                    cancelLabel: i18n.t('common:actions.reset'),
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
                    confirmLabel: i18n.t('common:actions.ok'),
                    cancelLabel: i18n.t('common:actions.reset'),
                    onConfirm: () => {
                        controller.command('cyclestart');
                    },
                    hideClose: true,
                });
            } else if (payload.subtype === '2') {
                Confirm({
                    title: payload.message,
                    content: payload.description,
                    confirmLabel: i18n.t('common:actions.reset'),
                    onConfirm: () => {
                        controller.command('reset');
                    },
                    hideClose: true,
                });
            } else if (payload.subtype === '10') {
                pubsub.publish('helper:info', {
                    kind: 'info',
                    title: i18n.t('notifications:atc.keepout.title'),
                    description: i18n.t(
                        'notifications:atc.keepout.description',
                    ),
                    content: (
                        <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 dark:border-outline-subtle dark:bg-surface-base">
                            <span className="text-base font-bold text-gray-900 dark:text-content-primary">
                                {i18n.t(
                                    'notifications:atc.keepout.toggleLabel',
                                )}
                            </span>
                            <KeepoutToggle />
                        </div>
                    ),
                    resource: {
                        label: i18n.t('notifications:atc.keepout.resource'),
                        url: 'https://resources.sienci.com/view/atc-final-checks/#troubleshooting',
                        qr: false,
                    },
                });
            } else {
                Confirm({
                    title: i18n.t('notifications:atc.dialog.title'),
                    content: i18n.t('notifications:atc.dialog.content'),
                    confirmLabel: i18n.t('common:actions.continue'),
                    cancelLabel: i18n.t('common:actions.reset'),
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
