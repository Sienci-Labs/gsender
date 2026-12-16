/**
 * Tests for features/DRO/index (the DRO panel)
 *
 * Feature: the DRO (Digital Read Out) panel on the Carve page. It shows a
 * row for each axis, the Zero / Go to XY buttons, Go To, corner and park
 * buttons, and registers the keyboard / shuttle shortcuts for zeroing,
 * going to zero and jogging to corners.
 *
 * The child components have their own tests, so they are replaced with
 * small stubs here that record the props the panel passes them.
 */

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import DRO from 'app/features/DRO';
import { Provider } from 'react-redux';

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

// ─── Child component stubs ───────────────────────────────────────────
const mockAxisRows: Record<string, any> = {};
jest.mock('app/features/DRO/component/AxisRow.tsx', () => ({
    AxisRow: (props: any) => {
        mockAxisRows[props.label] = props;
        return <div data-testid={`axis-row-${props.label}`} />;
    },
}));

let mockGoToProps: any = null;
jest.mock('app/features/DRO/component/GoTo.tsx', () => ({
    GoTo: (props: any) => {
        mockGoToProps = props;
        return <div data-testid="goto" />;
    },
}));

let mockHomingSwitchProps: any = null;
jest.mock('app/features/DRO/component/HomingSwitch.tsx', () => ({
    HomingSwitch: (props: any) => {
        mockHomingSwitchProps = props;
        return (
            <button type="button" onClick={props.onChange}>
                toggle-homing
            </button>
        );
    },
}));

let mockParkingProps: any = null;
jest.mock('app/features/DRO/component/Parking.tsx', () => ({
    Parking: (props: any) => {
        mockParkingProps = props;
        return <div data-testid="parking" />;
    },
}));

jest.mock('app/features/DRO/component/RapidPositionButtons.tsx', () => ({
    RapidPositionButtons: () => <div data-testid="rapid-buttons" />,
}));

jest.mock('app/features/DRO/component/UnitBadge.tsx', () => ({
    UnitBadge: () => <div data-testid="unit-badge" />,
}));

// ─── Utilities ───────────────────────────────────────────────────────
const mockZeroWCS = jest.fn();
const mockZeroAllAxes = jest.fn();
const mockGotoZero = jest.fn();
const mockGoXYAxes = jest.fn();
jest.mock('app/features/DRO/utils/DRO', () => ({
    defaultDROPosition: { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 },
    zeroWCS: (...args: unknown[]) => mockZeroWCS(...args),
    zeroAllAxes: (...args: unknown[]) => mockZeroAllAxes(...args),
    gotoZero: (...args: unknown[]) => mockGotoZero(...args),
    goXYAxes: (...args: unknown[]) => mockGoXYAxes(...args),
}));

let mockEnvelope: any = null;
jest.mock('app/features/DRO/utils/useMachineEnvelope', () => ({
    useMachineEnvelope: () => mockEnvelope,
}));

let mockShuttleEvents: any = null;
jest.mock('app/hooks/useShuttleEvents', () => ({
    __esModule: true,
    default: (events: any) => {
        mockShuttleEvents = events;
    },
}));
jest.mock('app/lib/useKeybinding', () => ({
    __esModule: true,
    default: jest.fn(),
}));

let mockWorkspace: any = {};
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => mockWorkspace,
}));

const mockCommand = jest.fn();
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: (...args: unknown[]) => mockCommand(...args) },
}));

// app/store (preferences) — values live inside the factory because the
// module is read while the DRO is being imported
jest.mock('app/store', () => {
    const values: Record<string, unknown> = {};
    const listeners: Array<() => void> = [];
    return {
        __esModule: true,
        mockStoreValues: values,
        mockStoreListeners: listeners,
        default: {
            get: (key: string, fallback?: unknown) =>
                key in values ? values[key] : fallback,
            set: jest.fn(),
            on: (_event: string, listener: () => void) =>
                listeners.push(listener),
        },
    };
});
const storeModule = require('app/store');
const mockStoreValues: Record<string, unknown> = storeModule.mockStoreValues;
const mockStoreListeners: Array<() => void> = storeModule.mockStoreListeners;

