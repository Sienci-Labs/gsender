/**
 * Tests for features/DRO/component/GoTo
 *
 * Feature: "Go To Location" popup in the DRO (paper-plane button).
 * The user types a target for X, Y, Z (and A on rotary/grblHAL) and
 * presses Go! to move the machine there. Three modes:
 *  - ABS: absolute work position (G90)
 *  - INC: distance from the current position (G91)
 *  - MCS: machine coordinates (G53), only after the machine has homed
 * Before moving XY, Z lifts to the user's safe height. Go! is blocked
 * when a value is invalid or would take the machine past its limits.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { GoTo } from 'app/features/DRO/component/GoTo';

// Render the popover inline so its contents are always in the document;
// onOpenChange(true) is fired by the trigger, like the real popover.
jest.mock('app/components/shadcn/Popover', () => {
    const React = require('react');
    const Ctx = React.createContext(() => {});
    return {
        Popover: ({ children, onOpenChange }: any) => (
            <Ctx.Provider value={onOpenChange}>{children}</Ctx.Provider>
        ),
        PopoverTrigger: ({ children }: any) => {
            const onOpenChange = React.useContext(Ctx);
            return (
                <div
                    data-testid="goto-trigger"
                    onClick={() => onOpenChange(true)}
                >
                    {children}
                </div>
            );
        },
        PopoverContent: ({ children }: any) => <div>{children}</div>,
    };
});

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

// A simple numeric input per axis that reports validity like the real one.
jest.mock('app/components/MathUnitInput', () => ({
    MathUnitInput: ({
        label,
        value,
        onValueChange,
        onValidityChange,
        disabled,
        range,
    }: any) => (
        <input
            aria-label={`axis-${label}`}
            value={value}
            disabled={disabled}
            data-range={range ? `${range.min}:${range.max}` : 'none'}
            onChange={(e) => {
                const text = e.target.value;
                const n = Number(text);
                const valid = text !== '' && !Number.isNaN(n);
                onValidityChange?.(valid);
                if (valid) {
                    onValueChange(n);
                }
            }}
        />
    ),
}));

let mockState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector(mockState),
}));

let mockMode = 'DEFAULT';
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ mode: mockMode }),
}));

let mockEnvelope: any = null;
jest.mock('app/features/DRO/utils/useMachineEnvelope', () => ({
    useMachineEnvelope: () => mockEnvelope,
}));

const mockCommand = jest.fn();
const mockController: any = {
    command: (...args: unknown[]) => mockCommand(...args),
    settings: {},
    state: {},
};
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    get default() {
        return mockController;
    },
}));

// Created inside the factory: app/store can be read while GoTo is being
// imported, before module-level constants in this file exist.
jest.mock('app/store', () => {
    const values: Record<string, unknown> = {};
    return {
        __esModule: true,
        mockStoreValues: values,
        default: {
            get: (key: string, fallback?: unknown) =>
                key in values ? values[key] : fallback,
        },
    };
});
const { mockStoreValues } = require('app/store') as {
    mockStoreValues: Record<string, unknown>;
};

const WPOS = { x: '1', y: '2', z: '3', a: '0' } as any;

const makeState = (overrides: Record<string, any> = {}) => ({
    controller: {
        type: 'Grbl',
        hasHomed: false,
        state: { axes: { axes: ['X', 'Y', 'Z'] } },
        settings: { settings: { $22: '0' } },
        mpos: { x: -100, y: -100, z: -10 },
        wpos: { x: 1, y: 2, z: 3 },
        ...overrides,
    },
});

const setHoming = (enabled: boolean, mposZ = -50) => {
    mockController.settings = { settings: { $22: enabled ? '1' : '0' } };
    mockController.state = {
        status: {
            mpos: { x: -100, y: -100, z: mposZ, a: 0 },
            wpos: { z: 3 },
        },
    };
};

const renderGoTo = (props: Record<string, any> = {}) =>
    render(<GoTo units="mm" wpos={WPOS} disabled={false} {...props} />);

const open = () => fireEvent.click(screen.getByTestId('goto-trigger'));
const type = (axis: string, value: string) =>
    fireEvent.change(screen.getByLabelText(`axis-${axis}`), {
        target: { value },
    });
const go = () =>
    fireEvent.click(
        screen.getByRole('button', {
            name: 'Execute move to location',
        }),
    );
const modeButton = (label: string) =>
    screen.getByRole('button', { name: label });
const sentCode = () => mockCommand.mock.calls[0][1];

beforeEach(() => {
    jest.clearAllMocks();
    mockState = makeState();
    mockMode = 'DEFAULT';
    mockEnvelope = null;
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockStoreValues['workspace.safeRetractHeight'] = 0;
    setHoming(false);
});

//----------------------------------//
// ─── Rendering ───────────────────//
//----------------------------------//

describe('GoTo — rendering', () => {
    it('fills the fields with the current work position (ABS)', () => {
        renderGoTo();

        expect(screen.getByLabelText('axis-X')).toHaveValue('1');
        expect(screen.getByLabelText('axis-Y')).toHaveValue('2');
        expect(screen.getByLabelText('axis-Z')).toHaveValue('3');
        expect(modeButton('ABS')).toHaveAttribute('aria-pressed', 'true');
    });

    it('disables the open button when disabled', () => {
        renderGoTo({ disabled: true });
        expect(
            screen.getByRole('button', {
                name: 'Open Go To Location dialog',
            }),
        ).toBeDisabled();
    });

    it('hides MCS when homing is off', () => {
        renderGoTo();
        expect(screen.queryByRole('button', { name: 'MCS' })).toBeNull();
    });

    it('shows MCS but disabled when homing is on and the machine has not homed', () => {
        mockState = makeState({ settings: { settings: { $22: '1' } } });
        renderGoTo();

        expect(modeButton('MCS')).toBeDisabled();
    });

    it('enables MCS once the machine has homed', () => {
        mockState = makeState({
            hasHomed: true,
            settings: { settings: { $22: '1' } },
        });
        renderGoTo();

        expect(modeButton('MCS')).not.toBeDisabled();
    });

    it('disables the A field unless the A axis is available', () => {
        renderGoTo();
        expect(screen.getByLabelText('axis-A')).toBeDisabled();
    });

    it('enables the A field on grblHAL when the controller reports an A axis', () => {
        mockState = makeState({
            type: 'grblHAL',
            state: { axes: { axes: ['X', 'Y', 'Z', 'A'] } },
        });
        renderGoTo();

        expect(screen.getByLabelText('axis-A')).not.toBeDisabled();
    });

    it('handles a controller that has not reported its axes', () => {
        mockState = makeState({ type: 'grblHAL', state: {} });
        renderGoTo();

        expect(screen.getByLabelText('axis-A')).toBeDisabled();
    });

    it('in rotary mode disables Y and enables A', () => {
        mockMode = 'ROTARY';
        renderGoTo();

        expect(screen.getByLabelText('axis-Y')).toBeDisabled();
        expect(screen.getByLabelText('axis-A')).not.toBeDisabled();
    });
});

//----------------------------------//
// ─── ABS / INC moves ─────────────//
//----------------------------------//

describe('GoTo — absolute moves', () => {
    it('moves XY then Z with no retract when the safe height is 0', () => {
        renderGoTo();
        open();
        type('X', '10');
        type('Y', '20');
        type('Z', '5');
        go();

        expect(mockCommand).toHaveBeenCalledWith(
            'gcode:safe',
            ['G90', 'G0 X10 Y20', 'G90', 'G0 Z5'],
            'G21',
        );
    });

    it('uses G20 when the units are inches', () => {
        renderGoTo({ units: 'in' });
        open();
        go();

        expect(mockCommand.mock.calls[0][2]).toBe('G20');
    });

    it('retracts in machine coordinates first when homing is on and Z is low', () => {
        mockStoreValues['workspace.safeRetractHeight'] = 10;
        setHoming(true, -50);
        renderGoTo();
        open();
        type('X', '10');
        go();

        expect(sentCode()).toEqual([
            'G53 G0 Z-10',
            'G90',
            'G0 X10 Y2',
            'G90',
            'G0 Z3',
        ]);
    });

    it('skips the retract when Z is already above the safe height', () => {
        mockStoreValues['workspace.safeRetractHeight'] = 10;
        setHoming(true, -5);
        renderGoTo();
        open();
        go();

        expect(sentCode()[0]).toBe('G90');
    });

    it('retracts incrementally when homing is off', () => {
        mockStoreValues['workspace.safeRetractHeight'] = 10;
        setHoming(false);
        renderGoTo();
        open();
        go();

        expect(sentCode()).toEqual([
            'G91',
            'G0Z10',
            'G90',
            'G0 X1 Y2',
            'G90',
            'G0 Z3',
        ]);
    });

    it('leaves out Y in rotary mode and includes A', () => {
        mockMode = 'ROTARY';
        renderGoTo();
        open();
        type('A', '90');
        go();

        expect(sentCode()).toEqual(['G90', 'G0 X1 A90', 'G90', 'G0 Z3']);
    });
});

describe('GoTo — incremental moves', () => {
    it('starts every field at 0 in INC mode', () => {
        renderGoTo();
        fireEvent.click(modeButton('INC'));

        expect(screen.getByLabelText('axis-X')).toHaveValue('0');
        expect(screen.getByLabelText('axis-Z')).toHaveValue('0');
    });

    it('sends a G91 move', () => {
        renderGoTo();
        fireEvent.click(modeButton('INC'));
        type('X', '5');
        go();

        expect(sentCode()).toEqual(['G91', 'G0 X5 Y0', 'G91', 'G0 Z0']);
    });

    it('with homing off, restores Z to its old height plus the Z move after the retract', () => {
        mockStoreValues['workspace.safeRetractHeight'] = 10;
        setHoming(false);
        renderGoTo();
        fireEvent.click(modeButton('INC'));
        type('Z', '-2');
        go();

        // original work Z is 3, so 3 + (-2) = 1
        expect(sentCode()).toEqual([
            'G91',
            'G0Z10',
            'G91',
            'G0 X0 Y0',
            'G90 G0 Z1',
        ]);
    });

    it('resets the fields to 0 when reopened in INC mode', () => {
        renderGoTo();
        fireEvent.click(modeButton('INC'));
        type('X', '5');
        open();

        expect(screen.getByLabelText('axis-X')).toHaveValue('0');
    });
});

//----------------------------------//
// ─── MCS moves ───────────────────//
//----------------------------------//

describe('GoTo — machine coordinate moves', () => {
    beforeEach(() => {
        mockState = makeState({
            hasHomed: true,
            settings: { settings: { $22: '1' } },
        });
        setHoming(true, -50);
    });

    it('fills the fields with the machine position', () => {
        renderGoTo();
        fireEvent.click(modeButton('MCS'));

        expect(screen.getByLabelText('axis-X')).toHaveValue('-100');
        expect(screen.getByLabelText('axis-Z')).toHaveValue('-50');
    });

    it('refills from the machine position when reopened', () => {
        renderGoTo();
        fireEvent.click(modeButton('MCS'));
        type('X', '-20');
        open();

        expect(screen.getByLabelText('axis-X')).toHaveValue('-100');
    });

    it('sends a single G53 move for X and Y', () => {
        renderGoTo();
        fireEvent.click(modeButton('MCS'));
        type('X', '-20');
        type('Y', '-30');
        go();

        // Note: Z is not part of an MCS move
        expect(sentCode()).toEqual(['G53 G0 X-20 Y-30']);
    });

    it('falls back to ABS if MCS stops being available', () => {
        const { rerender } = renderGoTo();
        fireEvent.click(modeButton('MCS'));
        expect(modeButton('MCS')).toHaveAttribute('aria-pressed', 'true');

        mockState = makeState({
            hasHomed: false,
            settings: { settings: { $22: '1' } },
        });
        rerender(<GoTo units="mm" wpos={WPOS} disabled={false} />);

        expect(modeButton('ABS')).toHaveAttribute('aria-pressed', 'true');
    });
});

//----------------------------------//
// ─── Validation ──────────────────//
//----------------------------------//

describe('GoTo — validation', () => {
    it('disables Go while a field holds an invalid value', () => {
        renderGoTo();
        open();
        type('X', 'abc');

        expect(
            screen.getByRole('button', {
                name: 'Execute move to location',
            }),
        ).toBeDisabled();
        go();
        expect(mockCommand).not.toHaveBeenCalled();
    });

    it('enables Go again once the value is fixed', () => {
        renderGoTo();
        open();
        type('X', 'abc');
        type('X', '7');
        go();

        expect(mockCommand).toHaveBeenCalled();
    });

    it('clears invalid fields when reopened', () => {
        renderGoTo();
        open();
        type('X', 'abc');
        open();

        expect(
            screen.getByRole('button', {
                name: 'Execute move to location',
            }),
        ).not.toBeDisabled();
    });

    describe('machine limits', () => {
        beforeEach(() => {
            mockEnvelope = {
                x: { min: -800, max: 0 },
                y: { min: -600, max: 0 },
                z: { min: -120, max: 0 },
            };
            // machine at -100,-100,-10 and work at 1,2,3
        });

        it('passes each axis range to its field', () => {
            renderGoTo();
            // ABS: shift by wpos - mpos = 1 - (-100) = 101
            expect(screen.getByLabelText('axis-X')).toHaveAttribute(
                'data-range',
                '-699:101',
            );
        });

        it('converts the range to inches', () => {
            renderGoTo({ units: 'in' });
            const [min, max] = screen
                .getByLabelText('axis-X')
                .getAttribute('data-range')!
                .split(':')
                .map(Number);
            expect(min).toBeCloseTo(-699 / 25.4);
            expect(max).toBeCloseTo(101 / 25.4);
        });

        it('blocks a move that would leave the machine', () => {
            renderGoTo();
            open();
            type('X', '500');
            go();

            expect(mockCommand).not.toHaveBeenCalled();
        });

        it('allows a move inside the machine', () => {
            renderGoTo();
            open();
            type('X', '50');
            go();

            expect(mockCommand).toHaveBeenCalled();
        });

        it('has no Y range in rotary mode', () => {
            mockMode = 'ROTARY';
            renderGoTo();
            expect(screen.getByLabelText('axis-Y')).toHaveAttribute(
                'data-range',
                'none',
            );
        });

        it('has no range for an axis without a travel limit', () => {
            mockEnvelope = { ...mockEnvelope, z: null };
            renderGoTo();
            expect(screen.getByLabelText('axis-Z')).toHaveAttribute(
                'data-range',
                'none',
            );
        });

        it('treats a missing position as 0', () => {
            mockState = makeState({ mpos: {}, wpos: {} });
            renderGoTo();
            expect(screen.getByLabelText('axis-X')).toHaveAttribute(
                'data-range',
                '-800:0',
            );
        });
    });
});

describe('GoTo — mode switching', () => {
    it('ignores clicks on a disabled MCS button', () => {
        mockState = makeState({ settings: { settings: { $22: '1' } } });
        renderGoTo();

        act(() => {
            fireEvent.click(modeButton('MCS'));
        });

        expect(modeButton('ABS')).toHaveAttribute('aria-pressed', 'true');
    });

    it('goes back to the work position when switching from INC to ABS', () => {
        renderGoTo();
        fireEvent.click(modeButton('INC'));
        fireEvent.click(modeButton('ABS'));

        expect(screen.getByLabelText('axis-X')).toHaveValue('1');
    });
});
