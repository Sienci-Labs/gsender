import { act, fireEvent, render, screen } from '@testing-library/react';
import { showBatteryWarning } from '../../batteryGuardBus';
import type { BatteryState } from '../../hooks/useBattery';
import BatteryGuard from '../BatteryGuard';
import type { CarveMode } from '../carve/carveMode';

let mockBattery: BatteryState | null = null;
let mockMode: CarveMode = 'setup';
const mockState = { controller: { workflow: { state: 'idle' } } };
const mockCommand = jest.fn();

jest.mock('../../hooks/useBattery', () => ({
    useBattery: () => mockBattery,
}));
jest.mock('../carve/useCarveMode', () => ({
    useCarveMode: () => mockMode,
}));
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (s: unknown) => unknown) =>
        selector(mockState),
}));
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: (...args: unknown[]) => mockCommand(...args) },
}));
// Keys come back as text, with the percent appended where given
jest.mock('app/i18n', () => ({
    useAppTranslation: () => ({
        t: (key: string, opts?: { percent?: number }) =>
            opts?.percent === undefined ? key : `${key} ${opts.percent}`,
    }),
}));

const K = 'notifications:pendant.battery.';

function setup() {
    mockBattery = null;
    mockMode = 'setup';
    mockState.controller.workflow.state = 'idle';
    const view = render(<BatteryGuard />);
    const update = (changes: {
        battery?: BatteryState;
        mode?: CarveMode;
        workflow?: string;
    }) => {
        if (changes.battery) mockBattery = changes.battery;
        if (changes.mode) mockMode = changes.mode;
        if (changes.workflow) {
            mockState.controller.workflow.state = changes.workflow;
        }
        view.rerender(<BatteryGuard />);
    };
    return update;
}

const drain = (percent: number) => ({ percent, charging: false });
const dialog = () => screen.queryByRole('alertdialog');
const tap = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => mockCommand.mockClear());

describe('BatteryGuard', () => {
    it('pauses a running job at 20%, and Resume resumes it', () => {
        const update = setup();
        update({ battery: drain(40), mode: 'running', workflow: 'running' });
        update({ battery: drain(21) });
        expect(dialog()).toBeNull();

        update({ battery: drain(20) });
        expect(mockCommand).toHaveBeenCalledWith('gcode:pause');
        expect(screen.getByText(`${K}lowTitle 20`)).toBeTruthy();
        expect(
            screen.getByRole('button', { name: `${K}stayPaused` }),
        ).toBeTruthy();

        tap(`${K}resumeAnyway`);
        expect(mockCommand).toHaveBeenLastCalledWith('gcode:resume');
        expect(dialog()).toBeNull();
    });

    it('fires 10% once, as critical, and Stop stops the job', () => {
        const update = setup();
        update({ battery: drain(40), mode: 'running', workflow: 'running' });
        update({ battery: drain(20) });
        tap(`${K}resumeAnyway`);

        update({ battery: drain(15) });
        expect(dialog()).toBeNull();

        update({ battery: drain(10) });
        expect(screen.getByText(`${K}criticalTitle 10`)).toBeTruthy();
        tap(`${K}stopJob`);
        expect(mockCommand).toHaveBeenLastCalledWith('gcode:stop', {
            force: true,
        });

        update({ battery: drain(9) });
        expect(dialog()).toBeNull();
    });

    it('does not pause a job that is already on hold', () => {
        const update = setup();
        update({ battery: drain(40), mode: 'holdJob', workflow: 'paused' });
        update({ battery: drain(20) });
        expect(mockCommand).not.toHaveBeenCalled();
        expect(screen.getByText(`${K}resumeAnyway`)).toBeTruthy();
    });

    it('only warns with OK when no job is running', () => {
        const update = setup();
        update({ battery: drain(40) });
        update({ battery: drain(20) });
        expect(mockCommand).not.toHaveBeenCalled();
        expect(screen.queryByText(`${K}resumeAnyway`)).toBeNull();
        tap('common:actions.ok');
        expect(dialog()).toBeNull();
    });

    it('closes the warning when the job is resumed elsewhere', () => {
        const update = setup();
        update({ battery: drain(40), mode: 'running', workflow: 'running' });
        update({ battery: drain(20), workflow: 'paused', mode: 'holdJob' });
        expect(dialog()).not.toBeNull();
        update({ workflow: 'running', mode: 'running' });
        expect(dialog()).toBeNull();
    });

    it('pauses a job started elsewhere on a low battery', () => {
        const update = setup();
        update({ battery: drain(15) });
        expect(dialog()).toBeNull();

        update({ workflow: 'running', mode: 'running' });
        expect(mockCommand).toHaveBeenCalledWith('gcode:pause');
        expect(screen.getByText(`${K}lowTitle 15`)).toBeTruthy();
    });

    it('asks before a pendant start, then lets the confirmed job run', () => {
        const update = setup();
        update({ battery: drain(15) });
        const onContinue = jest.fn();
        act(() =>
            showBatteryWarning({ kind: 'startGate', percent: 15, onContinue }),
        );
        expect(onContinue).not.toHaveBeenCalled();

        tap(`${K}startAnyway`);
        expect(onContinue).toHaveBeenCalledTimes(1);
        expect(dialog()).toBeNull();

        update({ workflow: 'running', mode: 'running' });
        expect(mockCommand).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });

    it('cancelling a pendant start sends nothing', () => {
        const update = setup();
        update({ battery: drain(15) });
        const onContinue = jest.fn();
        act(() =>
            showBatteryWarning({ kind: 'startGate', percent: 15, onContinue }),
        );
        tap('common:actions.cancel');
        expect(onContinue).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });
});