// Redux state used by connect(), useTypedSelector and the shortcuts
let mockReduxState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector(mockReduxState),
}));
jest.mock('app/store/redux', () => ({
    __esModule: true,
    default: { getState: () => mockReduxState, dispatch: jest.fn() },
}));

const makeState = (overrides: Record<string, any> = {}) => {
    const { controller = {}, connection = {} } = overrides;
    return {
        connection: { isConnected: true, ...connection },
        controller: {
            homingFlag: false,
            mpos: { x: '-100', y: '-50', z: '-10', a: '0' },
            wpos: { x: '1.5', y: '2.25', z: '3', a: '45' },
            settings: {
                settings: {
                    $22: '0',
                    $23: '0',
                    $27: '2',
                    $130: '300',
                    $131: '200',
                },
            },
            state: {
                axes: { axes: ['X', 'Y', 'Z'] },
                status: { activeState: 'Idle' },
            },
            workflow: { state: 'idle' },
            ...controller,
        },
    };
};

const renderDRO = (props: Record<string, any> = {}) => {
    const reduxStore = configureStore({ reducer: () => mockReduxState });
    return render(
        <Provider store={reduxStore}>
            <DRO {...props} />
        </Provider>,
    );
};

const homingOn = (extra: Record<string, string> = {}) =>
    makeState({
        controller: {
            settings: {
                settings: {
                    $22: '1',
                    $23: '0',
                    $27: '2',
                    $130: '300',
                    $131: '200',
                    ...extra,
                },
            },
        },
    });

const ZERO_ALL = /Zero all axes: Set current position/;
const GO_XY = /Go to XY zero/;
const GO_XA = /Go to XA zero/;

beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockAxisRows)) {
        delete mockAxisRows[key];
    }
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockStoreListeners.length = 0;
    // 0 = use the default decimal places (2 for mm, 3 for inches)
    mockStoreValues['workspace.customDecimalPlaces'] = 0;
    mockGoToProps = null;
    mockHomingSwitchProps = null;
    mockParkingProps = null;
    mockShuttleEvents = null;
    mockEnvelope = null;
    mockWorkspace = { units: 'mm', shouldWarnZero: false, mode: 'DEFAULT' };
    mockReduxState = makeState();
});

//----------------------------------//
// ─── Layout ──────────────────────//
//----------------------------------//

