import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { WORKFLOW_STATE_IDLE } from 'app/constants';
import type {
    EEPROMDescriptions,
    EEPROMSettings,
} from 'app/definitions/firmware';
import type { BasicPosition } from 'app/definitions/general';
import type { Spindle } from 'app/features/Spindle/definitions';
import { MAX_TERMINAL_INPUT_ARRAY_SIZE } from 'app/lib/constants';
import type { Modal } from 'app/lib/definitions/gcode_virtualization';
import type { Feeder, Sender } from 'app/lib/definitions/sender_feeder';
import { in2mm, mm2in } from 'app/lib/units';
import store from 'app/store';
import _get from 'lodash/get';

import type {
    ControllerSettings,
    ControllerState,
    SDCardFile,
} from '../../definitions';

const initialState: ControllerState = {
    type: '',
    settings: {
        parameters: {},
        settings: {},
        groups: {},
    },
    state: {},
    modal: {
        motion: 'G0',
        coolant: 'M9',
        feedrate: 'G94',
        plane: 'G17',
        spindle: 'M5',
        units: 'G21',
        wcs: 'G54',
        distance: 'G90',
        tool: 0,
    },
    mpos: {
        x: 0.0,
        y: 0.0,
        z: 0.0,
        a: 0.0,
        b: 0.0,
        c: 0.0,
    },
    wpos: {
        x: 0.0,
        y: 0.0,
        z: 0.0,
        a: 0.0,
        b: 0.0,
        c: 0.0,
    },
    wco: {
        x: 0.0,
        y: 0.0,
        z: 0.0,
        a: 0.0,
        b: 0.0,
        c: 0.0,
    },
    homingFlag: false,
    hasHomed: false,
    feeder: {
        status: null,
    },
    sender: {
        status: null,
    },
    workflow: {
        state: WORKFLOW_STATE_IDLE,
    },
    tool: {
        context: null,
    },
    terminalHistory: [],
    spindles: [],
    sdcard: {
        isMounted: false,
        files: [],
    },
    autoconfig: {},
};

function mapPosToFeedbackUnits(
    pos: BasicPosition,
    settings: ControllerSettings,
): BasicPosition {
    const defaultPos: BasicPosition = {
        x: 0.0,
        y: 0.0,
        z: 0.0,
        a: 0.0,
        b: 0.0,
        c: 0.0,
    };
    const $13 = Number(_get(settings, 'settings.$13', 0));

    let newPos = {
        ...defaultPos,
        ...pos,
    };

    if ($13 > 0) {
        newPos = {
            ...newPos,
            x: in2mm(newPos.x),
            y: in2mm(newPos.y),
            z: in2mm(newPos.z),
        };
    }

    return newPos;
}

function mapFeedrateToFeedbackUnits(
    feedrate: number,
    settings: ControllerSettings,
): number {
    const $13 = Number(_get(settings, 'settings.$13', 0));
    return $13 > 0 ? in2mm(feedrate) : feedrate;
}

// Flat comparison for the small position/modal objects built per status report
function shallowEqual<T extends object>(a: T, b: T): boolean {
    if (a === b) {
        return true;
    }
    if (!a || !b) {
        return false;
    }
    const aKeys = Object.keys(a) as (keyof T)[];
    if (aKeys.length !== Object.keys(b).length) {
        return false;
    }
    return aKeys.every((key) => Object.is(a[key], b[key]));
}

function consolidateModals(state: ControllerState): Modal {
    const defaultModals: Modal = {
        motion: 'G0',
        coolant: 'M9',
        feedrate: 'G94',
        plane: 'G17',
        spindle: 'M5',
        units: 'G21',
        wcs: 'G54',
        distance: 'G90',
        tool: 0,
    };

    const modal: Modal = _get(state, 'parserstate.modal');

    return {
        ...defaultModals,
        ...modal,
    };
}

const updateMachineLimitsFromEEPROM = ({
    settings,
}: {
    settings: EEPROMSettings;
}) => {
    const { $130, $131, $132 } = settings;

    const xmax = Number($130);
    const ymax = Number($131);
    const zmax = Number($132);

    if (isNaN(ymax) || isNaN(xmax) || isNaN(zmax)) {
        return;
    }
    const machineProfile = store.get('workspace.machineProfile');
    machineProfile.limits = {
        ...machineProfile.limits,
        xmax,
        ymax,
        zmax,
    };
    machineProfile.mm = {
        depth: ymax,
        height: zmax,
        width: xmax,
    };
    store.set('workspace.machineProfile', machineProfile);
    store.emit('dimensions');
};

