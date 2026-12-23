import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

// --- Mocks ---

jest.mock('app/components/Button', () => ({
    Button: ({ onClick, disabled, children, 'aria-label': ariaLabel }: any) => (
        <button onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
            {children}
        </button>
    ),
}));

jest.mock('app/components/shadcn/Button', () => ({
    Button: ({
        onClick,
        children,
        'aria-label': ariaLabel,
        'aria-pressed': ariaPressed,
    }: any) => (
        <button
            onClick={onClick}
            aria-label={ariaLabel}
            aria-pressed={ariaPressed}
        >
            {children}
        </button>
    ),
}));

jest.mock('app/components/shadcn/Dropdown', () => ({
    DropdownMenu: ({ children }: any) => <div>{children}</div>,
    DropdownMenuTrigger: ({ children }: any) => <div>{children}</div>,
    DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
    DropdownMenuItem: ({ children, onClick }: any) => (
        <div onClick={onClick} role="menuitem">
            {children}
        </div>
    ),
}));

jest.mock('app/constants', () => ({
    PROBING_CATEGORY: 'PROBING_CATEGORY',
}));

jest.mock('../ProbeImage', () => ({ touchplateType, probeCommand }: any) => (
    <div
        data-testid="probe-image"
        data-touchplate-type={touchplateType}
        data-command={probeCommand?.id}
    />
));

jest.mock('../ProbeDiameter', () => ({ probeCommand }: any) => (
    <div data-testid="probe-diameter" data-command={probeCommand?.id} />
));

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

jest.mock('app/components/Tooltip', () => ({ children }: any) => (
    <>{children}</>
));

jest.mock('app/lib/constants', () => ({
    TOUCHPLATE_TYPES: {
        ZERO: 'Zero Touchplate',
        AUTOZERO: 'AutoZero Touchplate',
        THREE_D: '3D Touchplate',
    },
}));

import Probe from '../Probe';

const makeState = (overrides = {}) => ({
    canClick: true,
    availableProbeCommands: [
        {
            id: 'Z Touch',
            safe: false,
            tool: false,
            axes: { x: false, y: false, z: true },
        },
        {
            id: 'XYZ Touch',
            safe: true,
            tool: true,
            axes: { x: true, y: true, z: true },
        },
    ],
    selectedProbeCommand: 0,
    touchplate: { touchplateType: 'Zero Touchplate' },
    touchplateTypeSwitcher: false,
    ...overrides,
});

const makeActions = () => ({
    onOpenChange: jest.fn(),
    handleProbeCommandChange: jest.fn(),
    changeTouchPlateType: jest.fn(),
});

