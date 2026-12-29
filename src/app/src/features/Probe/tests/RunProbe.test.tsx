import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

// --- Mocks ---

jest.mock('app/components/shadcn/Dialog', () => ({
    Dialog: ({ children }: any) => <div>{children}</div>,
    DialogContent: ({ children, className }: any) => (
        <div className={className}>{children}</div>
    ),
    DialogHeader: ({ children }: any) => <div>{children}</div>,
    DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));

jest.mock('app/components/Button', () => ({
    Button: ({ onClick, disabled, children }: any) => (
        <button onClick={onClick} disabled={disabled}>
            {children}
        </button>
    ),
}));

let mockSelectorState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: any) => selector(mockSelectorState),
}));

jest.mock('app/lib/toaster', () => ({
    toast: {
        info: jest.fn(),
        error: jest.fn(),
    },
}));

jest.mock('../ProbeCircuitStatus', () => ({ connected, probeActive }: any) => (
    <div
        data-testid="probe-circuit-status"
        data-connected={String(connected)}
        data-probe-active={String(probeActive)}
    />
));

jest.mock('../ProbeImage', () => ({ probeCommand, touchplateType }: any) => (
    <div
        data-testid="probe-image"
        data-command={probeCommand?.id}
        data-touchplate-type={touchplateType}
    />
));

jest.mock('app/constants', () => ({
    PROBING_CATEGORY: 'PROBING_CATEGORY',
}));

const mockUseKeybinding = jest.fn();
jest.mock(
    'app/lib/useKeybinding',
    () => (events: unknown) => mockUseKeybinding(events),
);

const mockUseShuttleEvents = jest.fn();
jest.mock(
    'app/hooks/useShuttleEvents',
    () => (events: unknown) => mockUseShuttleEvents(events),
);

jest.mock('app/lib/constants', () => ({
    TOUCHPLATE_TYPE_3D: '3D Touchplate',
}));

import { toast } from 'app/lib/toaster';
import RunProbe from '../RunProbe';

const makeState = (overrides = {}) => ({
    connectionMade: false,
    connectionMadeRef: { current: false },
    canClick: true,
    show: true,
    availableProbeCommands: [
        {
            id: 'Z Touch',
            safe: false,
            tool: false,
            axes: { x: false, y: false, z: true },
        },
    ],
    selectedProbeCommand: 0,
    touchplate: { touchplateType: 'Standard Touchplate' },
    connectivityTest: true,
    ...overrides,
});

const makeActions = () => ({
    onOpenChange: jest.fn(),
    setProbeConnectivity: jest.fn(),
    generateProbeCommands: jest.fn(() => ['G21', 'G38.2']),
    runProbeCommands: jest.fn(),
    returnProbeConnectivity: jest.fn(() => false),
});

