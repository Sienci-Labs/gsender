/**
 * Tests for the Machine Status pill at the top of the workspace
 *
 * Feature: the coloured status pill (Idle, Running, Alarm, ...).
 * - MachineStatus: shows the machine state in the right colour, or
 *   "Disconnected" / "Connecting...". In Alarm it shows the alarm code,
 *   a "?" help icon and a big unlock button.
 * - The unlock button does different things for different alarms:
 *   reset limits, run homing, confirm after a homing failure, or unlock.
 * - A plugin can show its own "busy" label instead of Idle/Running.
 * - UnlockButton: red in Alarm, says "Click to Run Homing" for alarm 11.
 * - AlarmDescriptionIcon: the "?" opens the alarm help.
 */

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import AlarmDescriptionIcon from 'app/features/MachineStatus/AlarmDescriptionIcon';
import MachineStatus from 'app/features/MachineStatus/MachineStatus';
import UnlockButton from 'app/features/MachineStatus/UnlockButton';
import pubsub from 'pubsub-js';
import { Provider } from 'react-redux';

// ─── Mocks ───────────────────────────────────────────────────────────
// The project turns every react-icons icon into nothing in tests. The "?"
// icon is the button here, so it gets a clickable stand-in.
jest.mock('react-icons/fa6', () => {
    const FaQuestion = (props: any) => (
        <svg data-testid="alarm-help" onClick={props.onClick} />
    );
    return new Proxy(
        {},
        { get: (_, name) => (name === 'FaQuestion' ? FaQuestion : () => null) },
    );
});

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
const mockCommand = require('app/lib/controller').default.command;

jest.mock('posthog-js', () => ({
    __esModule: true,
    default: { capture: jest.fn() },
}));
const mockCapture = require('posthog-js').default.capture;

let mockATC = false;
jest.mock('app/features/ATC/utils/ATCFunctions.ts', () => ({
    isATCAvailable: () => mockATC,
    sendATCHomingDialog: jest.fn(),
}));
const {
    sendATCHomingDialog: mockATCHoming,
} = require('app/features/ATC/utils/ATCFunctions.ts');

// The small unlock button in the corner has its own tests
jest.mock('app/features/UnlockButton', () => ({
    UnlockButton: () => <div data-testid="small-unlock" />,
    isHomingFailureAlarm: (code: unknown) =>
        typeof code === 'number' && [3, 4, 5, 6, 7].includes(code),
    confirmUnlockAfterHomingFailure: jest.fn(),
}));
const {
    confirmUnlockAfterHomingFailure: mockConfirmHomingFailure,
} = require('app/features/UnlockButton');

// ─── Helpers ─────────────────────────────────────────────────────────
type Setup = {
    activeState?: string | null;
    alarmCode?: number | string;
    isConnected?: boolean;
    port?: string | null;
    busy?: boolean;
    label?: string | null;
};

const renderStatus = ({
    activeState = 'Idle',
    alarmCode = 0,
    isConnected = true,
    port = 'COM3',
    busy,
    label,
}: Setup = {}) => {
    const state = {
        controller: { state: { status: { activeState, alarmCode } } },
        connection: { isConnected, port },
        pluginState: busy === undefined ? undefined : { busy, label },
    };
    const store = configureStore({ reducer: () => state });
    return render(
        <Provider store={store}>
            <MachineStatus />
        </Provider>,
    );
};

const pill = () =>
    screen.getByRole('status').querySelector('[class*="clip-path"]');

const unlockButton = () =>
    screen.getByRole('button', {
        name: /Click to (Unlock Machine|Run Homing)/,
    });

beforeEach(() => {
    jest.clearAllMocks();
    mockATC = false;
});

//----------------------------------//
// ─── States and colours ──────────//
//----------------------------------//

