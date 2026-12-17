/**
 * Tests for the controller slice of the Redux store
 *
 * The controller slice holds everything the machine reports:
 * - firmware type and EEPROM settings ($ values)
 * - the latest status report: state, positions (machine, work, offset),
 *   feed rate and modal G-codes
 * - homing flags, workflow (idle / running / paused), feeder and sender
 * - spindles, SD card files and autoconfig values
 *
 * Positions and feed rate always end up in mm. If the machine reports in
 * inches ($13=1) they are converted.
 * Saving $130/$131/$132 also updates the machine size in the settings.
 */

import controller, {
    addSDCardFileToList,
    addSpindle,
    clearControllerState,
    clearSDCardFiles,
    clearSpindles,
    emptyAllSDFiles,
    resetHoming,
    toolChange,
    updateAlarmDescriptions,
    updateAutoconfig,
    updateControllerSettings,
    updateControllerState,
    updateControllerType,
    updateFeederStatus,
    updateHasHomed,
    updateHomingFlag,
    updatePartialControllerSettings,
    updateSDCardMountStatus,
    updateSenderStatus,
    updateSettingsDescriptions,
    updateWorkflowState,
} from 'app/store/redux/slices/controller.slice';

// ─── Saved settings stand-in (machine profile) ───────────────────────
let mockProfile: any;
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: jest.fn(() => mockProfile),
        set: jest.fn(),
        emit: jest.fn(),
    },
}));
const mockSettings = require('app/store').default;

// ─── Helpers ─────────────────────────────────────────────────────────
const start = () => controller(undefined, { type: '@@init' });
const ZERO = { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 };

const withSettings = (settings: Record<string, string>) => ({
    ...start(),
    settings: { parameters: {}, settings, groups: {} },
});

const statusReport = (status: Record<string, any>, modal?: any) => ({
    type: 'Grbl',
    state: { status, ...(modal ? { parserstate: { modal } } : {}) },
});

beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = { limits: { xmin: 0 }, mm: {} };
});

//----------------------------------//
// ─── Starting value ──────────────//
//----------------------------------//

describe('starting value', () => {
    it('has no firmware, idle workflow and zero positions', () => {
        const state = start();

        expect(state.type).toBe('');
        expect(state.workflow.state).toBe('idle');
        expect(state.mpos).toEqual(ZERO);
        expect(state.wpos).toEqual(ZERO);
        expect(state.wco).toEqual(ZERO);
        expect(state.homingFlag).toBe(false);
        expect(state.hasHomed).toBe(false);
        expect(state.spindles).toEqual([]);
        expect(state.sdcard).toEqual({ isMounted: false, files: [] });
    });

    it('has the default modal G-codes', () => {
        expect(start().modal).toEqual({
            motion: 'G0',
            coolant: 'M9',
            feedrate: 'G94',
            plane: 'G17',
            spindle: 'M5',
            units: 'G21',
            wcs: 'G54',
            distance: 'G90',
            tool: 0,
        });
    });
});

//----------------------------------//
// ─── Status reports ──────────────//
//----------------------------------//

