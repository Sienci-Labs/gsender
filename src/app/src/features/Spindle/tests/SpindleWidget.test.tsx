/**
 * Tests for features/Spindle/index (the Spindle / Laser widget)
 *
 * Feature: the Spindle widget on the Carve page sends the commands that
 * turn the spindle or laser on and off.
 * - Forward = M3 S<speed>, Reverse = M4 S<speed>, Stop / Off = M5 S0
 * - Speed changes while the spindle runs are sent to the machine (after
 *   300 ms), and the speed is kept between $31 (min) and $30 (max).
 * - Laser On = G1F1 M3 S<power>, Laser Test turns on and off after the
 *   test duration.
 * - Spindle / Laser toggle switches $32 and moves the work zero by the
 *   laser offset.
 * - grblHAL: choose a spindle (M104 Q<id>).
 * - Keyboard / gamepad shortcuts work only when the machine is idle.
 *
 * The child components have their own tests (SpindleComponents.test.tsx),
 * so they are replaced here with stubs that record their props.
 */

import { act, render, screen } from '@testing-library/react';
import SpindleWidget from 'app/features/Spindle';
import pubsub from 'pubsub-js';

// ─── Child component stubs ───────────────────────────────────────────
let mockControlsProps: any = null;
jest.mock('app/features/Spindle/components/SpindleControls', () => ({
    __esModule: true,
    default: (props: any) => {
        mockControlsProps = props;
        return <div data-testid="spindle-controls" />;
    },
}));

let mockLaserProps: any = null;
jest.mock('app/features/Spindle/components/LaserControls', () => ({
    __esModule: true,
    default: (props: any) => {
        mockLaserProps = props;
        return <div data-testid="laser-controls" />;
    },
}));

let mockToggleProps: any = null;
jest.mock('app/features/Spindle/components/ModalToggle', () => ({
    __esModule: true,
    default: (props: any) => {
        mockToggleProps = props;
        return <div data-testid="mode-toggle" />;
    },
}));

let mockSelectorProps: any = null;
jest.mock('app/features/Spindle/components/SpindleSelector', () => ({
    __esModule: true,
    default: (props: any) => {
        mockSelectorProps = props;
        return <div data-testid="spindle-selector" />;
    },
}));

jest.mock('app/components/Widget', () => ({
    __esModule: true,
    default: ({ children }: any) => <div>{children}</div>,
}));

// ─── Saved widget settings (WidgetConfig) ────────────────────────────
jest.mock('app/features/WidgetConfig/WidgetConfig', () => {
    const values: Record<string, any> = {};
    const lodashGet = require('lodash/get');
    const lodashSet = require('lodash/set');
    return {
        __esModule: true,
        mockConfigValues: values,
        default: class {
            get(key: string, fallback?: unknown) {
                const value = lodashGet(values, key);
                return value === undefined
                    ? fallback
                    : JSON.parse(JSON.stringify(value));
            }
            set(key: string, value: unknown) {
                lodashSet(values, key, value);
            }
        },
    };
});
const mockConfigValues: Record<string, any> =
    require('app/features/WidgetConfig/WidgetConfig').mockConfigValues;

// ─── App services ────────────────────────────────────────────────────
const mockCommand = jest.fn();
const mockWriteln = jest.fn();
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: {
        type: 'Grbl',
        command: (...args: unknown[]) => mockCommand(...args),
        writeln: (...args: unknown[]) => mockWriteln(...args),
    },
}));
const mockController = require('app/lib/controller').default;

const mockCapture = jest.fn();
jest.mock('posthog-js', () => ({
    __esModule: true,
    default: { capture: (...args: unknown[]) => mockCapture(...args) },
}));

let mockModernFirmware = true;
jest.mock('app/lib/firmwareSemver.ts', () => ({
    firmwarePastVersion: () => mockModernFirmware,
}));

jest.mock('app/features/ATC/utils/ATCiConstants.ts', () => ({
    ATCI_SUPPORTED_VERSION: 20250627,
}));

const mockStoreValues: Record<string, unknown> = {};
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: (key: string, fallback?: unknown) =>
            key in mockStoreValues ? mockStoreValues[key] : fallback,
    },
}));

