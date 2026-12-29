/**
 * Tests for the Workspace selector (top right of the visualizer)
 *
 * Feature: pick the work coordinate system G54-G59 (P1-P6).
 * - grblHAL also has G59.1, G59.2 and G59.3 (P7-P9).
 * - Picking one sends that G-code to the machine.
 * - It follows the machine: if the workspace changes elsewhere, the
 *   selector shows the new one. An unknown one shows "Unknown".
 * - It is turned off when not connected or while a job is running.
 * - Each workspace has its own colour (same as the pendant).
 */

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { WorkspaceSelector } from 'app/features/WorkspaceSelector';
import { Provider } from 'react-redux';

// ─── Mocks ───────────────────────────────────────────────────────────
jest.mock('app/lib/controller.ts', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
const mockCommand = require('app/lib/controller.ts').default.command;

const mockCapture = jest.fn();
let mockPosthog: any = { capture: mockCapture };
jest.mock('@posthog/react', () => ({
    usePostHog: () => mockPosthog,
}));

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

// Simple stand-in for the Radix Select: the trigger shows the value,
// each item is a button
jest.mock('app/components/shadcn/Select', () => {
    const React = require('react');
    const Ctx = React.createContext<any>({});
    return {
        Select: ({ value, onValueChange, disabled, children }: any) => (
            <Ctx.Provider value={{ value, onValueChange, disabled }}>
                <div data-disabled={disabled ? 'true' : 'false'}>
                    {children}
                </div>
            </Ctx.Provider>
        ),
        SelectTrigger: ({ children, ...props }: any) => (
            <div role="combobox" aria-label={props['aria-label']}>
                {children}
            </div>
        ),
        SelectValue: ({ placeholder }: any) => {
            const { value } = React.useContext(Ctx);
            return <span data-testid="selected">{value || placeholder}</span>;
        },
        SelectContent: ({ children }: any) => <div>{children}</div>,
        SelectGroup: ({ children }: any) => <div>{children}</div>,
        SelectItem: ({ value, children }: any) => {
            const ctx = React.useContext(Ctx);
            return (
                <button
                    type="button"
                    role="option"
                    aria-selected={ctx.value === value}
                    disabled={ctx.disabled}
                    onClick={() => ctx.onValueChange(value)}
                >
                    {children}
                </button>
            );
        },
    };
});

// ─── Helpers ─────────────────────────────────────────────────────────
type Setup = {
    wcs?: string;
    isConnected?: boolean;
    activeState?: string;
    workflow?: string;
    type?: string;
};

const makeState = ({
    wcs = 'G54',
    isConnected = true,
    activeState = 'Idle',
    workflow = 'idle',
    type = 'Grbl',
}: Setup = {}) => ({
    connection: { isConnected },
    controller: {
        type,
        modal: { wcs },
        state: { status: { activeState } },
        workflow: { state: workflow },
    },
});

// A store whose state can be swapped, to act like the machine changing
const makeStore = (setup: Setup = {}) =>
    configureStore({
        reducer: (state: any = makeState(setup), action: any) =>
            action.type === 'set' ? action.payload : state,
    });

const renderSelector = (setup: Setup = {}) => {
    const store = makeStore(setup);
    const view = render(
        <Provider store={store}>
            <WorkspaceSelector />
        </Provider>,
    );
    return { ...view, store };
};

const options = () => screen.getAllByRole('option').map((o) => o.textContent);
const selected = () => screen.getByTestId('selected').textContent;

beforeEach(() => {
    jest.clearAllMocks();
    mockPosthog = { capture: mockCapture };
});

//----------------------------------//
// ─── Options ─────────────────────//
//----------------------------------//

describe('workspace options', () => {
    it('shows the label and G54-G59 on Grbl', () => {
        renderSelector();

        expect(screen.getByText('Workspace:')).toBeInTheDocument();
        expect(
            screen.getByRole('combobox', { name: 'Select workspace' }),
        ).toBeInTheDocument();
        expect(options()).toEqual([
            'G54 (P1)',
            'G55 (P2)',
            'G56 (P3)',
            'G57 (P4)',
            'G58 (P5)',
            'G59 (P6)',
        ]);
    });

    it('adds G59.1-G59.3 on grblHAL', () => {
        renderSelector({ type: 'grblHAL' });

        expect(options()).toHaveLength(9);
        expect(options().slice(6)).toEqual([
            'G59.1 (P7)',
            'G59.2 (P8)',
            'G59.3 (P9)',
        ]);
    });

    it.each([
        ['G54 (P1)', 'text-blue-600'],
        ['G55 (P2)', 'text-emerald-600'],
        ['G59 (P6)', 'text-cyan-600'],
    ])('%s has its own colour (%s)', (label, colour) => {
        renderSelector();
        expect(screen.getByText(label)).toHaveClass(colour);
    });

    it('colours the grblHAL extras too', () => {
        renderSelector({ type: 'grblHAL' });
        expect(screen.getByText('G59.3 (P9)')).toHaveClass('text-orange-600');
    });
});

//----------------------------------//
// ─── Current workspace ───────────//
//----------------------------------//

describe('current workspace', () => {
    it("shows the machine's workspace", () => {
        renderSelector({ wcs: 'G56' });
        expect(selected()).toBe('G56');
    });

    it('shows "Unknown" for a workspace not in the list', () => {
        // G59.1 only exists on grblHAL
        renderSelector({ wcs: 'G59.1', type: 'Grbl' });
        expect(selected()).toBe('Unknown');
    });

    it('shows "Unknown" when there is no workspace', () => {
        const state = makeState();
        delete (state.controller.modal as any).wcs;
        const store = configureStore({ reducer: () => state });
        render(
            <Provider store={store}>
                <WorkspaceSelector />
            </Provider>,
        );
        expect(selected()).toBe('Unknown');
    });

    it('follows the machine when the workspace changes elsewhere', () => {
        const { store } = renderSelector({ wcs: 'G54' });

        // e.g. a G55 typed in the console
        act(() => {
            store.dispatch({ type: 'set', payload: makeState({ wcs: 'G55' }) });
        });

        expect(selected()).toBe('G55');
    });
});

//----------------------------------//
// ─── Picking one ─────────────────//
//----------------------------------//

describe('picking a workspace', () => {
    it('sends the G-code and shows it', () => {
        renderSelector();

        fireEvent.click(screen.getByText('G57 (P4)'));

        expect(mockCommand).toHaveBeenCalledWith('gcode', 'G57');
        expect(mockCapture).toHaveBeenCalledWith('workspace_selected', {
            workspace: 'G57',
        });
        expect(selected()).toBe('G57');
    });

    it('sends a grblHAL-only workspace', () => {
        renderSelector({ type: 'grblHAL' });

        fireEvent.click(screen.getByText('G59.2 (P8)'));

        expect(mockCommand).toHaveBeenCalledWith('gcode', 'G59.2');
    });

    it('still works when analytics is off', () => {
        mockPosthog = undefined;
        renderSelector();

        fireEvent.click(screen.getByText('G55 (P2)'));

        expect(mockCommand).toHaveBeenCalledWith('gcode', 'G55');
    });
});

//----------------------------------//
// ─── Turned off ──────────────────//
//----------------------------------//

describe('turned off', () => {
    const isOff = () => {
        for (const option of screen.getAllByRole('option')) {
            expect(option).toBeDisabled();
        }
    };

    it('when not connected', () => {
        renderSelector({ isConnected: false });
        isOff();
    });

    it('while the machine is running', () => {
        renderSelector({ activeState: 'Run' });
        isOff();
    });

    it('while a job is running', () => {
        renderSelector({ workflow: 'running' });
        isOff();
    });

    it.each(['Idle', 'Jog', 'Hold', 'Alarm'])('not when %s', (activeState) => {
        renderSelector({ activeState });
        expect(screen.getByText('G55 (P2)')).toBeEnabled();
    });

    it('works with no status report yet', () => {
        const state = makeState();
        (state.controller.state as any) = {};
        const store = configureStore({ reducer: () => state });
        render(
            <Provider store={store}>
                <WorkspaceSelector />
            </Provider>,
        );
        expect(screen.getByText('G55 (P2)')).toBeEnabled();
    });
});