describe('updateControllerState (status report)', () => {
    it('saves the firmware type and status', () => {
        const state = controller(
            start(),
            updateControllerState(
                statusReport({ activeState: 'Idle', feedrate: 500 }),
            ),
        );

        expect(state.type).toBe('Grbl');
        expect(state.state.status.activeState).toBe('Idle');
        expect(state.state.status.feedrate).toBe(500);
    });

    it('saves positions, filling in missing axes with 0', () => {
        const state = controller(
            start(),
            updateControllerState(
                statusReport({
                    mpos: { x: 10, y: 20, z: -5 },
                    wpos: { x: 1, y: 2, z: 3 },
                    wco: { x: 9, y: 18, z: -8 },
                }),
            ),
        );

        expect(state.mpos).toEqual({ ...ZERO, x: 10, y: 20, z: -5 });
        expect(state.wpos).toEqual({ ...ZERO, x: 1, y: 2, z: 3 });
        expect(state.wco).toEqual({ ...ZERO, x: 9, y: 18, z: -8 });
    });

    it('merges reported modal codes over the defaults', () => {
        const state = controller(
            start(),
            updateControllerState(
                statusReport({}, { units: 'G20', coolant: 'M8', wcs: 'G55' }),
            ),
        );

        expect(state.modal.units).toBe('G20');
        expect(state.modal.coolant).toBe('M8');
        expect(state.modal.wcs).toBe('G55');
        expect(state.modal.motion).toBe('G0');
    });

    it('converts positions and feed rate to mm when $13=1 (inches)', () => {
        const state = controller(
            withSettings({ $13: '1' }),
            updateControllerState(
                statusReport({
                    mpos: { x: 1, y: 2, z: 0.5, a: 90 },
                    feedrate: 10,
                }),
            ),
        );

        expect(state.mpos.x).toBeCloseTo(25.4);
        expect(state.mpos.y).toBeCloseTo(50.8);
        expect(state.mpos.z).toBeCloseTo(12.7);
        // the rotary axis is in degrees, so it is not converted
        expect(state.mpos.a).toBe(90);
        expect(state.state.status.feedrate).toBeCloseTo(254);
    });

    it('does not convert when $13=0 (mm)', () => {
        const state = controller(
            withSettings({ $13: '0' }),
            updateControllerState(
                statusReport({ mpos: { x: 1 }, feedrate: 10 }),
            ),
        );

        expect(state.mpos.x).toBe(1);
        expect(state.state.status.feedrate).toBe(10);
    });

    it('keeps the same objects when the values did not change', () => {
        const report = statusReport({ mpos: { x: 5 }, wpos: { x: 5 } });
        const first = controller(start(), updateControllerState(report));

        const second = controller(first, updateControllerState(report));

        // same object, so screens using it do not redraw
        expect(second.mpos).toBe(first.mpos);
        expect(second.wpos).toBe(first.wpos);
        expect(second.wco).toBe(first.wco);
        expect(second.modal).toBe(first.modal);
    });

    it('replaces an object when a value changed', () => {
        const first = controller(
            start(),
            updateControllerState(statusReport({ mpos: { x: 5 } })),
        );

        const second = controller(
            first,
            updateControllerState(statusReport({ mpos: { x: 6 } })),
        );

        expect(second.mpos).not.toBe(first.mpos);
        expect(second.mpos.x).toBe(6);
    });

    it('replaces an object when an extra axis appears', () => {
        const first = controller(
            start(),
            updateControllerState(statusReport({ mpos: { x: 5 } })),
        );

        const second = controller(
            first,
            updateControllerState(statusReport({ mpos: { x: 5, u: 1 } })),
        );

        expect(second.mpos).not.toBe(first.mpos);
        expect((second.mpos as any).u).toBe(1);
    });

    it('clearControllerState drops the status but keeps positions', () => {
        const reported = controller(
            start(),
            updateControllerState(
                statusReport({ activeState: 'Alarm', mpos: { x: 5 } }),
            ),
        );

        const state = controller(reported, clearControllerState());

        expect(state.state).toEqual({});
        expect(state.mpos.x).toBe(5);
    });
});

//----------------------------------//
// ─── Settings ────────────────────//
//----------------------------------//