jest.mock('app/store/redux/slices/controller.slice', () => ({
    updatePartialControllerSettings: (payload: unknown) => ({
        type: 'updatePartialControllerSettings',
        payload,
    }),
    clearSpindles: () => ({ type: 'clearSpindles' }),
}));

// ─── Redux state ─────────────────────────────────────────────────────
let mockState: any = {};
const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    ...jest.requireActual('react-redux'),
    useDispatch: () => mockDispatch,
}));
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector(mockState),
}));
jest.mock('app/store/redux', () => ({
    __esModule: true,
    default: { getState: () => mockState },
}));

const makeState = (overrides: Record<string, any> = {}) => {
    const {
        settings = {},
        modal = {},
        controller = {},
        connected = true,
    } = overrides;
    return {
        connection: { isConnected: connected },
        controller: {
            type: 'Grbl',
            workflow: { state: 'idle' },
            state: { status: { activeState: 'Idle' } },
            modal: { spindle: 'M5', wcs: 'G54', units: 'G21', ...modal },
            wpos: { x: 10, y: 20 },
            spindles: [],
            settings: {
                settings: { $30: '24000', $31: '1000', $32: '0', ...settings },
            },
            ...controller,
        },
    };
};

const grblHAL = (extra: Record<string, any> = {}) =>
    makeState({ controller: { type: 'grblHAL', ...extra } });

const laserMode = (extra: Record<string, any> = {}) =>
    makeState({ settings: { $32: '1', ...extra } });

// G-code sent with controller.command('gcode', ...)
const gcodeSent = () =>
    mockCommand.mock.calls
        .filter(([type]) => type === 'gcode')
        .map(([, gcode]) => gcode);

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    for (const key of Object.keys(mockConfigValues)) {
        delete mockConfigValues[key];
    }
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockConfigValues.speed = 12000;
    // same laser defaults as the app's default settings
    mockConfigValues.laser = {
        power: 100,
        duration: 1,
        minPower: 0,
        maxPower: 255,
        xOffset: 0,
        yOffset: 0,
    };
    mockModernFirmware = true;
    mockController.type = 'Grbl';
    mockControlsProps = null;
    mockLaserProps = null;
    mockToggleProps = null;
    mockSelectorProps = null;
    mockState = makeState();
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    pubsub.clearAllSubscriptions();
    jest.useRealTimers();
    (console.log as jest.Mock).mockRestore();
});

const renderWidget = () => render(<SpindleWidget />);

//----------------------------------//
// ─── Layout ──────────────────────//
//----------------------------------//

describe('Spindle widget — layout', () => {
    it('shows the spindle controls in spindle mode ($32=0)', () => {
        renderWidget();

        expect(screen.getByTestId('spindle-controls')).toBeInTheDocument();
        expect(screen.queryByTestId('laser-controls')).toBeNull();
        expect(mockToggleProps.mode).toBe('spindle');
    });

    it('shows the laser controls in laser mode ($32=1)', () => {
        mockState = laserMode();
        renderWidget();

        expect(screen.getByTestId('laser-controls')).toBeInTheDocument();
        expect(screen.queryByTestId('spindle-controls')).toBeNull();
        expect(mockToggleProps.mode).toBe('laser');
    });

    it('shows the spindle picker only on grblHAL', () => {
        renderWidget();
        expect(screen.queryByTestId('spindle-selector')).toBeNull();

        mockState = grblHAL();
        renderWidget();
        expect(screen.getByTestId('spindle-selector')).toBeInTheDocument();
    });

    it('passes the speed and the $30 / $31 limits to the controls', () => {
        renderWidget();
        expect(mockControlsProps.state).toMatchObject({
            spindleSpeed: 12000,
            spindleMin: 1000,
            spindleMax: 24000,
        });
    });

    it('uses 1000 RPM when no speed was saved', () => {
        delete mockConfigValues.speed;
        renderWidget();
        expect(mockControlsProps.state.spindleSpeed).toBe(1000);
    });
});

//----------------------------------//
// ─── When buttons work ───────────//
//----------------------------------//