describe('MachineStatus: state and colour', () => {
    it.each([
        ['Idle', 'Idle', 'bg-gray-500'],
        ['Run', 'Running', 'bg-green-600'],
        ['Jog', 'Jogging', 'bg-green-600'],
        ['Check', 'Check', 'bg-green-600'],
        ['Home', 'Homing', 'bg-blue-600'],
        ['Hold', 'Hold', 'bg-yellow-600'],
        ['Door', 'Door', 'bg-yellow-600'],
        ['Tool', 'Tool Change', 'bg-purple-600'],
        ['Sleep', 'Sleep', 'bg-blue-300'],
    ])('%s shows "%s" in %s', (activeState, label, colour) => {
        renderStatus({ activeState });

        expect(screen.getByText(label)).toBeInTheDocument();
        expect(pill()).toHaveClass(colour);
    });

    it('shows an unknown state as it is', () => {
        renderStatus({ activeState: 'Mystery' });
        expect(screen.getByText('Mystery')).toBeInTheDocument();
    });

    it('shows "Disconnected" in dark grey with no connection', () => {
        renderStatus({ isConnected: false, port: null, activeState: null });

        expect(screen.getByText('Disconnected')).toBeInTheDocument();
        expect(pill()).toHaveClass('bg-gray-800');
    });

    it('ignores an old state once disconnected', () => {
        renderStatus({ isConnected: false, port: null, activeState: 'Run' });

        expect(screen.getByText('Disconnected')).toBeInTheDocument();
        expect(screen.queryByText('Running')).toBeNull();
    });

    it('shows "Connecting..." while waiting for the first status', () => {
        renderStatus({ activeState: null });
        expect(screen.getByText('Connecting...')).toBeInTheDocument();
    });

    it('counts an open port as connected', () => {
        renderStatus({ isConnected: false, port: 'COM3', activeState: 'Idle' });
        expect(screen.getByText('Idle')).toBeInTheDocument();
    });

    it('uses safe defaults with an empty store', () => {
        const store = configureStore({ reducer: () => ({}) });
        render(
            <Provider store={store}>
                <MachineStatus />
            </Provider>,
        );
        expect(screen.getByText('Disconnected')).toBeInTheDocument();
    });

    it('always shows the small unlock button', () => {
        renderStatus();
        expect(screen.getByTestId('small-unlock')).toBeInTheDocument();
    });

    it('announces changes to screen readers', () => {
        renderStatus();
        expect(screen.getByRole('status')).toHaveAttribute(
            'aria-live',
            'polite',
        );
    });

    it('uses big text for short labels', () => {
        renderStatus({ activeState: 'Idle' });
        expect(screen.getByText('Idle')).toHaveClass('text-3xl');
    });
});

//----------------------------------//
// ─── Plugin busy label ───────────//
//----------------------------------//