describe('updateControllerSettings ($$ settings)', () => {
    const settings = (values: Record<string, string>) => ({
        parameters: {},
        settings: values,
        groups: {},
    });

    it('saves the type and settings', () => {
        const state = controller(
            start(),
            updateControllerSettings({
                type: 'grblHAL',
                settings: settings({ $100: '200' }) as any,
            }),
        );

        expect(state.type).toBe('grblHAL');
        expect(state.settings.settings.$100).toBe('200');
    });

    it('updates the machine size from $130 / $131 / $132', () => {
        controller(
            start(),
            updateControllerSettings({
                type: 'Grbl',
                settings: settings({
                    $130: '800',
                    $131: '600',
                    $132: '120',
                }) as any,
            }),
        );

        expect(mockSettings.set).toHaveBeenCalledWith(
            'workspace.machineProfile',
            {
                limits: { xmin: 0, xmax: 800, ymax: 600, zmax: 120 },
                mm: { width: 800, depth: 600, height: 120 },
            },
        );
        expect(mockSettings.emit).toHaveBeenCalledWith('dimensions');
    });

    it('does not touch the machine size if a limit is missing', () => {
        controller(
            start(),
            updateControllerSettings({
                type: 'Grbl',
                settings: settings({ $130: '800', $131: '600' }) as any,
            }),
        );

        expect(mockSettings.set).not.toHaveBeenCalled();
        expect(mockSettings.emit).not.toHaveBeenCalled();
    });

    it('re-converts saved positions when $13 changes to inches', () => {
        const reported = controller(
            start(),
            updateControllerState(statusReport({ wpos: { x: 2 } })),
        );

        const state = controller(
            reported,
            updateControllerSettings({
                type: 'Grbl',
                settings: settings({ $13: '1' }) as any,
            }),
        );

        expect(state.wpos.x).toBeCloseTo(50.8);
    });

    it('updatePartialControllerSettings merges changed values', () => {
        const state = controller(
            withSettings({ $100: '200', $101: '200' }),
            updatePartialControllerSettings({ $101: '250' } as any),
        );

        expect(state.settings.settings).toEqual({ $100: '200', $101: '250' });
    });

    it('saves setting and alarm descriptions', () => {
        let state = controller(
            start(),
            updateSettingsDescriptions({
                descriptions: { $100: 'X steps/mm' } as any,
            }),
        );
        state = controller(
            state,
            updateAlarmDescriptions({
                alarms: { 1: { id: 1, description: 'Hard limit' } },
            }),
        );

        expect(state.settings.descriptions).toEqual({ $100: 'X steps/mm' });
        expect(state.settings.alarms[1].description).toBe('Hard limit');
    });

    it('updateControllerType changes only the type', () => {
        const state = controller(
            start(),
            updateControllerType({ type: 'grblHAL' }),
        );
        expect(state.type).toBe('grblHAL');
    });
});

//----------------------------------//
// ─── Workflow, feeder, sender ────//
//----------------------------------//

describe('workflow, feeder and sender', () => {
    it('updateWorkflowState saves the new state', () => {
        const state = controller(
            start(),
            updateWorkflowState({ state: 'running' }),
        );
        expect(state.workflow.state).toBe('running');
    });

    it('updateWorkflowState falls back to idle for an empty state', () => {
        const running = controller(
            start(),
            updateWorkflowState({ state: 'running' }),
        );

        const state = controller(running, updateWorkflowState({ state: '' }));

        expect(state.workflow.state).toBe('idle');
    });

    it('updateFeederStatus saves the status, or keeps the old one', () => {
        let state = controller(
            start(),
            updateFeederStatus({ status: { hold: true } } as any),
        );
        expect(state.feeder.status).toEqual({ hold: true });

        state = controller(state, updateFeederStatus({} as any));
        expect(state.feeder.status).toEqual({ hold: true });
    });

    it('updateSenderStatus saves the status, or keeps the old one', () => {
        let state = controller(
            start(),
            updateSenderStatus({ status: { sent: 10 } } as any),
        );
        expect(state.sender.status).toEqual({ sent: 10 });

        state = controller(state, updateSenderStatus({} as any));
        expect(state.sender.status).toEqual({ sent: 10 });
    });

    it('toolChange changes nothing', () => {
        const before = start();
        expect(controller(before, toolChange())).toEqual(before);
    });
});

//----------------------------------//
// ─── Homing ──────────────────────//
//----------------------------------//

describe('homing flags', () => {
    it('saves the homing flag and has-homed', () => {
        let state = controller(start(), updateHomingFlag({ homingFlag: true }));
        state = controller(state, updateHasHomed({ hasHomed: true }));

        expect(state.homingFlag).toBe(true);
        expect(state.hasHomed).toBe(true);
    });

    it('resetHoming clears both', () => {
        let state = controller(start(), updateHomingFlag({ homingFlag: true }));
        state = controller(state, updateHasHomed({ hasHomed: true }));

        state = controller(state, resetHoming());

        expect(state.homingFlag).toBe(false);
        expect(state.hasHomed).toBe(false);
    });
});