describe('Probe', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('rendering', () => {
        it('renders one button per available probe command', () => {
            const state = makeState();
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.getByLabelText('Select probing routine Z Touch'),
            ).toBeInTheDocument();
            expect(
                screen.getByLabelText('Select probing routine XYZ Touch'),
            ).toBeInTheDocument();
        });

        it('marks the selected command button as aria-pressed', () => {
            const state = makeState({ selectedProbeCommand: 1 });
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.getByLabelText('Select probing routine XYZ Touch'),
            ).toHaveAttribute('aria-pressed', 'true');
            expect(
                screen.getByLabelText('Select probing routine Z Touch'),
            ).toHaveAttribute('aria-pressed', 'false');
        });

        it('disables the Probe button when canClick is false', () => {
            const state = makeState({ canClick: false });
            render(<Probe state={state} actions={makeActions()} />);

            expect(screen.getByText('Probe')).toBeDisabled();
        });

        it('enables the Probe button when canClick is true', () => {
            const state = makeState({ canClick: true });
            render(<Probe state={state} actions={makeActions()} />);

            expect(screen.getByText('Probe')).not.toBeDisabled();
        });

        it('does not render the touchplate type dropdown when touchplateTypeSwitcher is false', () => {
            const state = makeState({ touchplateTypeSwitcher: false });
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.queryByLabelText('Change Probe Type'),
            ).not.toBeInTheDocument();
        });

        it('renders the touchplate type dropdown when touchplateTypeSwitcher is true', () => {
            const state = makeState({ touchplateTypeSwitcher: true });
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.getByLabelText('Change Probe Type'),
            ).toBeInTheDocument();
        });

        it('shows the current touchplate type as the dropdown trigger label', () => {
            const state = makeState({
                touchplateTypeSwitcher: true,
                touchplate: { touchplateType: '3D Touchplate' },
            });
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.getByLabelText('Change Probe Type'),
            ).toHaveTextContent('3D Touchplate');
        });

        it('lists all TOUCHPLATE_TYPES as dropdown menu items', () => {
            const state = makeState({ touchplateTypeSwitcher: true });
            render(<Probe state={state} actions={makeActions()} />);

            expect(
                screen.getAllByText('Zero Touchplate').length,
            ).toBeGreaterThan(0);
            expect(
                screen.getAllByText('AutoZero Touchplate').length,
            ).toBeGreaterThan(0);
            expect(screen.getAllByText('3D Touchplate').length).toBeGreaterThan(
                0,
            );
        });

        it('passes touchplateType and the selected probeCommand down to ProbeImage', () => {
            const state = makeState({ selectedProbeCommand: 1 });
            render(<Probe state={state} actions={makeActions()} />);

            const probeImage = screen.getByTestId('probe-image');
            expect(probeImage).toHaveAttribute(
                'data-touchplate-type',
                'Zero Touchplate',
            );
            expect(probeImage).toHaveAttribute('data-command', 'XYZ Touch');
        });

        it('hides the ProbeDiameter section when the selected command does not require a tool', () => {
            const state = makeState({ selectedProbeCommand: 0 }); // Z Touch: tool: false
            const { container } = render(
                <Probe state={state} actions={makeActions()} />,
            );

            const hiddenWrapper = container.querySelector('.hidden');
            expect(hiddenWrapper).not.toBeNull();
        });

        it('shows the ProbeDiameter section when the selected command requires a tool', () => {
            const state = makeState({ selectedProbeCommand: 1 }); // XYZ Touch: tool: true
            const { container } = render(
                <Probe state={state} actions={makeActions()} />,
            );

            const hiddenWrapper = container.querySelector('.hidden');
            expect(hiddenWrapper).toBeNull();
        });
    });

    describe('interactions', () => {
        it('calls handleProbeCommandChange with the clicked command index', () => {
            const state = makeState();
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            fireEvent.click(
                screen.getByLabelText('Select probing routine XYZ Touch'),
            );

            expect(actions.handleProbeCommandChange).toHaveBeenCalledWith(1);
        });

        it('calls onOpenChange(true) when the Probe button is clicked', () => {
            const state = makeState();
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            fireEvent.click(screen.getByText('Probe'));

            expect(actions.onOpenChange).toHaveBeenCalledWith(true);
        });

        it('calls changeTouchPlateType with the clicked touchplate type', () => {
            const state = makeState({ touchplateTypeSwitcher: true });
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            fireEvent.click(screen.getByText('AutoZero Touchplate'));

            expect(actions.changeTouchPlateType).toHaveBeenCalledWith(
                'AutoZero Touchplate',
            );
        });
    });

    describe('shuttle/keybinding wiring', () => {
        it('registers OPEN_PROBE, PROBE_ROUTINE_SCROLL_RIGHT, and PROBE_ROUTINE_SCROLL_LEFT', () => {
            const state = makeState();
            render(<Probe state={state} actions={makeActions()} />);

            expect(mockUseShuttleEvents).toHaveBeenCalledWith(
                expect.objectContaining({
                    OPEN_PROBE: expect.objectContaining({ cmd: 'OPEN_PROBE' }),
                    PROBE_ROUTINE_SCROLL_RIGHT: expect.objectContaining({
                        cmd: 'PROBE_ROUTINE_SCROLL_RIGHT',
                    }),
                    PROBE_ROUTINE_SCROLL_LEFT: expect.objectContaining({
                        cmd: 'PROBE_ROUTINE_SCROLL_LEFT',
                    }),
                }),
            );
            expect(mockUseKeybinding).toHaveBeenCalled();
        });

        it('OPEN_PROBE callback toggles the probe dialog via onOpenChange using the latest state', () => {
            const state = makeState({ canClick: true });
            const actions = makeActions();
            render(
                <Probe
                    state={{ ...state, show: false } as any}
                    actions={actions}
                />,
            );

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.OPEN_PROBE.callback();

            expect(actions.onOpenChange).toHaveBeenCalledWith(true);
        });

        it('PROBE_ROUTINE_SCROLL_RIGHT advances to the next command index', () => {
            const state = makeState({ selectedProbeCommand: 0 });
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.PROBE_ROUTINE_SCROLL_RIGHT.callback();

            expect(actions.handleProbeCommandChange).toHaveBeenCalledWith(1);
        });

        it('PROBE_ROUTINE_SCROLL_RIGHT wraps around to 0 at the end of the list', () => {
            const state = makeState({ selectedProbeCommand: 1 }); // last index (2 commands: 0,1)
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.PROBE_ROUTINE_SCROLL_RIGHT.callback();

            expect(actions.handleProbeCommandChange).toHaveBeenCalledWith(0);
        });

        it('PROBE_ROUTINE_SCROLL_LEFT moves to the previous command index', () => {
            const state = makeState({ selectedProbeCommand: 1 });
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.PROBE_ROUTINE_SCROLL_LEFT.callback();

            expect(actions.handleProbeCommandChange).toHaveBeenCalledWith(0);
        });

        it('PROBE_ROUTINE_SCROLL_LEFT wraps around to the last index at the start of the list', () => {
            const state = makeState({ selectedProbeCommand: 0 });
            const actions = makeActions();
            render(<Probe state={state} actions={actions} />);

            const events = mockUseShuttleEvents.mock.calls[0][0];
            events.PROBE_ROUTINE_SCROLL_LEFT.callback();

            expect(actions.handleProbeCommandChange).toHaveBeenCalledWith(1); // wraps to length - 1
        });
    });
});
