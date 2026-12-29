/**
 * Tests for how machine traffic gets into the Console
 *
 * Feature: the Console panel's message stream.
 * - consoleIngest: listens to the machine connection and writes each line
 *   to the console with the right type. Only one set of listeners is used,
 *   however many console views are open (panel + pop-out).
 * - useConsoleMessages: the hook the views use to read the stream.
 * - consoleStore: loading history from the main window into a pop-out.
 *
 * Simple cases are already in consoleIngest.test.ts,
 * consoleIngestBanner.test.ts and consoleStore.test.ts.
 */

import { act, render, renderHook } from '@testing-library/react';
import { startConsoleIngest } from 'app/features/Console/consoleIngest';
import {
    clearConsole,
    consoleWrite,
    flushConsoleWrites,
    getMessages,
    seedConsole,
    subscribe,
} from 'app/features/Console/consoleStore';
import { useConsoleMessages } from 'app/features/Console/useConsoleMessages';

// ─── Machine connection stand-in ─────────────────────────────────────
const mockHandlers: Record<string, (...args: any[]) => void> = {};
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { type: 'Grbl', command: jest.fn() },
    addControllerEvents: jest.fn((events: Record<string, any>) => {
        Object.assign(mockHandlers, events);
    }),
    removeControllerEvents: jest.fn(),
}));
const mockControllerModule = require('app/lib/controller');
const mockController = mockControllerModule.default;

let mockWorkspaceMode = 'DEFAULT';
jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: jest.fn(() => mockWorkspaceMode) },
}));

const lines = () =>
    getMessages().map(({ message, type }) => ({ message, type }));

// Start one listener set for the whole file, like an open console panel
let stopMain: () => void;
beforeAll(() => {
    stopMain = startConsoleIngest();
});
afterAll(() => stopMain());

beforeEach(() => {
    mockController.type = 'Grbl';
    mockWorkspaceMode = 'DEFAULT';
    mockHandlers['serialport:close']();
    jest.clearAllMocks();
});

//----------------------------------//
// ─── Connecting ──────────────────//
//----------------------------------//

describe('when a port opens', () => {
    it('prints the firmware and connection details', () => {
        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        flushConsoleWrites();

        expect(lines()).toEqual([
            { message: 'gSender - [Grbl]', type: 'system' },
            {
                message: 'Connected to COM3 with a baud rate of 115200',
                type: 'system',
            },
        ]);
    });

    it('prints the banner only once for the same port', () => {
        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        flushConsoleWrites();

        expect(lines()).toHaveLength(2);
    });

    it('does not touch rotary mode on Grbl', () => {
        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        expect(mockController.command).not.toHaveBeenCalled();
    });

    it.each([
        ['ROTARY', true],
        ['DEFAULT', false],
    ])('tells grblHAL whether rotary mode is on (%s)', (mode, isRotary) => {
        mockController.type = 'grblHAL';
        mockWorkspaceMode = mode;

        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });

        expect(mockController.command).toHaveBeenCalledWith(
            'updateRotaryMode',
            isRotary,
        );
    });
});

describe('when the port closes', () => {
    it('clears the console', () => {
        consoleWrite('old line');
        flushConsoleWrites();

        mockHandlers['serialport:close']();

        expect(getMessages()).toEqual([]);
    });

    it('prints the banner again on the next connection', () => {
        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        mockHandlers['serialport:close']();

        mockHandlers['serialport:open']({ port: 'COM3', baudrate: 115200 });
        flushConsoleWrites();

        expect(lines()).toHaveLength(2);
    });
});

//----------------------------------//
// ─── Traffic ─────────────────────//
//----------------------------------//

describe('lines sent to the machine', () => {
    it('shows commands as G-code, trimmed', () => {
        mockHandlers['serialport:write']('  G0 X10\n', {});
        flushConsoleWrites();

        expect(lines()).toEqual([{ message: 'G0 X10', type: 'gcode' }]);
    });

    it('shows server messages as system lines', () => {
        mockHandlers['serialport:write']('$$', { source: 'server' });
        flushConsoleWrites();

        expect(lines()).toEqual([{ message: '$$', type: 'system' }]);
    });

    it('works with no context', () => {
        mockHandlers['serialport:write']('?', undefined);
        flushConsoleWrites();

        expect(lines()).toEqual([{ message: '?', type: 'gcode' }]);
    });

    it('shows special characters as \\x codes', () => {
        // 0x85 is the jog-cancel real-time command
        mockHandlers['serialport:write'](String.fromCharCode(0x85), {});
        mockHandlers['serialport:write'](
            `G0${String.fromCharCode(0x18)}X1`,
            {},
        );
        flushConsoleWrites();

        expect(lines().map((l) => l.message)).toEqual(['\\x85', 'G0\\x18X1']);
    });
});