describe('Spindle widget — when the buttons work', () => {
    it('works when connected and idle', () => {
        renderWidget();
        expect(mockControlsProps.canClick).toBe(true);
        expect(mockToggleProps.disabled).toBe(false);
    });

    it.each([
        ['not connected', makeState({ connected: false })],
        [
            'a job is running',
            makeState({ controller: { workflow: { state: 'running' } } }),
        ],
        [
            'the machine is in alarm',
            makeState({
                controller: { state: { status: { activeState: 'Alarm' } } },
            }),
        ],
        [
            'the controller is not Grbl',
            makeState({ controller: { type: 'Marlin' } }),
        ],
    ])('is disabled when %s', (_reason, state) => {
        mockState = state;
        renderWidget();

        expect(mockControlsProps.canClick).toBe(false);
        expect(mockToggleProps.disabled).toBe(true);
    });
});

//----------------------------------//
// ─── Spindle commands ────────────//
//----------------------------------//

describe('Spindle widget — spindle commands', () => {
    it('Forward sends M3 with the speed', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM3());

        expect(gcodeSent()).toContain('M3 S12000');
        expect(mockCapture).toHaveBeenCalledWith('spindle_forward');
    });

    it('Reverse sends M4 with the speed', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM4());

        expect(gcodeSent()).toContain('M4 S12000');
        expect(mockCapture).toHaveBeenCalledWith('spindle_reverse');
    });

    it('Stop sends M5 S0', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM5({ type: 'spindle' }));

        expect(gcodeSent()).toContain('M5 S0');
        expect(mockCapture).toHaveBeenCalledWith('spindle_stopped');
    });

    it('Stop works with no options', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM5());

        expect(gcodeSent()).toContain('M5 S0');
        expect(mockCapture).toHaveBeenCalledWith('spindle_stopped');
    });

    it('uses the newest speed for Forward', () => {
        renderWidget();
        act(() => mockControlsProps.actions.handleSpindleSpeedChange(8000));
        act(() => mockControlsProps.actions.sendM3());

        expect(gcodeSent()).toContain('M3 S8000');
    });
});

//----------------------------------//
// ─── Spindle speed ───────────────//
//----------------------------------//

describe('Spindle widget — speed', () => {
    const speedCommands = () =>
        mockCommand.mock.calls.filter(
            ([type]) => type === 'spindlespeed:change',
        );

    it('saves a new speed without sending it while the spindle is off', () => {
        renderWidget();

        act(() => mockControlsProps.actions.handleSpindleSpeedChange(9000));
        act(() => {
            jest.advanceTimersByTime(500);
        });

        expect(mockControlsProps.state.spindleSpeed).toBe(9000);
        expect(mockConfigValues.speed).toBe(9000);
        expect(speedCommands()).toHaveLength(0);
    });

    it('sends the new speed 300 ms after it changes while the spindle runs', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM3());

        act(() => mockControlsProps.actions.handleSpindleSpeedChange(9000));
        expect(speedCommands()).toHaveLength(0);

        act(() => {
            jest.advanceTimersByTime(300);
        });
        expect(speedCommands()).toEqual([['spindlespeed:change', 9000]]);
    });

    it('sends only the last speed when the slider moves quickly', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM3());

        act(() => {
            mockControlsProps.actions.handleSpindleSpeedChange(5000);
            mockControlsProps.actions.handleSpindleSpeedChange(6000);
            mockControlsProps.actions.handleSpindleSpeedChange(7000);
        });
        act(() => {
            jest.advanceTimersByTime(300);
        });

        expect(speedCommands()).toEqual([['spindlespeed:change', 7000]]);
    });

    it('stops sending speed changes after Stop', () => {
        renderWidget();
        act(() => mockControlsProps.actions.sendM3());
        act(() => mockControlsProps.actions.sendM5({ type: 'spindle' }));

        act(() => mockControlsProps.actions.handleSpindleSpeedChange(9000));
        act(() => {
            jest.advanceTimersByTime(500);
        });

        expect(speedCommands()).toHaveLength(0);
    });

    it('limits a saved speed above $30 to the maximum', () => {
        mockConfigValues.speed = 50000;
        renderWidget();

        expect(mockControlsProps.state.spindleSpeed).toBe(24000);
        expect(mockConfigValues.speed).toBe(24000);
    });

    it('raises a saved speed below $31 to the minimum', () => {
        mockConfigValues.speed = 200;
        renderWidget();

        expect(mockControlsProps.state.spindleSpeed).toBe(1000);
    });

    it('uses 30000 / 1000 when the machine has no $30 / $31', () => {
        mockState = makeState();
        mockState.controller.settings.settings = {};
        mockConfigValues.mode = 'spindle';
        mockConfigValues.speed = 40000;
        renderWidget();

        expect(mockControlsProps.state.spindleMax).toBe(30000);
        expect(mockControlsProps.state.spindleMin).toBe(1000);
        expect(mockControlsProps.state.spindleSpeed).toBe(30000);
    });

    it('picks up new limits from the spindle settings', () => {
        renderWidget();

        act(() => {
            pubsub.publishSync('spindle:updated', {
                spindleMax: 18000,
                spindleMin: 500,
            });
        });

        // the machine's $30 / $31 win again on the next render
        expect(mockControlsProps.state.spindleMax).toBe(24000);
    });
});