describe('MachineStatus: plugin busy label', () => {
    it.each(['Idle', 'Run', 'Jog', 'Check'])(
        'shows the plugin label instead of %s, in green',
        (activeState) => {
            renderStatus({ activeState, busy: true, label: 'Feeding' });

            expect(screen.getByText('Feeding')).toBeInTheDocument();
            expect(pill()).toHaveClass('bg-green-600');
            expect(pill()).not.toHaveClass('bg-gray-500');
        },
    );

    it('says "Running" when the plugin gives no label', () => {
        renderStatus({ activeState: 'Idle', busy: true, label: null });
        expect(screen.getByText('Running')).toBeInTheDocument();
    });

    it.each([
        ['Hold', 'Hold'],
        ['Door', 'Door'],
        ['Tool', 'Tool Change'],
    ])('never hides %s (safety)', (activeState, label) => {
        renderStatus({ activeState, busy: true, label: 'Feeding' });

        expect(screen.getByText(label)).toBeInTheDocument();
        expect(screen.queryByText('Feeding')).toBeNull();
    });

    it('never hides an alarm', () => {
        renderStatus({
            activeState: 'Alarm',
            alarmCode: 1,
            busy: true,
            label: 'Feeding',
        });

        expect(screen.getByText('Alarm')).toBeInTheDocument();
        expect(screen.queryByText('Feeding')).toBeNull();
    });

    it('uses smaller text for a long label', () => {
        renderStatus({
            activeState: 'Run',
            busy: true,
            label: 'Feeding the next sheet',
        });
        expect(screen.getByText('Feeding the next sheet')).toHaveClass(
            'text-xl',
        );
    });

    it('shows the normal state when not busy', () => {
        renderStatus({ activeState: 'Idle', busy: false, label: 'Feeding' });
        expect(screen.getByText('Idle')).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── Alarm ───────────────────────//
//----------------------------------//

describe('MachineStatus: alarm', () => {
    it('shows "Alarm" with the code, in red', () => {
        renderStatus({ activeState: 'Alarm', alarmCode: 1 });

        expect(screen.getByText('Alarm')).toBeInTheDocument();
        expect(screen.getByText('(1)')).toBeInTheDocument();
        expect(pill()).toHaveClass('bg-red-500');
    });

    it('shows the unlock button only in Alarm', () => {
        renderStatus({ activeState: 'Idle' });
        expect(screen.queryByText('Click to Unlock Machine')).toBeNull();
    });

    it('the "?" icon opens help for this alarm', () => {
        const spy = jest.spyOn(pubsub, 'publish');
        renderStatus({ activeState: 'Alarm', alarmCode: 2 });

        fireEvent.click(screen.getByTestId('alarm-help'));

        expect(spy).toHaveBeenCalledWith('helper:info', {
            kind: 'alarm',
            code: 2,
        });
        spy.mockRestore();
    });

    describe('unlock button', () => {
        it.each([1, 2, 10, 14, 17])(
            'alarm %s resets the limit switches',
            (alarmCode) => {
                renderStatus({ activeState: 'Alarm', alarmCode });

                fireEvent.click(unlockButton());

                expect(mockCommand).toHaveBeenCalledWith('reset:limit');
                expect(mockCapture).toHaveBeenCalledWith('machine_unlocked', {
                    alarm_code: alarmCode,
                    active_state: 'Alarm',
                    method: 'reset_limit',
                });
            },
        );

        it.each([11, 'Homing'])('alarm %s runs homing', (alarmCode) => {
            renderStatus({ activeState: 'Alarm', alarmCode });

            fireEvent.click(
                screen.getByRole('button', { name: /Click to Run Homing/ }),
            );

            expect(mockCommand).toHaveBeenCalledWith('homing');
            expect(mockCommand).toHaveBeenCalledTimes(1);
        });

        it('opens the ATC homing dialog when a tool changer is fitted', () => {
            mockATC = true;
            renderStatus({ activeState: 'Alarm', alarmCode: 11 });

            fireEvent.click(unlockButton());

            expect(mockATCHoming).toHaveBeenCalled();
            expect(mockCommand).not.toHaveBeenCalled();
        });

        it('asks for confirmation after a homing failure', () => {
            renderStatus({ activeState: 'Alarm', alarmCode: 6 });

            fireEvent.click(unlockButton());

            expect(mockConfirmHomingFailure).toHaveBeenCalledWith(
                6,
                expect.any(Function),
            );
            expect(mockCommand).not.toHaveBeenCalled();

            // when the user confirms, the machine is unlocked
            mockConfirmHomingFailure.mock.calls[0][1]();
            expect(mockCommand).toHaveBeenCalledWith('unlock');
        });

        it('unlocks for any other alarm', () => {
            renderStatus({ activeState: 'Alarm', alarmCode: 9 });

            fireEvent.click(unlockButton());

            expect(mockCommand).toHaveBeenCalledWith('unlock');
            expect(mockCapture).toHaveBeenCalledWith('machine_unlocked', {
                alarm_code: 9,
                active_state: 'Alarm',
                method: 'unlock',
            });
        });
    });
});

//----------------------------------//
// ─── UnlockButton ────────────────//
//----------------------------------//

describe('UnlockButton', () => {
    it('is red and says "Click to Unlock Machine" in Alarm', () => {
        render(
            <UnlockButton
                activeState="Alarm"
                alarmCode={1}
                onClick={jest.fn()}
            />,
        );
        const button = screen.getByRole('button', {
            name: /Click to Unlock Machine/,
        });

        expect(button).toHaveClass('bg-red-600');
    });

    it.each([11, 'Homing'] as const)(
        'says "Click to Run Homing" for alarm %s',
        (alarmCode) => {
            render(
                <UnlockButton
                    activeState="Alarm"
                    alarmCode={alarmCode}
                    onClick={jest.fn()}
                />,
            );
            expect(screen.getByText('Click to Run Homing')).toBeInTheDocument();
        },
    );

    it('is yellow and says unlock when not in Alarm', () => {
        render(
            <UnlockButton
                activeState="Hold"
                alarmCode={11}
                onClick={jest.fn()}
            />,
        );
        const button = screen.getByRole('button', {
            name: /Click to Unlock Machine/,
        });

        expect(button).toHaveClass('bg-yellow-600');
    });

    it('calls onClick', () => {
        const onClick = jest.fn();
        render(
            <UnlockButton
                activeState="Alarm"
                alarmCode={1}
                onClick={onClick}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: /Click to Unlock Machine/ }),
        );

        expect(onClick).toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── AlarmDescriptionIcon ────────//
//----------------------------------//

describe('AlarmDescriptionIcon', () => {
    it('opens help for the given alarm', () => {
        const spy = jest.spyOn(pubsub, 'publish');
        render(<AlarmDescriptionIcon code={10} />);

        fireEvent.click(screen.getByTestId('alarm-help'));

        expect(spy).toHaveBeenCalledWith('helper:info', {
            kind: 'alarm',
            code: 10,
        });
        spy.mockRestore();
    });

    it('uses alarm 1 when no code is given', () => {
        const spy = jest.spyOn(pubsub, 'publish');
        render(<AlarmDescriptionIcon code={undefined as any} />);

        fireEvent.click(screen.getByTestId('alarm-help'));

        expect(spy).toHaveBeenCalledWith('helper:info', {
            kind: 'alarm',
            code: 1,
        });
        spy.mockRestore();
    });
});