describe('lines read from the machine', () => {
    it.each([
        ['ok', 'response'],
        ['error:20', 'error'],
        ['ALARM:1', 'alarm'],
        ['[MSG:Reset to continue]', 'system'],
        ['[MSG:WARNING: Spindle]', 'warning'],
    ])('"%s" is a %s line', (text, type) => {
        mockHandlers['serialport:read'](`${text}\r\n`);
        flushConsoleWrites();

        expect(lines()).toEqual([{ message: text, type }]);
    });

    it('ignores empty lines', () => {
        mockHandlers['serialport:read']('   \r\n');
        flushConsoleWrites();

        expect(getMessages()).toEqual([]);
    });
});

//----------------------------------//
// ─── Shared listeners ────────────//
//----------------------------------//

describe('startConsoleIngest', () => {
    it('a second view does not add listeners again', () => {
        const stop = startConsoleIngest();

        expect(mockControllerModule.addControllerEvents).not.toHaveBeenCalled();
        stop();
        expect(
            mockControllerModule.removeControllerEvents,
        ).not.toHaveBeenCalled();
    });

    it('removes the listeners when the last view closes, adds them back later', () => {
        stopMain();
        expect(
            mockControllerModule.removeControllerEvents,
        ).toHaveBeenCalledTimes(1);

        stopMain = startConsoleIngest();
        expect(mockControllerModule.addControllerEvents).toHaveBeenCalledTimes(
            1,
        );
    });

    it('stopping twice only counts once', () => {
        const stop = startConsoleIngest();
        stop();
        stop();

        // the main view is still open, so nothing is removed
        expect(
            mockControllerModule.removeControllerEvents,
        ).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── useConsoleMessages ──────────//
//----------------------------------//

describe('useConsoleMessages', () => {
    it('gives the current lines and updates when new ones arrive', () => {
        consoleWrite('first');
        flushConsoleWrites();
        const { result } = renderHook(() => useConsoleMessages());
        expect(result.current.map((m) => m.message)).toEqual(['first']);

        act(() => {
            consoleWrite('second');
            flushConsoleWrites();
        });

        expect(result.current.map((m) => m.message)).toEqual([
            'first',
            'second',
        ]);
    });

    it('starts and stops the listeners with the view', () => {
        stopMain();
        jest.clearAllMocks();

        const View = () => {
            useConsoleMessages();
            return null;
        };
        const { unmount } = render(<View />);
        expect(mockControllerModule.addControllerEvents).toHaveBeenCalledTimes(
            1,
        );

        unmount();
        expect(
            mockControllerModule.removeControllerEvents,
        ).toHaveBeenCalledTimes(1);

        stopMain = startConsoleIngest();
    });
});

//----------------------------------//
// ─── seedConsole edge cases ──────//
//----------------------------------//

describe('seedConsole (pop-out history)', () => {
    it('skips entries with no text and defaults the type', () => {
        seedConsole([
            { message: '', type: 'gcode' },
            null as any,
            { message: 'ok' } as any,
        ]);

        expect(lines()).toEqual([{ message: 'ok', type: 'response' }]);
    });

    it('does nothing when every entry is empty', () => {
        const listener = jest.fn();
        const unsubscribe = subscribe(listener);

        seedConsole([{ message: '', type: 'gcode' }]);

        expect(listener).not.toHaveBeenCalled();
        expect(getMessages()).toEqual([]);
        unsubscribe();
    });

    it('ignores something that is not a list', () => {
        seedConsole(undefined as any);
        expect(getMessages()).toEqual([]);
    });

    it('stops telling a listener after it unsubscribes', () => {
        const listener = jest.fn();
        const unsubscribe = subscribe(listener);
        unsubscribe();

        clearConsole();

        expect(listener).not.toHaveBeenCalled();
    });
});