//----------------------------------//
// ─── Laser commands ──────────────//
//----------------------------------//

describe('Spindle widget — laser', () => {
    beforeEach(() => {
        mockConfigValues.laser = { power: 50, duration: 2, maxPower: 1000 };
        mockState = laserMode();
    });

    it('Laser On uses the power % of the saved max (Grbl)', () => {
        renderWidget();
        act(() => mockLaserProps.actions.sendLaserM3());

        expect(gcodeSent()).toContain('G1F1 M3 S500');
        expect(mockCapture).toHaveBeenCalledWith('laser_on');
    });

    it('Laser On uses $730 as the max on grblHAL', () => {
        mockController.type = 'grblHAL';
        mockState = laserMode({ $730: '255' });
        mockState.controller.type = 'grblHAL';
        renderWidget();

        act(() => mockLaserProps.actions.sendLaserM3());

        expect(gcodeSent()).toContain('G1F1 M3 S127.5');
    });

    it('Off sends M5 S0 for the laser', () => {
        renderWidget();
        act(() => mockLaserProps.actions.sendM5({ type: 'laser' }));

        expect(gcodeSent()).toContain('M5 S0');
        expect(mockCapture).toHaveBeenCalledWith('laser_stopped');
    });

    it('saves a new power without sending it while the laser is off', () => {
        renderWidget();

        act(() => mockLaserProps.actions.handleLaserPowerChange(80));
        act(() => {
            jest.advanceTimersByTime(500);
        });

        expect(mockLaserProps.state.laser.power).toBe(80);
        expect(mockConfigValues.laser.power).toBe(80);
        expect(
            mockCommand.mock.calls.filter(
                ([type]) => type === 'laserpower:change',
            ),
        ).toHaveLength(0);
    });

    it('sends a new power 300 ms later while the laser is on', () => {
        renderWidget();
        act(() => mockLaserProps.actions.sendLaserM3());

        act(() => mockLaserProps.actions.handleLaserPowerChange(80));
        act(() => {
            jest.advanceTimersByTime(300);
        });

        expect(mockCommand).toHaveBeenCalledWith('laserpower:change', 80, 1000);
    });

    it('sends $730 as the max power on grblHAL', () => {
        mockController.type = 'grblHAL';
        mockState = laserMode({ $730: '255' });
        renderWidget();
        act(() => mockLaserProps.actions.sendLaserM3());

        act(() => mockLaserProps.actions.handleLaserPowerChange(20));
        act(() => {
            jest.advanceTimersByTime(300);
        });

        expect(mockCommand).toHaveBeenCalledWith('laserpower:change', 20, 255);
    });

    it.each([
        ['5', 5],
        ['-3', 3],
        ['abc', 0],
    ])('test duration "%s" is saved as %s seconds', (typed, saved) => {
        renderWidget();

        act(() =>
            mockLaserProps.actions.handleLaserDurationChange({
                target: { value: typed },
            }),
        );

        expect(mockLaserProps.state.laser.duration).toBe(saved);
    });

    it('Laser Test turns on, then off after the duration', () => {
        renderWidget();

        act(() => mockLaserProps.actions.runLaserTest());

        expect(mockCommand).toHaveBeenCalledWith('lasertest:on', 50, 2, 1000);
        expect(mockCapture).toHaveBeenCalledWith('laser_test_run', {
            power: 50,
            duration: 2,
        });
        expect(gcodeSent()).not.toContain('M5 S0');

        act(() => {
            jest.advanceTimersByTime(2000);
        });

        expect(gcodeSent()).toContain('M5 S0');
        // the automatic stop is not counted as a user stop
        expect(mockCapture).not.toHaveBeenCalledWith('laser_stopped');
    });

    it('Laser Test uses $730 as the max power on grblHAL', () => {
        mockController.type = 'grblHAL';
        mockState = laserMode({ $730: '200' });
        renderWidget();

        act(() => mockLaserProps.actions.runLaserTest());

        expect(mockCommand).toHaveBeenCalledWith('lasertest:on', 50, 2, 200);
    });

    it('picks up laser changes from the laser settings', () => {
        renderWidget();

        act(() => {
            pubsub.publishSync('laser:updated', { power: 25 });
        });

        expect(mockLaserProps.state.laser.power).toBe(25);
        expect(mockLaserProps.state.laser.duration).toBe(2);
    });
});