//----------------------------------//
// ─── Terminal history ────────────//
//----------------------------------//

// NOTE for Kevin: updateTerminalHistory exists in the slice but is not
// exported, so nothing in the app can use it. Tested here by action name.
describe('updateTerminalHistory (not exported)', () => {
    const update = (lines: string[]) => ({
        type: 'controller/updateTerminalHistory',
        payload: lines,
    });

    it('adds lines to the end', () => {
        let state = controller(start(), update(['a']));
        state = controller(state, update(['b', 'c']));

        expect(state.terminalHistory).toEqual(['a', 'b', 'c']);
    });

    it('keeps only the last 300 lines', () => {
        const many = Array.from({ length: 310 }, (_, i) => `line ${i}`);

        const state = controller(start(), update(many));

        expect(state.terminalHistory).toHaveLength(300);
        expect(state.terminalHistory[0]).toBe('line 10');
    });
});

//----------------------------------//
// ─── Spindles ────────────────────//
//----------------------------------//

describe('spindles', () => {
    it('addSpindle adds a new spindle', () => {
        let state = controller(
            start(),
            addSpindle({ id: 0, label: 'PWM' } as any),
        );
        state = controller(state, addSpindle({ id: 1, label: 'VFD' } as any));

        expect(state.spindles.map((s: any) => s.label)).toEqual(['PWM', 'VFD']);
    });

    it('addSpindle replaces one with the same id (number or text)', () => {
        let state = controller(
            start(),
            addSpindle({ id: 1, label: 'Old' } as any),
        );
        state = controller(state, addSpindle({ id: '1', label: 'New' } as any));

        expect(state.spindles).toEqual([{ id: '1', label: 'New' }]);
    });

    it('clearSpindles removes them all', () => {
        const state = controller(
            controller(start(), addSpindle({ id: 0 } as any)),
            clearSpindles(),
        );
        expect(state.spindles).toEqual([]);
    });
});

//----------------------------------//
// ─── SD card ─────────────────────//
//----------------------------------//

describe('SD card', () => {
    const file = (name: string, size = 100) => ({ name, size }) as any;

    it('saves whether the card is mounted', () => {
        const state = controller(
            start(),
            updateSDCardMountStatus({ isMounted: true }),
        );
        expect(state.sdcard.isMounted).toBe(true);
    });

    it('adds files, replacing one with the same name', () => {
        let state = controller(
            start(),
            addSDCardFileToList({ file: file('a.nc', 1) }),
        );
        state = controller(state, addSDCardFileToList({ file: file('b.nc') }));
        state = controller(
            state,
            addSDCardFileToList({ file: file('a.nc', 2) }),
        );

        expect(state.sdcard.files).toEqual([file('b.nc'), file('a.nc', 2)]);
    });

    it('clearSDCardFiles removes the file with that name', () => {
        let state = controller(
            start(),
            addSDCardFileToList({ file: file('a.nc') }),
        );
        state = controller(state, addSDCardFileToList({ file: file('b.nc') }));

        state = controller(state, clearSDCardFiles({ path: 'a.nc' }));

        expect(state.sdcard.files).toEqual([file('b.nc')]);
    });

    it('emptyAllSDFiles removes every file', () => {
        const state = controller(
            controller(start(), addSDCardFileToList({ file: file('a.nc') })),
            emptyAllSDFiles(),
        );
        expect(state.sdcard.files).toEqual([]);
    });
});

//----------------------------------//
// ─── Autoconfig ──────────────────//
//----------------------------------//

describe('updateAutoconfig', () => {
    it('merges new values with the old ones', () => {
        let state = controller(
            start(),
            updateAutoconfig({ values: { tool: 'router' } }),
        );
        state = controller(
            state,
            updateAutoconfig({ values: { spindle: 'vfd', tool: 'laser' } }),
        );

        expect(state.autoconfig).toEqual({ tool: 'laser', spindle: 'vfd' });
    });
});
