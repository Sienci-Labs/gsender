/**
 * Tests for the Coolant commands (utils/actions.ts)
 *
 * - startMist / startFlood / stopCoolant send M7 / M8 / M9.
 * - canRunShortcut: keyboard and gamepad coolant shortcuts work only when
 *   connected, Idle, not running a job, on Grbl or grblHAL.
 *
 * The Coolant screen has its own tests, which replace these functions.
 */

import {
    canRunShortcut,
    startFlood,
    startMist,
    stopCoolant,
} from 'app/features/Coolant/utils/actions';

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
const mockCommand = require('app/lib/controller').default.command;

let mockState: any = {};
jest.mock('app/store/redux', () => ({
    __esModule: true,
    default: { getState: () => mockState },
}));

const makeState = ({
    isConnected = true,
    activeState = 'Idle',
    workflow = 'idle',
    type = 'Grbl',
} = {}) => ({
    connection: { isConnected },
    controller: {
        type,
        workflow: { state: workflow },
        state: { status: { activeState } },
    },
});

beforeEach(() => {
    jest.clearAllMocks();
});

describe('coolant commands', () => {
    it.each([
        ['startMist', 'M7', startMist],
        ['startFlood', 'M8', startFlood],
        ['stopCoolant', 'M9', stopCoolant],
    ])('%s sends %s', (_name, code, action) => {
        action();
        expect(mockCommand).toHaveBeenCalledWith('gcode', code);
    });
});

describe('canRunShortcut', () => {
    it('is true when connected, Idle and not running, on Grbl', () => {
        mockState = makeState();
        expect(canRunShortcut()).toBe(true);
    });

    it('is true on grblHAL', () => {
        mockState = makeState({ type: 'grblHAL' });
        expect(canRunShortcut()).toBe(true);
    });

    it.each([
        ['not connected', { isConnected: false }],
        ['a job is running', { workflow: 'running' }],
        ['other firmware', { type: 'TinyG' }],
        ['the machine is jogging', { activeState: 'Jog' }],
        ['the machine is in alarm', { activeState: 'Alarm' }],
    ])('is false when %s', (_why, setup) => {
        mockState = makeState(setup);
        expect(canRunShortcut()).toBe(false);
    });

    it('is false when there is no machine status yet', () => {
        mockState = makeState();
        mockState.controller.state = undefined;
        expect(canRunShortcut()).toBe(false);
    });
});