const controllerSlice = createSlice({
    name: 'controller',
    initialState,
    reducers: {
        updateControllerSettings: (
            state,
            action: PayloadAction<{
                type: string;
                settings: ControllerSettings;
            }>,
        ) => {
            const { type, settings } = action.payload;
            const wpos = mapPosToFeedbackUnits(
                _get(state.state, 'status.wpos'),
                settings,
            );
            const mpos = mapPosToFeedbackUnits(
                _get(state.state, 'status.mpos'),
                settings,
            );
            const wco = mapPosToFeedbackUnits(
                _get(state.state, 'status.wco'),
                settings,
            );
            const modal = consolidateModals(state.state);
            updateMachineLimitsFromEEPROM({ settings: settings.settings });

            state.type = type;
            state.settings = settings;
            state.mpos = mpos;
            state.wpos = wpos;
            state.wco = wco;
            state.modal = modal;
        },
        updatePartialControllerSettings: (
            state,
            action: PayloadAction<EEPROMSettings>,
        ) => {
            state.settings.settings = {
                ...state.settings.settings,
                ...action.payload,
            };
        },
        updateControllerState: (
            state,
            action: PayloadAction<{ type: string; state: any }>,
        ) => {
            const { type, state: newState } = action.payload;
            const modal = consolidateModals(newState);
            const wpos = mapPosToFeedbackUnits(
                _get(newState, 'status.wpos'),
                state.settings,
            );
            const mpos = mapPosToFeedbackUnits(
                _get(newState, 'status.mpos'),
                state.settings,
            );
            const wco = mapPosToFeedbackUnits(
                _get(newState, 'status.wco'),
                state.settings,
            );
            const mappedFeedrate = mapFeedrateToFeedbackUnits(
                _get(newState, 'status.feedrate'),
                state.settings,
            );

            state.type = type;
            state.state = {
                ...newState,
                status: {
                    ...newState.status,
                    feedrate: mappedFeedrate,
                },
            };
            // Status reports arrive several times a second; keep the existing
            // references when nothing changed so selectors on these don't
            // re-render
            if (!shallowEqual(state.modal, modal)) {
                state.modal = modal;
            }
            if (!shallowEqual(state.wpos, wpos)) {
                state.wpos = wpos;
            }
            if (!shallowEqual(state.mpos, mpos)) {
                state.mpos = mpos;
            }
            if (!shallowEqual(state.wco, wco)) {
                state.wco = wco;
            }
        },

        updateFeederStatus: (state, action: PayloadAction<Feeder>) => {
            state.feeder.status = _get(
                action.payload,
                'status',
                state.feeder.status,
            );
        },
        updateSenderStatus: (state, action: PayloadAction<Sender>) => {
            state.sender.status = _get(
                action.payload,
                'status',
                state.sender.status,
            );
        },
        updateWorkflowState: (
            state,
            action: PayloadAction<{ state: string }>,
        ) => {
            state.workflow.state =
                _get(action.payload, 'state', state.workflow.state) ||
                WORKFLOW_STATE_IDLE;
        },
        toolChange: (state) => {
            // No changes needed for this action
        },
        updateHomingFlag: (
            state,
            action: PayloadAction<{ homingFlag: boolean }>,
        ) => {
            state.homingFlag = action.payload.homingFlag;
        },
        updateHasHomed: (
            state,
            action: PayloadAction<{ hasHomed: boolean }>,
        ) => {
            state.hasHomed = action.payload.hasHomed;
        },
        resetHoming: (state) => {
            state.homingFlag = false;
            state.hasHomed = false;
        },
        // Drop the last status report so nothing renders a previous session's
        // activeState (e.g. a stale Alarm) before the board reports again.
        // Positions/modal are left alone: the DRO keeps its last values.
        clearControllerState: (state) => {
            state.state = {};
        },
        updateTerminalHistory: (state, action: PayloadAction<any[]>) => {
            state.terminalHistory = [
                ...state.terminalHistory,
                ...action.payload,
            ];
            if (state.terminalHistory.length > MAX_TERMINAL_INPUT_ARRAY_SIZE) {
                state.terminalHistory.splice(
                    0,
                    state.terminalHistory.length -
                        MAX_TERMINAL_INPUT_ARRAY_SIZE,
                );
            }
        },
        updateSettingsDescriptions: (
            state,
            action: PayloadAction<{ descriptions: EEPROMDescriptions }>,
        ) => {
            state.settings.descriptions = action.payload.descriptions;
        },
        updateAlarmDescriptions: (
            state,
            action: PayloadAction<{
                alarms: { [key: number]: { description: string; id: number } };
            }>,
        ) => {
            state.settings.alarms = action.payload.alarms;
        },
        addSpindle: (state, action: PayloadAction<Spindle>) => {
            const otherSpindles = state.spindles.filter(
                (spindle: Spindle) =>
                    String(spindle.id) !== String(action.payload.id),
            );
            state.spindles = [...otherSpindles, action.payload];
        },
        clearSpindles: (state) => {
            state.spindles = [];
        },
        updateControllerType: (
            state,
            action: PayloadAction<{
                type: string;
            }>,
        ) => {
            const { type } = action.payload;
            state.type = type;
        },
        updateSDCardMountStatus: (
            state,
            action: PayloadAction<{ isMounted: boolean }>,
        ) => {
            state.sdcard.isMounted = action.payload.isMounted;
        },
        addSDCardFileToList: (
            state,
            action: PayloadAction<{
                file: SDCardFile;
            }>,
        ) => {
            const filteredFiles = state.sdcard.files.filter(
                (file) => file.name !== action.payload.file.name,
            );

            state.sdcard.files = [...filteredFiles, action.payload.file];
        },
        clearSDCardFiles: (
            state,
            action: PayloadAction<{
                path: string;
            }>,
        ) => {
            const filteredFiles = state.sdcard.files.filter(
                (file) => file.name !== action.payload.path,
            );
            state.sdcard.files = filteredFiles;
        },
        emptyAllSDFiles: (state) => {
            state.sdcard.files = [];
        },
        updateAutoconfig: (
            state,
            action: PayloadAction<{ values: Record<string, string> }>,
        ) => {
            state.autoconfig = {
                ...state.autoconfig,
                ...action.payload.values,
            };
        },
    },
});

export const {
    updateControllerSettings,
    updatePartialControllerSettings,
    updateControllerState,
    updateFeederStatus,
    updateSenderStatus,
    updateWorkflowState,
    toolChange,
    updateHomingFlag,
    updateHasHomed,
    resetHoming,
    clearControllerState,
    updateSettingsDescriptions,
    updateAlarmDescriptions,
    addSpindle,
    clearSpindles,
    updateControllerType,
    updateSDCardMountStatus,
    addSDCardFileToList,
    clearSDCardFiles,
    emptyAllSDFiles,
    updateAutoconfig,
} = controllerSlice.actions;

export default controllerSlice.reducer;