//----------------------------------//
// ─── Spindle ↔ Laser mode ────────//
//----------------------------------//

describe('Spindle widget — switching mode', () => {
    const modeEvents = () => {
        const events: string[] = [];
        pubsub.subscribe('spindle:mode', (_: string, mode: string) =>
            events.push(mode),
        );
        return events;
    };

    describe('spindle → laser (Grbl)', () => {
        beforeEach(() => {
            mockConfigValues.laser = {
                power: 50,
                duration: 2,
                minPower: 0,
                maxPower: 1000,
                xOffset: 5,
                yOffset: -3,
            };
        });

        it('sets $32=1, the laser power range and the laser offset', () => {
            const events = modeEvents();
            renderWidget();

            act(() => mockToggleProps.onChange());
            act(() => {
                jest.runOnlyPendingTimers();
            });

            // wpos 10,20 + offset 5,-3 in G54 (P1)
            expect(gcodeSent()).toContainEqual([
                'G21',
                'G10 L20 P1 X15 Y17',
                '$30=1000',
                '$31=0',
                '$32=1',
                'G21',
            ]);
            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'updatePartialControllerSettings',
                payload: { $30: '1000', $31: '0', $32: '1' },
            });
            expect(events).toContain('laser');
            expect(mockCapture).toHaveBeenCalledWith('spindle_mode_changed', {
                mode: 'laser',
            });
        });

        it('remembers the spindle $30 / $31 for later', () => {
            renderWidget();
            act(() => mockToggleProps.onChange());

            expect(mockConfigValues.spindleMax).toBe(24000);
            expect(mockConfigValues.spindleMin).toBe(1000);
        });

        it('stops a running spindle first', () => {
            mockState = makeState({ modal: { spindle: 'M3' } });
            renderWidget();

            act(() => mockToggleProps.onChange());

            const sent = gcodeSent();
            expect(sent[0]).toBe('M5');
        });

        it('does not send M5 when the spindle is already off', () => {
            renderWidget();
            act(() => mockToggleProps.onChange());
            expect(gcodeSent()).not.toContain('M5');
        });

        it('sends the offset in inches when the workspace is imperial', () => {
            mockStoreValues['workspace.units'] = 'in';
            mockConfigValues.laser.xOffset = 25.4;
            mockConfigValues.laser.yOffset = 0;
            mockState = makeState({ controller: { wpos: { x: 0, y: 0 } } });
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands[0]).toBe('G20');
            expect(commands[1]).toBe('G10 L20 P1 X1');
        });

        it.each([
            [{ xOffset: 5, yOffset: 0 }, 'G10 L20 P1 X15'],
            [{ xOffset: 0, yOffset: 4 }, 'G10 L20 P1 Y24'],
            [{ xOffset: 0, yOffset: 0 }, ''],
        ])('offset %j gives "%s"', (offset, expected) => {
            Object.assign(mockConfigValues.laser, offset);
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands[1]).toBe(expected);
        });

        it.each([
            ['G55', 'P2'],
            ['G59', 'P6'],
            ['G53', 'P0'],
        ])('uses the right coordinate system for %s', (wcs, p) => {
            mockState = makeState({ modal: { wcs } });
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands[1]).toContain(`G10 L20 ${p} `);
        });
    });

    describe('laser → spindle (Grbl)', () => {
        beforeEach(() => {
            mockConfigValues.spindleMax = 18000;
            mockConfigValues.spindleMin = 500;
            mockConfigValues.laser = {
                power: 50,
                duration: 2,
                minPower: 0,
                maxPower: 1000,
                xOffset: 5,
                yOffset: -3,
            };
            mockState = laserMode({ $30: '1000', $31: '0' });
        });

        it('sets $32=0, the saved spindle range and moves zero back', () => {
            const events = modeEvents();
            renderWidget();

            act(() => mockToggleProps.onChange());
            act(() => {
                jest.runOnlyPendingTimers();
            });

            // spindle offset is the laser offset reversed: 10-5, 20+3
            expect(gcodeSent()).toContainEqual([
                'G21',
                'G10 L20 P1 X5 Y23',
                '$30=18000',
                '$31=500',
                '$32=0',
                'G21',
            ]);
            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'updatePartialControllerSettings',
                payload: { $30: '18000', $31: '500', $32: '0' },
            });
            expect(events).toContain('spindle');
        });

        it('remembers the laser power range for later', () => {
            renderWidget();
            act(() => mockToggleProps.onChange());

            expect(mockConfigValues.laser.maxPower).toBe(1000);
            expect(mockConfigValues.laser.minPower).toBe(0);
        });

        it('turns a running laser off first', () => {
            mockState = laserMode({ $30: '1000', $31: '0' });
            mockState.controller.modal.spindle = 'M3';
            renderWidget();

            act(() => mockToggleProps.onChange());

            expect(gcodeSent()[0]).toBe('M5');
        });

        it.each([
            [{ xOffset: 5, yOffset: 0 }, 'G10 L20 P1 X5'],
            [{ xOffset: 0, yOffset: 4 }, 'G10 L20 P1 Y16'],
            [{ xOffset: 0, yOffset: 0 }, ''],
        ])('offset %j gives "%s"', (offset, expected) => {
            Object.assign(mockConfigValues.laser, offset);
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands[1]).toBe(expected);
        });

        it('sends the offset in inches when the workspace is imperial', () => {
            mockStoreValues['workspace.units'] = 'in';
            Object.assign(mockConfigValues.laser, {
                xOffset: 0,
                yOffset: -25.4,
            });
            mockState = laserMode({ $30: '1000', $31: '0' });
            mockState.controller.wpos = { x: 0, y: 0 };
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands[0]).toBe('G20');
            expect(commands[1]).toBe('G10 L20 P1 Y1');
        });
    });

    // NOTE (Zendesk #38774): on grblHAL these tests check that gSender sends
    // a G10 L20 laser offset when the mode changes. The firmware's Spindle
    // offset plugin also applies the same offset, so the offset ends up
    // applied twice. If the developers fix this by not sending G10 L20 on
    // grblHAL, change these tests to expect no G10 L20 line.
    describe('on grblHAL', () => {
        beforeEach(() => {
            mockConfigValues.laser = {
                power: 50,
                duration: 2,
                minPower: 0,
                maxPower: 1000,
                xOffset: 99,
                yOffset: 99,
            };
        });

        it('to laser: only sets $32 and uses the $741 / $742 offsets', () => {
            mockState = makeState({
                controller: { type: 'grblHAL' },
                settings: { $741: '2', $742: '3' },
            });
            renderWidget();

            act(() => mockToggleProps.onChange());

            expect(gcodeSent()).toContainEqual([
                'G21',
                'G10 L20 P1 X12 Y23',
                '$32=1',
                'G21',
            ]);
            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'updatePartialControllerSettings',
                payload: { $32: '1' },
            });
            expect(mockConfigValues.spindleMax).toBeUndefined();
        });

        it('prefers the $770 / $771 offsets over $741 / $742', () => {
            mockState = makeState({
                controller: { type: 'grblHAL' },
                settings: { $741: '2', $742: '3', $770: '1', $771: '1' },
            });
            renderWidget();

            act(() => mockToggleProps.onChange());

            expect(gcodeSent()[0][1]).toBe('G10 L20 P1 X11 Y21');
        });

        it('to spindle with an SLB laser: only sets $32', () => {
            mockState = makeState({
                controller: {
                    type: 'grblHAL',
                    spindles: [
                        {
                            id: '1',
                            label: 'SLB_LASER',
                            enabled: true,
                            capabilities: 'L',
                        },
                    ],
                },
                settings: { $32: '1', $741: '2', $742: '3' },
            });
            renderWidget();

            act(() => mockToggleProps.onChange());

            expect(gcodeSent()).toContainEqual([
                'G21',
                'G10 L20 P1 X8 Y17',
                '$32=0',
                'G21',
            ]);
            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'updatePartialControllerSettings',
                payload: { $32: '0' },
            });
        });

        it('to spindle without an SLB laser: also sets $30 / $31', () => {
            mockConfigValues.spindleMax = 18000;
            mockConfigValues.spindleMin = 500;
            mockState = makeState({
                controller: { type: 'grblHAL' },
                settings: { $32: '1' },
            });
            renderWidget();

            act(() => mockToggleProps.onChange());

            const [commands] = gcodeSent();
            expect(commands).toContain('$30=18000');
            expect(commands).toContain('$31=500');
        });
    });

    it('when not connected, uses the saved mode', () => {
        mockConfigValues.mode = 'laser';
        mockState = makeState({ connected: false });
        renderWidget();

        // the switch follows $32 (0), but the saved mode is laser
        act(() => mockToggleProps.onChange());

        expect(gcodeSent()[0]).toContain('$32=0');
    });

    it('fixes a saved mode that does not match $32 on connect', () => {
        mockConfigValues.mode = 'laser';
        const events = modeEvents();
        renderWidget();
        act(() => {
            jest.runOnlyPendingTimers();
        });

        expect(mockConfigValues.mode).toBe('spindle');
        expect(events).toContain('spindle');
    });
});