describe('DRO — layout', () => {
    it('shows X, Y and Z rows with positions in mm', () => {
        renderDRO();

        expect(Object.keys(mockAxisRows).sort()).toEqual(['X', 'Y', 'Z']);
        expect(mockAxisRows.X).toMatchObject({
            axis: 'X',
            mpos: '-100.00',
            wpos: '1.50',
            disabled: false,
            homingMode: false,
        });
        expect(mockAxisRows.Y.wpos).toBe('2.25');
        expect(mockAxisRows.Z.mpos).toBe('-10.00');
    });

    it('shows positions in inches when the units are imperial', () => {
        mockWorkspace.units = 'in';
        mockReduxState = makeState({
            controller: { wpos: { x: '25.4', y: '0', z: '0', a: '0' } },
        });
        renderDRO();

        expect(mockAxisRows.X.wpos).toBe('1.000');
        expect(mockGoToProps.units).toBe('in');
    });

    it('labels the left column "Zero" and the right "Go to"', () => {
        renderDRO();
        expect(
            screen.getByText('Zero', { selector: 'span.text-gray-400' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Go to')).toBeInTheDocument();
    });

    it('passes the work position to Go To', () => {
        renderDRO();
        expect(mockGoToProps).toMatchObject({
            units: 'mm',
            disabled: false,
            wpos: { x: '1.50', y: '2.25', z: '3.00' },
        });
    });

    it('uses default positions and axes when the controller reports none', () => {
        mockReduxState = {
            connection: {},
            controller: { settings: { settings: {} } },
        };
        renderDRO();

        expect(mockAxisRows.X.mpos).toBe('0.00');
        // not connected, so everything is disabled
        expect(mockAxisRows.X.disabled).toBe(true);
    });
});

//----------------------------------//
// ─── Enabled / disabled ──────────//
//----------------------------------//

describe('DRO — when controls are enabled', () => {
    it.each([
        ['idle', 'Idle', true],
        ['idle', 'Jog', true],
        ['idle', 'Run', false],
        ['idle', 'Alarm', false],
        ['running', 'Idle', false],
    ])(
        'workflow %s + state %s → enabled: %s',
        (workflow, activeState, enabled) => {
            mockReduxState = makeState({
                controller: {
                    workflow: { state: workflow },
                    state: {
                        axes: { axes: ['X', 'Y', 'Z'] },
                        status: { activeState },
                    },
                },
            });
            renderDRO();

            expect(mockAxisRows.X.disabled).toBe(!enabled);
            expect(mockGoToProps.disabled).toBe(!enabled);
            expect(screen.getByRole('button', { name: GO_XY })).toHaveProperty(
                'disabled',
                !enabled,
            );
        },
    );

    it('disables everything when not connected', () => {
        mockReduxState = makeState({ connection: { isConnected: false } });
        renderDRO();

        expect(mockAxisRows.Z.disabled).toBe(true);
        expect(screen.getByRole('button', { name: ZERO_ALL })).toBeDisabled();
    });
});

//----------------------------------//
// ─── Homing ──────────────────────//
//----------------------------------//

describe('DRO — homing', () => {
    it('hides the corner buttons and homing switch when homing is off', () => {
        renderDRO();

        expect(screen.queryByTestId('rapid-buttons')).toBeNull();
        expect(mockHomingSwitchProps).toBeNull();
        expect(mockParkingProps).toMatchObject({
            isConnected: true,
            homingEnabled: false,
        });
    });

    it('shows the corner buttons and homing switch when homing is on', () => {
        mockReduxState = homingOn();
        renderDRO();

        expect(screen.getByTestId('rapid-buttons')).toBeInTheDocument();
        expect(mockHomingSwitchProps).toMatchObject({
            homingValue: false,
            singleAxisHoming: false,
        });
        expect(mockParkingProps.homingEnabled).toBe(true);
    });

    it('reports single-axis homing from $22 bit 1', () => {
        mockReduxState = homingOn({ $22: '3' });
        renderDRO();
        expect(mockHomingSwitchProps.singleAxisHoming).toBe(true);
    });

    it('toggles homing mode on the axis rows', () => {
        mockReduxState = homingOn();
        renderDRO();

        fireEvent.click(screen.getByText('toggle-homing'));

        expect(mockAxisRows.X.homingMode).toBe(true);
        expect(
            screen.getByText('Home', { selector: 'span.text-gray-400' }),
        ).toBeInTheDocument();
        expect(mockCapture).toHaveBeenCalledWith('homing_mode_toggled', {
            value: true,
        });

        fireEvent.click(screen.getByText('toggle-homing'));
        expect(mockAxisRows.X.homingMode).toBe(false);
    });
});

//----------------------------------//
// ─── Machine limits ──────────────//
//----------------------------------//

describe('DRO — zero ranges', () => {
    it('gives no range before the machine has homed', () => {
        renderDRO();
        expect(mockAxisRows.X.zeroRange).toBeNull();
    });

    it('gives each axis the range that keeps work zero on the machine', () => {
        mockEnvelope = {
            x: { min: -300, max: 0 },
            y: { min: -200, max: 0 },
            z: null,
        };
        renderDRO();

        // mpos x = -100 → min = -100 - 0, max = -100 - (-300)
        expect(mockAxisRows.X.zeroRange).toEqual({ min: -100, max: 200 });
        expect(mockAxisRows.Y.zeroRange).toEqual({ min: -50, max: 150 });
        expect(mockAxisRows.Z.zeroRange).toBeNull();
    });
});

//----------------------------------//
// ─── Rotary / A axis ─────────────//
//----------------------------------//

describe('DRO — rotary and A axis', () => {
    it('in rotary mode shows A using the Y axis and locks the Y row', () => {
        mockWorkspace.mode = 'ROTARY';
        mockEnvelope = { x: null, y: { min: -200, max: 0 }, z: null };
        renderDRO();

        expect(mockAxisRows.A).toMatchObject({ axis: 'Y', wpos: '2.25' });
        expect(mockAxisRows.Y).toMatchObject({
            disabled: true,
            disablePositionUpdate: true,
            zeroRange: null,
        });
        expect(mockAxisRows.Z.disableGotoZero).toBe(true);
        expect(screen.getByRole('button', { name: GO_XA })).toHaveTextContent(
            'XA',
        );
    });

    it('shows an A row when the rotary tab is on and the controller has A', () => {
        mockStoreValues['widgets.rotary.tab.show'] = true;
        mockReduxState = makeState({
            controller: {
                state: {
                    axes: { axes: ['X', 'Y', 'Z', 'A'] },
                    status: { activeState: 'Idle' },
                },
            },
        });
        renderDRO();

        expect(mockAxisRows.A).toMatchObject({ axis: 'A', wpos: '45.00' });
    });

    it('shows an A row when Grbl is set to use the A axis', () => {
        mockStoreValues['workspace.rotaryAxis.useAaxisForGrbl'] = true;
        renderDRO();
        expect(mockAxisRows.A).toBeDefined();
    });

    it('updates when the rotary settings change', () => {
        renderDRO();
        expect(mockAxisRows.A).toBeUndefined();

        mockStoreValues['workspace.rotaryAxis.useAaxisForGrbl'] = true;
        act(() => {
            for (const listener of mockStoreListeners) {
                listener();
            }
        });

        expect(mockAxisRows.A).toBeDefined();
    });
});

//----------------------------------//
// ─── Buttons ─────────────────────//
//----------------------------------//

describe('DRO — Zero all and Go to XY', () => {
    it('zeroes all axes straight away when zero warnings are off', () => {
        renderDRO();

        fireEvent.click(screen.getByRole('button', { name: ZERO_ALL }));

        expect(mockZeroAllAxes).toHaveBeenCalledTimes(1);
        expect(mockCapture).toHaveBeenCalledWith('zero_all_axes');
    });

    it('asks first when zero warnings are on, and zeroes on Continue', () => {
        mockWorkspace.shouldWarnZero = true;
        renderDRO();

        fireEvent.click(screen.getByRole('button', { name: ZERO_ALL }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(mockZeroAllAxes).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

        expect(mockZeroAllAxes).toHaveBeenCalledTimes(1);
        expect(mockCapture).toHaveBeenCalledWith('zero_all_axes', {
            with_warning: true,
        });
    });

    it('does not zero when the warning is cancelled', () => {
        mockWorkspace.shouldWarnZero = true;
        renderDRO();

        fireEvent.click(screen.getByRole('button', { name: ZERO_ALL }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(mockZeroAllAxes).not.toHaveBeenCalled();
    });

    it('goes to XY zero', () => {
        renderDRO();

        fireEvent.click(screen.getByRole('button', { name: GO_XY }));

        expect(mockGoXYAxes).toHaveBeenCalledTimes(1);
        expect(mockCapture).toHaveBeenCalledWith('go_to_xy_axes');
    });

    it('goes to XA zero in rotary mode', () => {
        mockWorkspace.mode = 'ROTARY';
        renderDRO();

        fireEvent.click(screen.getByRole('button', { name: GO_XA }));

        expect(mockCapture).toHaveBeenCalledWith('go_to_xa_axes');
    });
});

//----------------------------------//
// ─── Shortcuts ───────────────────//
//----------------------------------//

describe('DRO — keyboard / shuttle shortcuts', () => {
    const run = (name: string) =>
        act(() => {
            mockShuttleEvents[name].callback();
        });

    it.each([
        ['ZERO_X_AXIS', 'X'],
        ['ZERO_Y_AXIS', 'Y'],
        ['ZERO_Z_AXIS', 'Z'],
        ['ZERO_A_AXIS', 'A'],
    ])('%s zeroes %s', (shortcut, axis) => {
        renderDRO();
        run(shortcut);
        expect(mockZeroWCS).toHaveBeenCalledWith(axis, 0);
    });

    it('ZERO_ALL_AXIS zeroes every axis', () => {
        renderDRO();
        run('ZERO_ALL_AXIS');
        expect(mockZeroAllAxes).toHaveBeenCalled();
    });

    it.each([
        ['GO_TO_X_AXIS_ZERO', 'X'],
        ['GO_TO_Y_AXIS_ZERO', 'Y'],
        ['GO_TO_Z_AXIS_ZERO', 'Z'],
        ['GO_TO_A_AXIS_ZERO', 'A'],
    ])('%s goes to %s zero', (shortcut, axis) => {
        renderDRO();
        run(shortcut);
        expect(mockGotoZero).toHaveBeenCalledWith(axis);
    });

    it('GO_TO_XY_AXIS_ZERO goes to XY zero', () => {
        renderDRO();
        run('GO_TO_XY_AXIS_ZERO');
        expect(mockGoXYAxes).toHaveBeenCalled();
    });

    it.each([
        'HOMING_GO_TO_BACK_LEFT_CORNER',
        'HOMING_GO_TO_BACK_RIGHT_CORNER',
        'HOMING_GO_TO_FRONT_LEFT_CORNER',
        'HOMING_GO_TO_FRONT_RIGHT_CORNER',
    ])('%s jogs to the corner when homing is on', (shortcut) => {
        mockReduxState = homingOn();
        renderDRO();

        run(shortcut);

        expect(mockCommand).toHaveBeenCalledTimes(1);
        const [type, gcode] = mockCommand.mock.calls[0];
        expect(type).toBe('gcode');
        expect(gcode[0]).toBe('G53 G21 G0 Z-2');
    });

    it('corner shortcuts do nothing when homing is off', () => {
        renderDRO();
        run('HOMING_GO_TO_BACK_LEFT_CORNER');
        run('HOMING_GO_TO_FRONT_RIGHT_CORNER');
        expect(mockCommand).not.toHaveBeenCalled();
    });

    describe('blocked shortcuts', () => {
        const allShortcuts = [
            'ZERO_X_AXIS',
            'ZERO_Y_AXIS',
            'ZERO_Z_AXIS',
            'ZERO_A_AXIS',
            'ZERO_ALL_AXIS',
            'GO_TO_A_AXIS_ZERO',
            'GO_TO_X_AXIS_ZERO',
            'GO_TO_Y_AXIS_ZERO',
            'GO_TO_Z_AXIS_ZERO',
            'GO_TO_XY_AXIS_ZERO',
            'HOMING_GO_TO_BACK_LEFT_CORNER',
            'HOMING_GO_TO_BACK_RIGHT_CORNER',
            'HOMING_GO_TO_FRONT_LEFT_CORNER',
            'HOMING_GO_TO_FRONT_RIGHT_CORNER',
        ];

        const expectNothingSent = () => {
            expect(mockZeroWCS).not.toHaveBeenCalled();
            expect(mockZeroAllAxes).not.toHaveBeenCalled();
            expect(mockGotoZero).not.toHaveBeenCalled();
            expect(mockGoXYAxes).not.toHaveBeenCalled();
            expect(mockCommand).not.toHaveBeenCalled();
        };

        it('do nothing when not connected', () => {
            renderDRO();
            mockReduxState = homingOn();
            mockReduxState.connection.isConnected = false;
            for (const shortcut of allShortcuts) {
                run(shortcut);
            }
            expectNothingSent();
        });

        it('do nothing while a job is running', () => {
            renderDRO();
            mockReduxState = homingOn();
            mockReduxState.controller.workflow.state = 'running';
            for (const shortcut of allShortcuts) {
                run(shortcut);
            }
            expectNothingSent();
        });

        it('do nothing when the machine is not idle', () => {
            renderDRO();
            mockReduxState = homingOn();
            mockReduxState.controller.state.status.activeState = 'Alarm';
            for (const shortcut of allShortcuts) {
                run(shortcut);
            }
            expectNothingSent();
        });
    });
});
