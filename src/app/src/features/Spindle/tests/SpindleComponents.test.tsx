/**
 * Tests for the Spindle widget's small parts
 *
 * Feature: the Spindle/Laser widget on the Carve page.
 * - canClick (utils): the buttons only work when connected, idle and not
 *   running a job.
 * - ModalToggle: switch between Spindle and Laser mode.
 * - SpindleControls: Forward (M3), Reverse (M4), Stop (M5) and the speed
 *   slider / number box.
 * - LaserControls: Laser On, Laser Test, Off, power slider, test duration.
 * - SpindleSelector: pick a spindle on grblHAL.
 * - Slider and ActiveIndicator: small display pieces.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import ActiveIndicator from 'app/features/Spindle/components/ActiveIndicator';
import LaserControls from 'app/features/Spindle/components/LaserControls';
import ModalToggle from 'app/features/Spindle/components/ModalToggle';
import Slider from 'app/features/Spindle/components/Slider';
import SpindleControls from 'app/features/Spindle/components/SpindleControls';
import SpindleSelector from 'app/features/Spindle/components/SpindleSelector';
import { canClick } from 'app/features/Spindle/utils';

// The shadcn slider and switch use Radix, which needs browser APIs
// jsdom lacks; simple stand-ins keep the same props.
jest.mock('app/components/shadcn/Slider', () => ({
    Slider: ({
        value,
        onValueChange,
        disabled,
        min,
        max,
        step,
        ...rest
    }: any) => (
        <input
            type="range"
            aria-label={rest['aria-label']}
            value={value[0]}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            onChange={(e) => onValueChange([Number(e.target.value)])}
        />
    ),
}));

jest.mock('app/components/shadcn/Switch', () => ({
    Switch: ({ checked, onChange, disabled, ...rest }: any) => (
        <input
            type="checkbox"
            aria-label={rest['aria-label']}
            checked={checked}
            disabled={disabled}
            onChange={onChange}
        />
    ),
}));

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

// Spindle state from the controller (M3 / M4 / M5)
let mockSpindleModal = 'M5';
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector({ controller: { modal: { spindle: mockSpindleModal } } }),
}));

// Preferences store: input type for the speed (Slider / Number)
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
            on: (_event: string, listener: () => void) =>
                listeners.push(listener),
            removeListener: (_event: string, listener: () => void) => {
                const index = listeners.indexOf(listener);
                if (index >= 0) listeners.splice(index, 1);
            },
        },
    };
});
const storeModule = require('app/store');
const mockStoreValues: Record<string, unknown> = storeModule.mockStoreValues;
const mockStoreListeners: Array<() => void> = storeModule.mockStoreListeners;

beforeEach(() => {
    jest.clearAllMocks();
    mockSpindleModal = 'M5';
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockStoreListeners.length = 0;
});

//----------------------------------//
// ─── canClick ────────────────────//
//----------------------------------//

describe('canClick (when spindle buttons work)', () => {
    const idle = { status: { activeState: 'Idle' } };

    it('works when connected, idle, not running, on Grbl', () => {
        expect(canClick(true, { state: 'idle' }, idle, 'Grbl')).toBe(true);
    });

    it('works on grblHAL', () => {
        expect(canClick(true, { state: 'idle' }, idle, 'grblHAL')).toBe(true);
    });

    it('does not work when not connected', () => {
        expect(canClick(false, { state: 'idle' }, idle, 'Grbl')).toBe(false);
    });

    it('does not work while a job is running', () => {
        expect(canClick(true, { state: 'running' }, idle, 'Grbl')).toBe(false);
    });

    it('does not work for other controller types', () => {
        expect(canClick(true, { state: 'idle' }, idle, 'Marlin')).toBe(false);
    });

    it.each(['Run', 'Hold', 'Alarm', 'Jog'])(
        'does not work when the machine is in %s',
        (activeState) => {
            expect(
                canClick(
                    true,
                    { state: 'idle' },
                    { status: { activeState } },
                    'Grbl',
                ),
            ).toBe(false);
        },
    );

    it('does not work when the machine state is unknown', () => {
        expect(canClick(true, { state: 'idle' }, {}, 'Grbl')).toBe(false);
    });
});

//----------------------------------//
// ─── ActiveIndicator ─────────────//
//----------------------------------//

describe('ActiveIndicator', () => {
    it('shows "Active" by default', () => {
        render(<ActiveIndicator />);
        expect(screen.getByText('Active')).toBeInTheDocument();
    });

    it('shows "Not Active" when inactive', () => {
        render(<ActiveIndicator active={false} />);
        expect(screen.getByText('Not Active')).toBeInTheDocument();
    });

    it('pulses red only when active', () => {
        const { container, rerender } = render(<ActiveIndicator active />);
        expect(container.querySelector('.bg-red-600')).toBeInTheDocument();
        expect(container.querySelector('.animate-pulse')).toBeInTheDocument();

        rerender(<ActiveIndicator active={false} />);
        expect(container.querySelector('.bg-red-600')).toBeNull();
        expect(container.querySelector('.bg-gray-400')).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── ModalToggle ─────────────────//
//----------------------------------//

describe('ModalToggle (Spindle / Laser switch)', () => {
    const toggle = () =>
        screen.getByLabelText(
            'Toggle spindle or laser mode',
        ) as HTMLInputElement;

    it('shows both labels', () => {
        render(<ModalToggle mode="spindle" onChange={jest.fn()} />);
        expect(screen.getByText('Spindle')).toBeInTheDocument();
        expect(screen.getByText('Laser')).toBeInTheDocument();
    });

    it('is off in spindle mode', () => {
        render(<ModalToggle mode="spindle" onChange={jest.fn()} />);
        expect(toggle().checked).toBe(false);
    });

    it('is on in laser mode', () => {
        render(<ModalToggle mode="laser" onChange={jest.fn()} />);
        expect(toggle().checked).toBe(true);
    });

    it('calls onChange when switched', () => {
        const onChange = jest.fn();
        render(<ModalToggle mode="spindle" onChange={onChange} />);

        fireEvent.click(toggle());

        expect(onChange).toHaveBeenCalled();
    });

    it('can be disabled', () => {
        render(<ModalToggle mode="spindle" onChange={jest.fn()} disabled />);
        expect(toggle()).toBeDisabled();
    });
});

//----------------------------------//
// ─── Slider ──────────────────────//
//----------------------------------//

describe('Slider (range input)', () => {
    it('uses its defaults', () => {
        render(<Slider />);
        const input = screen.getByLabelText('Range') as HTMLInputElement;

        expect(input.value).toBe('50');
        expect(input.min).toBe('0');
        expect(input.max).toBe('100');
        expect(screen.getByText('Range:')).toBeInTheDocument();
        expect(screen.getByText('50 RPM')).toBeInTheDocument();
    });

    it('shows the given value, label and unit', () => {
        render(
            <Slider
                label="Power"
                value={30}
                min={10}
                max={80}
                step={5}
                unitString="%"
                onChange={jest.fn()}
            />,
        );
        const input = screen.getByLabelText('Power') as HTMLInputElement;

        expect(input.value).toBe('30');
        expect(input.step).toBe('5');
        expect(screen.getByText('30 %')).toBeInTheDocument();
    });

    it('calls onChange when moved', () => {
        const onChange = jest.fn();
        render(<Slider value={20} onChange={onChange} />);

        fireEvent.change(screen.getByLabelText('Range'), {
            target: { value: '40' },
        });

        expect(onChange).toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── SpindleControls ─────────────//
//----------------------------------//

describe('SpindleControls', () => {
    const makeActions = () => ({
        sendM3: jest.fn(),
        sendM4: jest.fn(),
        sendM5: jest.fn(),
        handleSpindleSpeedChange: jest.fn(),
    });
    const spindleState = {
        spindleSpeed: 12000,
        spindleMin: 1000,
        spindleMax: 24000,
    };

    const renderControls = (overrides: Record<string, any> = {}) => {
        const actions = makeActions();
        const utils = render(
            <SpindleControls
                actions={actions}
                state={spindleState}
                canClick
                isConnected
                {...overrides}
            />,
        );
        return { actions, ...utils };
    };

    const forward = () =>
        screen.getByRole('button', { name: /Start spindle clockwise/ });
    const reverse = () =>
        screen.getByRole('button', { name: /Start spindle counterclockwise/ });
    const stop = () => screen.getByRole('button', { name: /Stop spindle/ });

    it('Forward sends M3', () => {
        const { actions } = renderControls();
        fireEvent.click(forward());
        expect(actions.sendM3).toHaveBeenCalled();
    });

    it('Reverse sends M4', () => {
        const { actions } = renderControls();
        fireEvent.click(reverse());
        expect(actions.sendM4).toHaveBeenCalled();
    });

    it('Stop sends M5 for the spindle', () => {
        const { actions } = renderControls();
        fireEvent.click(stop());
        expect(actions.sendM5).toHaveBeenCalledWith({ type: 'spindle' });
    });

    it('disables all buttons when it cannot click', () => {
        renderControls({ canClick: false });

        expect(forward()).toBeDisabled();
        expect(reverse()).toBeDisabled();
        expect(stop()).toBeDisabled();
        expect(screen.getByLabelText('Adjust spindle speed')).toBeDisabled();
    });

    it('highlights Forward while the spindle runs clockwise', () => {
        mockSpindleModal = 'M3';
        renderControls();
        expect(forward().className).toContain('text-robin-500');
        expect(reverse().className).not.toContain('text-robin-500');
    });

    it('does not highlight Forward when not connected', () => {
        mockSpindleModal = 'M3';
        renderControls({ isConnected: false });
        expect(forward().className).not.toContain('text-robin-500');
    });

    it('highlights Reverse while the spindle runs counterclockwise', () => {
        mockSpindleModal = 'M4';
        renderControls();
        expect(reverse().className).toContain('text-robin-500');
    });

    describe('speed slider (default)', () => {
        it('shows the speed and its range', () => {
            renderControls();
            const slider = screen.getByLabelText(
                'Adjust spindle speed',
            ) as HTMLInputElement;

            expect(slider.value).toBe('12000');
            expect(slider.min).toBe('1000');
            expect(slider.max).toBe('24000');
            expect(slider.step).toBe('10');
            expect(screen.getByText('12000 RPM')).toBeInTheDocument();
        });

        it('changes the speed when moved', () => {
            const { actions } = renderControls();

            fireEvent.change(screen.getByLabelText('Adjust spindle speed'), {
                target: { value: '15000' },
            });

            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(
                15000,
            );
        });
    });

    describe('speed number box', () => {
        beforeEach(() => {
            mockStoreValues['widgets.spindle.inputType'] = 'Number';
        });

        const box = () =>
            screen.getByLabelText('Type spindle speed') as HTMLInputElement;

        it('shows a number box instead of the slider', () => {
            renderControls();
            expect(box().value).toBe('12000');
            expect(screen.queryByLabelText('Adjust spindle speed')).toBeNull();
            expect(screen.getByText('RPM')).toBeInTheDocument();
        });

        it('sets the typed speed when leaving the box', () => {
            const { actions } = renderControls();

            fireEvent.change(box(), { target: { value: '9000' } });
            expect(actions.handleSpindleSpeedChange).not.toHaveBeenCalled();
            fireEvent.blur(box());

            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(9000);
        });

        it('sets the typed speed on Enter', () => {
            const { actions } = renderControls();

            fireEvent.change(box(), { target: { value: '8000' } });
            fireEvent.keyDown(box(), { key: 'Enter' });

            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(8000);
        });

        it('ignores other keys', () => {
            const { actions } = renderControls();
            fireEvent.keyDown(box(), { key: 'a' });
            expect(actions.handleSpindleSpeedChange).not.toHaveBeenCalled();
        });

        it('limits a speed above the maximum to the maximum', () => {
            const { actions } = renderControls();

            fireEvent.change(box(), { target: { value: '99999' } });
            fireEvent.blur(box());

            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(
                24000,
            );
            expect(box().value).toBe('24000');
        });

        it('raises a speed below the minimum to the minimum', () => {
            const { actions } = renderControls();

            fireEvent.change(box(), { target: { value: '5' } });
            fireEvent.blur(box());

            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(1000);
        });

        it('uses the minimum when the box is cleared', () => {
            const { actions } = renderControls();

            fireEvent.change(box(), { target: { value: '' } });
            fireEvent.blur(box());

            // an empty box becomes 0, which is raised to the minimum
            expect(actions.handleSpindleSpeedChange).toHaveBeenCalledWith(1000);
        });

        it('updates the box when the speed changes elsewhere', () => {
            const { rerender } = renderControls();

            rerender(
                <SpindleControls
                    actions={makeActions()}
                    state={{ ...spindleState, spindleSpeed: 5000 }}
                    canClick
                    isConnected
                />,
            );

            expect(box().value).toBe('5000');
        });

        it('is disabled when it cannot click', () => {
            renderControls({ canClick: false });
            expect(box()).toBeDisabled();
        });
    });

    it('switches between slider and box when the setting changes', () => {
        const { unmount } = renderControls();
        expect(
            screen.getByLabelText('Adjust spindle speed'),
        ).toBeInTheDocument();

        mockStoreValues['widgets.spindle.inputType'] = 'Number';
        const { act } = require('@testing-library/react');
        act(() => {
            for (const listener of [...mockStoreListeners]) listener();
        });

        expect(screen.getByLabelText('Type spindle speed')).toBeInTheDocument();

        unmount();
        expect(mockStoreListeners).toHaveLength(0);
    });

    it('ignores store changes that do not touch the input type', () => {
        renderControls();
        const { act } = require('@testing-library/react');
        act(() => {
            for (const listener of [...mockStoreListeners]) listener();
        });
        expect(
            screen.getByLabelText('Adjust spindle speed'),
        ).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── LaserControls ───────────────//
//----------------------------------//

describe('LaserControls', () => {
    const makeActions = () => ({
        sendLaserM3: jest.fn(),
        runLaserTest: jest.fn(),
        sendM5: jest.fn(),
        handleLaserPowerChange: jest.fn(),
        handleLaserDurationChange: jest.fn(),
    });

    const renderLaser = (overrides: Record<string, any> = {}) => {
        const actions = makeActions();
        render(
            <LaserControls
                actions={actions}
                state={{ laser: { power: 40, duration: 2 } }}
                canClick
                isConnected
                {...overrides}
            />,
        );
        return actions;
    };

    const laserOn = () => screen.getByRole('button', { name: /Laser On/ });
    const laserTest = () => screen.getByRole('button', { name: /Laser Test/ });
    const laserOff = () => screen.getByRole('button', { name: /^Off$/ });

    it('Laser On turns the laser on', () => {
        const actions = renderLaser();
        fireEvent.click(laserOn());
        expect(actions.sendLaserM3).toHaveBeenCalled();
    });

    it('Laser Test runs the test', () => {
        const actions = renderLaser();
        fireEvent.click(laserTest());
        expect(actions.runLaserTest).toHaveBeenCalled();
    });

    it('Off sends M5 for the laser', () => {
        const actions = renderLaser();
        fireEvent.click(laserOff());
        expect(actions.sendM5).toHaveBeenCalledWith({ type: 'laser' });
    });

    it('disables everything when it cannot click', () => {
        renderLaser({ canClick: false });

        expect(laserOn()).toBeDisabled();
        expect(laserTest()).toBeDisabled();
        expect(laserOff()).toBeDisabled();
        expect(screen.getByLabelText('Adjust laser power')).toBeDisabled();
    });

    it('shows the power and the test duration', () => {
        renderLaser();

        expect(
            (screen.getByLabelText('Adjust laser power') as HTMLInputElement)
                .value,
        ).toBe('40');
        expect(screen.getByText('40%')).toBeInTheDocument();
        expect(
            (screen.getByLabelText('Laser test duration') as HTMLInputElement)
                .value,
        ).toBe('2');
    });

    it('changes the power when the slider moves', () => {
        const actions = renderLaser();

        fireEvent.change(screen.getByLabelText('Adjust laser power'), {
            target: { value: '75' },
        });

        expect(actions.handleLaserPowerChange).toHaveBeenCalledWith(75);
    });

    it('highlights Laser On while the laser is on', () => {
        mockSpindleModal = 'M3';
        renderLaser();
        expect(laserOn().className).toContain('text-robin-500');
    });

    it('does not highlight Laser On while it is off', () => {
        renderLaser();
        expect(laserOn().className).not.toContain('text-robin-500');
    });
});

//----------------------------------//
// ─── SpindleSelector ─────────────//
//----------------------------------//

describe('SpindleSelector (grblHAL)', () => {
    const spindles = [
        {
            id: '0',
            label: 'PWM',
            capabilities: 'VL',
            enabled: true,
            laser: false,
            raw: '',
            order: 0,
        },
        {
            id: '1',
            label: 'SLB_LASER',
            capabilities: 'L',
            enabled: false,
            laser: true,
            raw: '',
            order: 1,
        },
    ];

    const renderSelector = (overrides: Record<string, any> = {}) => {
        const props = {
            spindles,
            onChange: jest.fn(),
            onMenuOpen: jest.fn(),
            spindle: spindles[0],
            disabled: false,
            ...overrides,
        };
        const utils = render(<SpindleSelector {...props} />);
        return { props, ...utils };
    };

    const openMenu = (container: HTMLElement) => {
        const control = container.querySelector(
            '[class*="control"]',
        ) as HTMLElement;
        fireEvent.mouseDown(control);
    };

    it('shows the selected spindle', () => {
        renderSelector();
        expect(screen.getByText('PWM')).toBeInTheDocument();
    });

    it('lists spindles with their capabilities and opens the menu', () => {
        const { container, props } = renderSelector();

        openMenu(container);

        expect(props.onMenuOpen).toHaveBeenCalled();
        expect(screen.getByText('PWM (VL)')).toBeInTheDocument();
        expect(screen.getByText('SLB_LASER (L)')).toBeInTheDocument();
    });

    it('sends the picked spindle', () => {
        const { container, props } = renderSelector();

        openMenu(container);
        fireEvent.click(screen.getByText('SLB_LASER (L)'));

        expect(props.onChange.mock.calls[0][0]).toEqual({
            label: 'SLB_LASER (L)',
            value: '1',
        });
    });

    it('is greyed out and locked when disabled', () => {
        // react-select blocks clicks with CSS (pointer-events), which jsdom
        // does not apply, so check the disabled state instead of clicking
        const { container } = renderSelector({ disabled: true });

        expect(container.querySelector('.cursor-not-allowed')).not.toBeNull();
        expect(container.querySelector('input')).toBeDisabled();
    });

    it('copes with no spindle list', () => {
        const { container } = renderSelector({ spindles: undefined });
        openMenu(container);
        expect(screen.queryByText('PWM (VL)')).toBeNull();
    });
});