//----------------------------------//
// ─── grblHAL spindle picker ──────//
//----------------------------------//

describe('Spindle widget — grblHAL spindle picker', () => {
    const spindles = [
        { id: '0', label: 'PWM', enabled: true, capabilities: 'VL' },
        { id: '1', label: 'SLB_LASER', enabled: false, capabilities: 'L' },
    ];

    it('selects a spindle with M104 and asks for the list again', () => {
        mockState = grblHAL({ spindles });
        renderWidget();

        act(() =>
            mockSelectorProps.onChange({ label: 'SLB_LASER (L)', value: '1' }),
        );

        expect(mockDispatch).toHaveBeenCalledWith({ type: 'clearSpindles' });
        expect(gcodeSent()).toContainEqual(['M104 Q1', '$spindlesh']);
        expect(mockCapture).toHaveBeenCalledWith('spindle_selected', {
            spindle: 'SLB_LASER (L)',
        });
    });

    it('uses $spindles on older firmware', () => {
        mockModernFirmware = false;
        mockState = grblHAL({ spindles });
        renderWidget();

        act(() => mockSelectorProps.onChange({ label: 'PWM', value: '0' }));

        expect(gcodeSent()).toContainEqual(['M104 Q0', '$spindles']);
    });

    it('shows the enabled spindle', () => {
        mockState = grblHAL({ spindles });
        renderWidget();
        expect(mockSelectorProps.spindle.label).toBe('PWM');
    });

    it('shows "Default Spindle" when no list has arrived', () => {
        mockState = grblHAL();
        renderWidget();
        expect(mockSelectorProps.spindle).toMatchObject({
            label: 'Default Spindle',
            id: '0',
        });
    });

    it('keeps showing the picked spindle while the list reloads', () => {
        mockState = grblHAL({ spindles });
        const { rerender } = renderWidget();

        act(() =>
            mockSelectorProps.onChange({ label: 'SLB_LASER (L)', value: '1' }),
        );
        // list cleared, then returned with nothing enabled yet
        mockState = grblHAL({
            spindles: spindles.map((s) => ({ ...s, enabled: false })),
        });
        rerender(<SpindleWidget />);

        expect(mockSelectorProps.spindle.label).toBe('SLB_LASER');
    });

    it('keeps the last known spindle when the list is empty', () => {
        mockState = grblHAL({ spindles });
        const { rerender } = renderWidget();

        mockState = grblHAL({ spindles: [] });
        rerender(<SpindleWidget />);

        expect(mockSelectorProps.spindle.label).toBe('PWM');
    });

    it('forgets the spindle after disconnecting', () => {
        mockState = grblHAL({ spindles });
        const { rerender } = renderWidget();

        mockState = grblHAL({ spindles: [] });
        mockState.connection.isConnected = false;
        rerender(<SpindleWidget />);
        rerender(<SpindleWidget />);

        expect(mockSelectorProps.spindle.label).toBe('Default Spindle');
    });

    describe('opening the picker', () => {
        it('asks for the spindle list when it is empty', () => {
            mockState = grblHAL();
            renderWidget();

            mockSelectorProps.onMenuOpen();

            expect(mockWriteln).toHaveBeenCalledWith('$spindlesh');
        });

        it('uses $spindles on older firmware', () => {
            mockModernFirmware = false;
            mockState = grblHAL();
            renderWidget();

            mockSelectorProps.onMenuOpen();

            expect(mockWriteln).toHaveBeenCalledWith('$spindles');
        });

        it('does not ask when the list is already there', () => {
            mockState = grblHAL({ spindles });
            renderWidget();

            mockSelectorProps.onMenuOpen();

            expect(mockWriteln).not.toHaveBeenCalled();
        });
    });
});

