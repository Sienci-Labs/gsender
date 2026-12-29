/**
 * Tests for features/DRO/component/AxisRow
 *
 * Feature: one row of the DRO (Digital Read Out) panel on the Carve page.
 * There is a row for each axis (X, Y, Z, A). Each row has:
 *  - Zero button (X0): sets the current position as work zero for that
 *    axis. If "warn on zero" is on, a confirmation dialog appears first.
 *    In homing mode the button shows "HX" and homes the axis instead.
 *  - Work position box: shows the work position; typing a value sets a
 *    new work offset so the axis reads that value.
 *  - Machine position: the position in machine coordinates (read-only).
 *  - Go to zero button: moves the axis back to work zero.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { AxisRow } from 'app/features/DRO/component/AxisRow';

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

let mockShouldWarnZero = false;
jest.mock('app/hooks/useWorkspaceState.ts', () => ({
    useWorkspaceState: () => ({ shouldWarnZero: mockShouldWarnZero }),
}));

const mockZeroWCS = jest.fn();
const mockGotoZero = jest.fn();
const mockHomeAxis = jest.fn();
const mockHandleManualOffset = jest.fn();
jest.mock('app/features/DRO/utils/DRO.ts', () => ({
    zeroWCS: (...args: unknown[]) => mockZeroWCS(...args),
    gotoZero: (...args: unknown[]) => mockGotoZero(...args),
    homeAxis: (...args: unknown[]) => mockHomeAxis(...args),
    handleManualOffset: (...args: unknown[]) => mockHandleManualOffset(...args),
}));

// Keep the row test focused on AxisRow; WCSInput has its own tests.
jest.mock('app/features/DRO/component/WCSInput.tsx', () => ({
    WCSInput: ({ value, axis, disabled, movementHandler, range }: any) => (
        <input
            data-testid={`wcs-${axis}`}
            defaultValue={value ?? ''}
            disabled={disabled}
            data-range={range ? `${range.min}:${range.max}` : 'none'}
            onBlur={(e) => movementHandler(Number(e.target.value), axis)}
        />
    ),
}));

const renderRow = (props: Partial<Parameters<typeof AxisRow>[0]> = {}) =>
    render(
        <AxisRow
            label="X"
            axis={'X' as any}
            mpos="-123.45"
            wpos="10.00"
            disabled={false}
            homingMode={false}
            {...props}
        />,
    );

// Buttons in the row: [zero/home, go to zero]
const zeroButton = () => screen.getAllByRole('button')[0];
const gotoZeroButton = () => screen.getAllByRole('button')[1];

beforeEach(() => {
    jest.clearAllMocks();
    mockShouldWarnZero = false;
});

describe('AxisRow — display', () => {
    it('shows the zero label, machine position and work position', () => {
        renderRow();

        expect(zeroButton()).toHaveTextContent('X0');
        expect(screen.getByTestId('mpos-X')).toHaveTextContent('-123.45');
        expect(screen.getByTestId('wcs-X')).toHaveValue('10.00');
        expect(gotoZeroButton()).toHaveTextContent('X');
    });

    it('shows the home label in homing mode', () => {
        renderRow({ homingMode: true });
        expect(zeroButton()).toHaveTextContent('HX');
    });

    it('shows 0.00 and no work position when position updates are disabled', () => {
        renderRow({ disablePositionUpdate: true });

        expect(screen.getByTestId('mpos-X')).toHaveTextContent('0.00');
        expect(screen.getByTestId('wcs-X')).toHaveValue('');
    });

    it('passes the zero range to the work position input', () => {
        renderRow({ zeroRange: { min: -5, max: 300 } });
        expect(screen.getByTestId('wcs-X')).toHaveAttribute(
            'data-range',
            '-5:300',
        );
    });
});

describe('AxisRow — disabled', () => {
    it('disables every control when disabled', () => {
        renderRow({ disabled: true });

        expect(zeroButton()).toBeDisabled();
        expect(gotoZeroButton()).toBeDisabled();
        expect(screen.getByTestId('wcs-X')).toBeDisabled();
    });

    it('can disable only the go-to-zero button', () => {
        renderRow({ disableGotoZero: true });

        expect(zeroButton()).not.toBeDisabled();
        expect(gotoZeroButton()).toBeDisabled();
    });

    it('does not zero or move when disabled', () => {
        renderRow({ disabled: true });

        fireEvent.click(zeroButton());
        fireEvent.click(gotoZeroButton());

        expect(mockZeroWCS).not.toHaveBeenCalled();
        expect(mockGotoZero).not.toHaveBeenCalled();
    });
});

describe('AxisRow — zero without warning', () => {
    it('zeroes the axis straight away', () => {
        renderRow();

        fireEvent.click(zeroButton());

        expect(mockZeroWCS).toHaveBeenCalledWith('X', 0);
        expect(mockHomeAxis).not.toHaveBeenCalled();
        expect(mockCapture).toHaveBeenCalledWith('zero_axis', {
            axis: 'X',
            with_warning: false,
        });
    });
});

describe('AxisRow — homing mode', () => {
    it('homes the axis instead of zeroing it', () => {
        renderRow({ homingMode: true });

        fireEvent.click(zeroButton());

        expect(mockHomeAxis).toHaveBeenCalledWith('X');
        expect(mockZeroWCS).not.toHaveBeenCalled();
        expect(mockCapture).toHaveBeenCalledWith('home_axis', { axis: 'X' });
    });

    it('homes without a confirmation even when zero warnings are on', () => {
        mockShouldWarnZero = true;
        renderRow({ homingMode: true });

        fireEvent.click(zeroButton());

        expect(mockHomeAxis).toHaveBeenCalledWith('X');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
});

describe('AxisRow — zero with warning', () => {
    beforeEach(() => {
        mockShouldWarnZero = true;
    });

    it('asks for confirmation before zeroing', () => {
        renderRow();

        fireEvent.click(zeroButton());

        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(mockZeroWCS).not.toHaveBeenCalled();
    });

    it('zeroes the axis when confirmed', () => {
        renderRow();

        fireEvent.click(zeroButton());
        const dialogButtons = screen
            .getByRole('alertdialog')
            .querySelectorAll('button');
        // footer: [cancel, continue]
        fireEvent.click(dialogButtons[dialogButtons.length - 1]);

        expect(mockZeroWCS).toHaveBeenCalledWith('X', 0);
        expect(mockCapture).toHaveBeenCalledWith('zero_axis', {
            axis: 'X',
            with_warning: true,
        });
    });

    it('does not zero when cancelled', () => {
        renderRow();

        fireEvent.click(zeroButton());
        const dialogButtons = screen
            .getByRole('alertdialog')
            .querySelectorAll('button');
        fireEvent.click(dialogButtons[0]);

        expect(mockZeroWCS).not.toHaveBeenCalled();
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
});

describe('AxisRow — go to zero and manual offset', () => {
    it('moves the axis to zero', () => {
        renderRow();

        fireEvent.click(gotoZeroButton());

        expect(mockGotoZero).toHaveBeenCalledWith('X');
        expect(mockCapture).toHaveBeenCalledWith('goto_zero_axis', {
            axis: 'X',
        });
    });

    it('passes typed work positions to handleManualOffset', () => {
        renderRow();

        const input = screen.getByTestId('wcs-X');
        fireEvent.change(input, { target: { value: '42' } });
        fireEvent.blur(input);

        expect(mockHandleManualOffset).toHaveBeenCalledWith(42, 'X');
    });
});