describe('RunProbe', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSelectorState = {
            controller: { state: { status: { pinState: { P: false } } } },
        };
    });

    describe('rendering', () => {
        it('shows the probe command id in the dialog title', () => {
            const state = makeState();
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(screen.getByText('Probe - Z Touch')).toBeInTheDocument();
        });

        it('applies the hidden class when show is false', () => {
            const state = makeState({ show: false });
            const { container } = render(
                <RunProbe state={state} actions={makeActions()} />,
            );

            expect(container.querySelector('.hidden')).not.toBeNull();
        });

        it('does not apply the hidden class when show is true', () => {
            const state = makeState({ show: true });
            const { container } = render(
                <RunProbe state={state} actions={makeActions()} />,
            );

            expect(container.querySelector('.hidden')).toBeNull();
        });

        it('shows the 3D-specific circuit-check instruction for a 3D touchplate', () => {
            const state = makeState({
                touchplate: { touchplateType: '3D Touchplate' },
            });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(
                screen.getByText(/Gently push the probe needle/),
            ).toBeInTheDocument();
        });

        it('shows the standard touch-plate instruction for a non-3D touchplate', () => {
            const state = makeState({
                touchplate: { touchplateType: 'Standard Touchplate' },
            });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(
                screen.getByText(/Lift your touch plate/),
            ).toBeInTheDocument();
        });

        it('shows the "hold touch plate still" tip only for non-3D probes', () => {
            const state = makeState({
                touchplate: { touchplateType: 'Standard Touchplate' },
            });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(
                screen.getByText(/holding the touch plate/),
            ).toBeInTheDocument();
        });

        it('hides the "hold touch plate still" tip for 3D probes', () => {
            const state = makeState({
                touchplate: { touchplateType: '3D Touchplate' },
            });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(
                screen.queryByText(/holding the touch plate/),
            ).not.toBeInTheDocument();
        });

        it('disables the Start Probe button when connectionMade is false', () => {
            const state = makeState({ connectionMade: false });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(
                screen.getByText('Waiting for probe circuit check...'),
            ).toBeDisabled();
        });

        it('enables the button and shows "Start Probe" when connectionMade is true', () => {
            const state = makeState({ connectionMade: true });
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(screen.getByText('Start Probe')).not.toBeDisabled();
        });

        it('passes probeCommand and touchplateType down to ProbeImage', () => {
            const state = makeState();
            render(<RunProbe state={state} actions={makeActions()} />);

            const probeImage = screen.getByTestId('probe-image');
            expect(probeImage).toHaveAttribute('data-command', 'Z Touch');
            expect(probeImage).toHaveAttribute(
                'data-touchplate-type',
                'Standard Touchplate',
            );
        });

        it('passes canClick and probe connectivity down to ProbeCircuitStatus', () => {
            const state = makeState({ canClick: true });
            const actions = makeActions();
            actions.returnProbeConnectivity.mockReturnValue(true);
            render(<RunProbe state={state} actions={actions} />);

            const status = screen.getByTestId('probe-circuit-status');
            expect(status).toHaveAttribute('data-connected', 'true');
            expect(status).toHaveAttribute('data-probe-active', 'true');
        });
    });

    describe('startProbe', () => {
        it('generates commands, runs them, shows a toast, and closes the dialog', () => {
            const state = makeState({ connectionMade: true });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            fireEvent.click(screen.getByText('Start Probe'));

            expect(actions.generateProbeCommands).toHaveBeenCalled();
            expect(actions.runProbeCommands).toHaveBeenCalledWith([
                'G21',
                'G38.2',
            ]);
            expect(toast.info).toHaveBeenCalledWith('Initiated probing cycle', {
                position: 'bottom-right',
            });
            expect(actions.onOpenChange).toHaveBeenCalledWith(false);
        });
    });

    describe('connectivity auto-confirm effect', () => {
        it('immediately confirms probe connectivity when connectivityTest is disabled', () => {
            const state = makeState({ connectivityTest: false });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            expect(actions.setProbeConnectivity).toHaveBeenCalledWith(true);
        });

        it('confirms probe connectivity when the probe pin is already active on mount', () => {
            mockSelectorState = {
                controller: { state: { status: { pinState: { P: true } } } },
            };
            const state = makeState({ connectivityTest: true });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            expect(actions.setProbeConnectivity).toHaveBeenCalledWith(true);
        });

        it('does not confirm connectivity when connectivityTest is enabled and the pin is inactive', () => {
            mockSelectorState = {
                controller: { state: { status: { pinState: { P: false } } } },
            };
            const state = makeState({ connectivityTest: true });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            expect(actions.setProbeConnectivity).not.toHaveBeenCalled();
        });
    });

    describe('shuttle/keybinding wiring', () => {
        it('registers START_PROBE and CONFIRM_PROBE', () => {
            const state = makeState();
            render(<RunProbe state={state} actions={makeActions()} />);

            expect(mockUseShuttleEvents).toHaveBeenCalledWith(
                expect.objectContaining({
                    START_PROBE: expect.objectContaining({
                        cmd: 'START_PROBE',
                    }),
                    CONFIRM_PROBE: expect.objectContaining({
                        cmd: 'CONFIRM_PROBE',
                    }),
                }),
            );
            expect(mockUseKeybinding).toHaveBeenCalled();
        });

        it('START_PROBE callback does nothing if the connection was not made', () => {
            const state = makeState({ connectionMadeRef: { current: false } });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.START_PROBE.callback();

            expect(actions.runProbeCommands).not.toHaveBeenCalled();
        });

        it('START_PROBE callback starts the probe if the connection was made', () => {
            const state = makeState({ connectionMadeRef: { current: true } });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.START_PROBE.callback();

            expect(actions.runProbeCommands).toHaveBeenCalled();
        });

        it('CONFIRM_PROBE callback does nothing if the connection was already made', () => {
            const state = makeState({ connectionMadeRef: { current: true } });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.CONFIRM_PROBE.callback();

            expect(toast.info).not.toHaveBeenCalledWith(
                'Probe Confirmed Manually',
                expect.anything(),
            );
            expect(actions.setProbeConnectivity).not.toHaveBeenCalledWith(true);
        });

        it('CONFIRM_PROBE callback manually confirms connectivity if not yet made', () => {
            const state = makeState({
                connectionMadeRef: { current: false },
                connectivityTest: false,
            });
            const actions = makeActions();
            render(<RunProbe state={state} actions={actions} />);
            actions.setProbeConnectivity.mockClear(); // clear the auto-confirm-effect call

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.CONFIRM_PROBE.callback();

            expect(toast.info).toHaveBeenCalledWith(
                'Probe Confirmed Manually',
                {
                    position: 'bottom-right',
                },
            );
            expect(actions.setProbeConnectivity).toHaveBeenCalledWith(true);
        });
    });
});
