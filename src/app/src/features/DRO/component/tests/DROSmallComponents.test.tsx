/**
 * Tests for the small DRO components:
 *  - RapidPositionButtons: the four corner buttons that send the machine to
 *    a corner of the bed (only after the machine has homed).
 *  - Parking: the "Go to Park Location" button and its keyboard/shuttle
 *    shortcut.
 *  - UnitBadge: the mm / in badge in the corner of the DRO; on a remote
 *    pendant it opens a dialog to change units.
 *  - HomingSwitch: the Home button and the single-axis homing switch.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { HomingSwitch } from 'app/features/DRO/component/HomingSwitch';
import { Parking } from 'app/features/DRO/component/Parking';
import { RapidPositionButtons } from 'app/features/DRO/component/RapidPositionButtons';
import { UnitBadge } from 'app/features/DRO/component/UnitBadge';

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

let mockReduxState: any = {};
jest.mock('react-redux', () => ({
    ...jest.requireActual('react-redux'),
    useSelector: (selector: (state: any) => unknown) =>
        selector(mockReduxState),
}));

jest.mock('app/store/redux', () => ({
    __esModule: true,
    default: { getState: () => mockReduxState, dispatch: jest.fn() },
}));

const mockCommand = jest.fn();
jest.mock('app/lib/controller.ts', () => ({
    __esModule: true,
    default: { command: (...args: unknown[]) => mockCommand(...args) },
}));

jest.mock('app/store', () => {
    const values: Record<string, unknown> = {};
    return {
        __esModule: true,
        mockStoreValues: values,
        default: {
            get: (key: string, fallback?: unknown) =>
                key in values ? values[key] : fallback,
            set: jest.fn((key: string, value: unknown) => {
                values[key] = value;
            }),
        },
    };
});
const storeModule = require('app/store');
const mockStoreValues: Record<string, unknown> = storeModule.mockStoreValues;
const mockStoreSet = storeModule.default.set as jest.Mock;

// Capture the shortcut callbacks registered by Parking
let mockShuttleEvents: any = null;
jest.mock('app/hooks/useShuttleEvents', () => ({
    __esModule: true,
    default: (events: any) => {
        mockShuttleEvents = events;
    },
}));
const mockUseKeybinding = jest.fn();
jest.mock('app/lib/useKeybinding', () => ({
    __esModule: true,
    default: (...args: unknown[]) => mockUseKeybinding(...args),
}));

let mockUnits = 'mm';
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: mockUnits }),
}));

const mockHomeMachine = jest.fn();
jest.mock('app/features/DRO/utils/DRO.ts', () => ({
    homeMachine: (...args: unknown[]) => mockHomeMachine(...args),
}));

const makeState = (overrides: Record<string, any> = {}) => ({
    connection: { isConnected: true },
    controller: {
        hasHomed: true,
        homingFlag: false,
        settings: {
            settings: {
                $22: '1',
                $23: '0',
                $27: '2',
                $130: '300',
                $131: '200',
            },
        },
        state: { status: { activeState: 'Idle' } },
        workflow: { state: 'idle' },
        ...overrides,
    },
});

beforeEach(() => {
    jest.clearAllMocks();
    mockReduxState = makeState();
    mockUnits = 'mm';
    mockShuttleEvents = null;
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
});

//----------------------------------//
// ─── RapidPositionButtons ────────//
//----------------------------------//

describe('RapidPositionButtons', () => {
    const corners = [
        ['Go to Back Left Corner', 'BL'],
        ['Go to Back Right Corner', 'BR'],
        ['Go to Front Left Corner', 'FL'],
        ['Go to Front Right Corner', 'FR'],
    ];

    it('shows the four corner buttons', () => {
        render(<RapidPositionButtons />);
        for (const [label] of corners) {
            expect(
                screen.getByRole('button', { name: label }),
            ).toBeInTheDocument();
        }
    });

    it.each(corners)('clicking "%s" moves to that corner', (label, corner) => {
        render(<RapidPositionButtons />);

        fireEvent.click(screen.getByRole('button', { name: label }));

        expect(mockCommand).toHaveBeenCalledTimes(1);
        const [type, gcode] = mockCommand.mock.calls[0];
        expect(type).toBe('gcode');
        expect(gcode[0]).toBe('G53 G21 G0 Z-2');
        expect(gcode[1]).toMatch(/^G53 G21 G0 X/);
        expect(mockCapture).toHaveBeenCalledWith('jog_to_corner', {
            corner,
            homing_direction: '0',
            homing_flag: false,
            pull_off: 2,
        });
    });

    it.each(corners)('Enter and Space on "%s" move too', (label) => {
        render(<RapidPositionButtons />);
        const button = screen.getByRole('button', { name: label });

        fireEvent.keyDown(button, { key: 'Enter' });
        fireEvent.keyDown(button, { key: ' ' });
        fireEvent.keyDown(button, { key: 'a' });

        expect(mockCommand).toHaveBeenCalledTimes(2);
    });

    it('does nothing before the machine has homed', () => {
        mockReduxState = makeState({ hasHomed: false });
        render(<RapidPositionButtons />);

        fireEvent.click(screen.getByRole('button', { name: corners[0][0] }));

        expect(mockCommand).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: corners[0][0] })).toHaveClass(
            'cursor-not-allowed',
        );
    });

    it('does nothing when disabled and is removed from tab order', () => {
        render(<RapidPositionButtons disabled />);
        const button = screen.getByRole('button', { name: corners[3][0] });

        fireEvent.click(button);

        expect(mockCommand).not.toHaveBeenCalled();
        expect(button).toHaveAttribute('tabindex', '-1');
    });

    it('uses defaults when $23 and $27 are not reported', () => {
        mockReduxState = makeState({
            settings: { settings: { $22: '1', $130: '300', $131: '200' } },
        });
        render(<RapidPositionButtons />);

        fireEvent.click(screen.getByRole('button', { name: corners[0][0] }));

        expect(mockCommand.mock.calls[0][1][0]).toBe('G53 G21 G0 Z-1');
    });
});

//----------------------------------//
// ─── Parking ─────────────────────//
//----------------------------------//

describe('Parking', () => {
    const PARK = 'Go to Park Location';

    beforeEach(() => {
        mockStoreValues['workspace.park'] = { x: -10, y: -20, z: -5 };
    });

    it('is hidden when not connected', () => {
        render(<Parking isConnected={false} homingEnabled />);
        expect(screen.queryByRole('button', { name: PARK })).toBeNull();
    });

    it('is hidden when homing is off', () => {
        render(<Parking isConnected homingEnabled={false} />);
        expect(screen.queryByRole('button', { name: PARK })).toBeNull();
    });

    it('moves to the park location when clicked', () => {
        render(<Parking isConnected homingEnabled />);

        fireEvent.click(screen.getByRole('button', { name: PARK }));

        expect(mockCommand).toHaveBeenCalledWith('gcode', [
            'G53 G21 G0 Z-2',
            'G53 G21 G0 X-10 Y-20',
            'G53 G21 G0 Z-5',
        ]);
        expect(mockCapture).toHaveBeenCalledWith('go_to_park_location', {
            homing_enabled: true,
            is_connected: true,
            is_disabled: false,
        });
    });

    it('is disabled before the machine has homed', () => {
        mockReduxState = makeState({ hasHomed: false });
        render(<Parking isConnected homingEnabled />);
        expect(screen.getByRole('button', { name: PARK })).toBeDisabled();
    });

    it('is disabled when the disabled prop is set', () => {
        render(<Parking isConnected homingEnabled disabled />);
        expect(screen.getByRole('button', { name: PARK })).toBeDisabled();
    });

    it('registers the park shortcut', () => {
        render(<Parking isConnected homingEnabled />);

        expect(mockShuttleEvents.HOMING_PARK).toMatchObject({
            cmd: 'HOMING_PARK',
            isActive: true,
        });
        expect(mockUseKeybinding).toHaveBeenCalledWith(mockShuttleEvents);
    });

    describe('park shortcut', () => {
        const runShortcut = () =>
            act(() => {
                mockShuttleEvents.HOMING_PARK.callback();
            });

        it('parks when idle and connected', () => {
            render(<Parking isConnected homingEnabled />);
            runShortcut();
            expect(mockCommand).toHaveBeenCalledTimes(1);
        });

        it('parks while jogging', () => {
            mockReduxState = makeState({
                state: { status: { activeState: 'Jog' } },
            });
            render(<Parking isConnected homingEnabled />);
            runShortcut();
            expect(mockCommand).toHaveBeenCalledTimes(1);
        });

        it('does nothing when not connected', () => {
            render(<Parking isConnected homingEnabled />);
            mockReduxState = {
                ...makeState(),
                connection: { isConnected: false },
            };
            runShortcut();
            expect(mockCommand).not.toHaveBeenCalled();
        });

        it('does nothing while a job is running', () => {
            mockReduxState = makeState({ workflow: { state: 'running' } });
            render(<Parking isConnected homingEnabled />);
            runShortcut();
            expect(mockCommand).not.toHaveBeenCalled();
        });

        it('does nothing when the machine is not idle', () => {
            mockReduxState = makeState({
                state: { status: { activeState: 'Alarm' } },
            });
            render(<Parking isConnected homingEnabled />);
            runShortcut();
            expect(mockCommand).not.toHaveBeenCalled();
        });

        it('does nothing when the button is disabled', () => {
            render(<Parking isConnected homingEnabled disabled />);
            runShortcut();
            expect(mockCommand).not.toHaveBeenCalled();
        });
    });
});

//----------------------------------//
// ─── UnitBadge ───────────────────//
//----------------------------------//

describe('UnitBadge', () => {
    const badge = () =>
        screen.getByRole('button', { name: /Current units are/ });

    it('shows the current units', () => {
        render(<UnitBadge isRemote={false} />);

        expect(badge()).toHaveAccessibleName(
            'Current units are mm. Click to change.',
        );
        expect(badge()).toHaveTextContent('Units:');
        expect(badge()).toHaveTextContent('mm');
    });

    it('shows "Inch" in the compact label for imperial units', () => {
        mockUnits = 'in';
        render(<UnitBadge isRemote={false} />);
        expect(badge()).toHaveTextContent('Inch');
    });

    it('does not open the units dialog on the desktop', () => {
        render(<UnitBadge isRemote={false} />);

        fireEvent.pointerUp(badge());
        fireEvent.keyDown(badge(), { key: 'Enter' });

        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('opens the units dialog on a remote pendant (pointer)', () => {
        render(<UnitBadge isRemote />);
        fireEvent.pointerUp(badge());
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it.each(['Enter', ' '])(
        'opens the units dialog on a remote pendant (%j key)',
        (key) => {
            render(<UnitBadge isRemote />);
            fireEvent.keyDown(badge(), { key });
            expect(screen.getByRole('dialog')).toBeInTheDocument();
        },
    );

    it('ignores other keys', () => {
        render(<UnitBadge isRemote />);
        fireEvent.keyDown(badge(), { key: 'a' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('saves the chosen units when the dialog closes', () => {
        render(<UnitBadge isRemote />);
        fireEvent.pointerUp(badge());

        fireEvent.click(screen.getByRole('radio', { name: 'Inches' }));
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        expect(mockStoreSet).toHaveBeenCalledWith('workspace.units', 'in');
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('keeps the current units if nothing is changed', () => {
        render(<UnitBadge isRemote />);
        fireEvent.pointerUp(badge());

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        expect(mockStoreSet).toHaveBeenCalledWith('workspace.units', 'mm');
    });
});

//----------------------------------//
// ─── HomingSwitch ────────────────//
//----------------------------------//

describe('HomingSwitch', () => {
    const renderSwitch = (props: Record<string, any> = {}) => {
        const onChange = jest.fn();
        render(
            <HomingSwitch
                onChange={onChange}
                homingValue={false}
                disabled={false}
                singleAxisHoming
                {...props}
            />,
        );
        return { onChange };
    };

    it('runs homing when Home is clicked', () => {
        renderSwitch();

        fireEvent.click(screen.getByRole('button', { name: 'Home' }));

        expect(mockHomeMachine).toHaveBeenCalledTimes(1);
    });

    it('disables Home and the switch when disabled', () => {
        renderSwitch({ disabled: true });

        expect(screen.getByRole('button', { name: 'Home' })).toBeDisabled();
        expect(
            screen.getByRole('switch', { name: 'Toggle single axis homing' }),
        ).toBeDisabled();
    });

    it('shows the switch state', () => {
        renderSwitch({ homingValue: true });
        expect(
            screen.getByRole('switch', { name: 'Toggle single axis homing' }),
        ).toBeChecked();
    });

    it('hides the switch when single-axis homing is not available', () => {
        renderSwitch({ singleAxisHoming: false });
        expect(
            screen.getByRole('switch', {
                name: 'Toggle single axis homing',
                hidden: true,
            }),
        ).toHaveClass('hidden');
    });

    it('calls onChange when the switch is toggled', () => {
        const { onChange } = renderSwitch();

        fireEvent.click(
            screen.getByRole('switch', { name: 'Toggle single axis homing' }),
        );

        expect(onChange).toHaveBeenCalled();
    });
});