//----------------------------------//
// ─── Shortcuts ───────────────────//
//----------------------------------//

describe('Spindle widget — shortcuts', () => {
    const press = (name: string) =>
        act(() => {
            pubsub.publishSync(`shortcut:${name}`, {});
        });

    describe('in spindle mode', () => {
        it('CW_LASER_ON starts the spindle forward', () => {
            renderWidget();
            press('CW_LASER_ON');
            expect(gcodeSent()).toContain('M3 S12000');
        });

        it('CCW_LASER_TEST starts the spindle in reverse', () => {
            renderWidget();
            press('CCW_LASER_TEST');
            expect(gcodeSent()).toContain('M4 S12000');
        });

        it('STOP_LASER_OFF stops it', () => {
            renderWidget();
            press('STOP_LASER_OFF');
            expect(gcodeSent()).toContain('M5 S0');
        });

        it('TOGGLE_SPINDLE_LASER_MODE switches to laser', () => {
            renderWidget();
            press('TOGGLE_SPINDLE_LASER_MODE');
            expect(gcodeSent()[0]).toContain('$32=1');
        });
    });

    describe('in laser mode', () => {
        beforeEach(() => {
            mockConfigValues.laser = { power: 50, duration: 3, maxPower: 1000 };
            mockConfigValues.mode = 'laser';
            mockState = laserMode();
        });

        it('CW_LASER_ON turns the laser on', () => {
            renderWidget();
            press('CW_LASER_ON');
            expect(gcodeSent()).toContain('G1F1 M3 S500');
        });

        it('CCW_LASER_TEST runs a laser test and turns it off after', () => {
            renderWidget();
            press('CCW_LASER_TEST');

            expect(mockCommand).toHaveBeenCalledWith(
                'lasertest:on',
                50,
                3,
                1000,
            );
            act(() => {
                jest.advanceTimersByTime(3000);
            });
            expect(gcodeSent()).toContain('M5 S0');
        });

        it('CCW_LASER_TEST uses $730 on grblHAL', () => {
            mockController.type = 'grblHAL';
            mockState = laserMode({ $730: '255' });
            renderWidget();
            press('CCW_LASER_TEST');

            expect(mockCommand).toHaveBeenCalledWith(
                'lasertest:on',
                50,
                3,
                255,
            );
        });
    });

    describe('blocked', () => {
        const shortcuts = [
            'CW_LASER_ON',
            'CCW_LASER_TEST',
            'STOP_LASER_OFF',
            'TOGGLE_SPINDLE_LASER_MODE',
        ];

        it.each([
            ['not connected', { connection: { isConnected: false } }],
            ['a job is running', { workflow: { state: 'running' } }],
            [
                'the machine is not idle',
                { state: { status: { activeState: 'Hold' } } },
            ],
            ['the controller is not Grbl', { type: 'Marlin' }],
        ])('do nothing when %s', (_reason, change: any) => {
            renderWidget();
            if (change.connection) {
                mockState.connection = change.connection;
            } else {
                Object.assign(mockState.controller, change);
            }
            mockCommand.mockClear();

            for (const shortcut of shortcuts) {
                press(shortcut);
            }

            expect(mockCommand).not.toHaveBeenCalled();
        });
    });

    it('stops listening to shortcuts after the widget closes', () => {
        const { unmount } = renderWidget();
        unmount();
        mockCommand.mockClear();

        press('CW_LASER_ON');

        expect(mockCommand).not.toHaveBeenCalled();
    });
});
