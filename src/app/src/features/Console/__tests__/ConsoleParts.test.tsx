/**
 * Tests for the Console's small parts
 *
 * Feature: the Console panel in the workspace.
 * - definitions: the filter buttons and which messages each one shows.
 * - MessageIcon: the coloured icon in front of each line.
 * - ConsoleToolbar: filter buttons plus Copy / Clear / Pop out.
 * - ConsoleInput: type a command, press Enter or Run to send it.
 *   Up/Down arrows go through earlier commands.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import ConsoleInput from 'app/features/Console/components/ConsoleInput';
import ConsoleToolbar from 'app/features/Console/components/ConsoleToolbar';
import MessageIcon from 'app/features/Console/components/MessageIcon';
import {
    CONSOLE_FILTERS,
    type ConsoleMessage,
    type ConsoleMessageType,
    matchesFilter,
} from 'app/features/Console/definitions';

// ─── Mocks ───────────────────────────────────────────────────────────
jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

let mockHistory: string[] = [];
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector({ console: { inputHistory: mockHistory } }),
}));

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    useDispatch: () => mockDispatch,
}));

const mockCapture = jest.fn();
let mockPosthog: any = { capture: mockCapture };
jest.mock('@posthog/react', () => ({
    usePostHog: () => mockPosthog,
}));

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { writeln: jest.fn() },
}));
const mockWriteln = require('app/lib/controller').default.writeln;

jest.mock('app/features/Console/consoleStore', () => ({
    consoleWrite: jest.fn(),
}));
const {
    consoleWrite: mockConsoleWrite,
} = require('app/features/Console/consoleStore');

beforeEach(() => {
    jest.clearAllMocks();
    mockHistory = [];
    mockPosthog = { capture: mockCapture };
});

const msg = (type: ConsoleMessageType): ConsoleMessage => ({
    id: type,
    message: `a ${type} line`,
    type,
});

const ALL_TYPES: ConsoleMessageType[] = [
    'gcode',
    'response',
    'system',
    'warning',
    'error',
    'alarm',
];

//----------------------------------//
// ─── definitions ─────────────────//
//----------------------------------//

describe('console filters', () => {
    it('has five filters in order', () => {
        expect(CONSOLE_FILTERS.map((f) => f.id)).toEqual([
            'all',
            'gcode',
            'response',
            'system',
            'faults',
        ]);
    });

    it('"all" shows every message', () => {
        for (const type of ALL_TYPES) {
            expect(matchesFilter(msg(type), 'all')).toBe(true);
        }
    });

    it('"faults" shows warnings, errors and alarms only', () => {
        const shown = ALL_TYPES.filter((type) =>
            matchesFilter(msg(type), 'faults'),
        );
        expect(shown).toEqual(['warning', 'error', 'alarm']);
    });

    it.each(['gcode', 'response', 'system'] as const)(
        '"%s" shows only that type',
        (filter) => {
            const shown = ALL_TYPES.filter((type) =>
                matchesFilter(msg(type), filter),
            );
            expect(shown).toEqual([filter]);
        },
    );
});

//----------------------------------//
// ─── MessageIcon ─────────────────//
//----------------------------------//

describe('MessageIcon', () => {
    it.each([
        ['gcode', 'Sent', 'text-blue-300'],
        ['response', 'Response', 'text-content-muted'],
        ['system', 'System', 'text-green-300'],
        ['warning', 'Warning', 'text-orange-300'],
        ['error', 'Error', 'text-yellow-400'],
        ['alarm', 'Alarm', 'text-red-500'],
    ] as const)('%s shows "%s" in %s', (type, label, colour) => {
        render(<MessageIcon type={type} />);

        const icon = screen.getByRole('img', { name: label });
        expect(icon).toHaveClass(colour);
    });

    it('falls back to the response icon for an unknown type', () => {
        render(<MessageIcon type={'other' as ConsoleMessageType} />);
        expect(
            screen.getByRole('img', { name: 'Response' }),
        ).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── ConsoleToolbar ──────────────//
//----------------------------------//

describe('ConsoleToolbar', () => {
    const setup = (props: Record<string, any> = {}) => {
        const handlers = {
            onFilterChange: jest.fn(),
            onCopy: jest.fn(),
            onClear: jest.fn(),
            onPopout: jest.fn(),
        };
        render(<ConsoleToolbar filter="all" {...handlers} {...props} />);
        return handlers;
    };

    it('shows the five filter buttons', () => {
        setup();

        const group = screen.getByRole('group', {
            name: 'Filter console messages',
        });
        expect(
            [...group.querySelectorAll('button')].map((b) => b.textContent),
        ).toEqual(['All', 'G-code', 'Responses', 'System', 'Faults']);
    });

    it('marks the chosen filter as pressed', () => {
        setup({ filter: 'faults' });

        expect(screen.getByRole('button', { name: 'Faults' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
            'aria-pressed',
            'false',
        );
        expect(screen.getByRole('button', { name: 'Faults' })).toHaveClass(
            'bg-blue-600',
        );
    });

    it('clicking a filter reports it', () => {
        const { onFilterChange } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'G-code' }));

        expect(onFilterChange).toHaveBeenCalledWith('gcode');
    });

    it('"All" has no colour dot, the others do', () => {
        setup();

        const dot = (name: string) =>
            screen
                .getByRole('button', { name })
                .querySelector('span[aria-hidden]');
        expect(dot('All')).toBeNull();
        expect(dot('G-code')).toHaveClass('bg-blue-500');
        expect(dot('Faults')).toHaveClass('bg-red-600');
    });

    it('the dot turns white on the chosen filter', () => {
        setup({ filter: 'system' });

        expect(
            screen
                .getByRole('button', { name: 'System' })
                .querySelector('span[aria-hidden]'),
        ).toHaveClass('bg-white');
    });

    it('Copy, Clear and Pop out call their handlers', () => {
        const { onCopy, onClear, onPopout } = setup();

        fireEvent.click(
            screen.getByRole('button', { name: 'Copy last 50 messages' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Clear console' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Pop out console' }),
        );

        expect(onCopy).toHaveBeenCalledTimes(1);
        expect(onClear).toHaveBeenCalledTimes(1);
        expect(onPopout).toHaveBeenCalledTimes(1);
    });

    it('hides Pop out when showPopout is false', () => {
        setup({ showPopout: false });
        expect(
            screen.queryByRole('button', { name: 'Pop out console' }),
        ).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Clear console' }),
        ).toBeInTheDocument();
    });

    it('hides Pop out when there is no pop-out handler', () => {
        setup({ onPopout: undefined });
        expect(
            screen.queryByRole('button', { name: 'Pop out console' }),
        ).toBeNull();
    });

    it('hides all actions when showActions is false (pendant)', () => {
        setup({ showActions: false });

        expect(
            screen.queryByRole('button', { name: 'Copy last 50 messages' }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'Clear console' }),
        ).toBeNull();
        expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── ConsoleInput ────────────────//
//----------------------------------//

describe('ConsoleInput', () => {
    const box = () =>
        screen.getByRole('textbox', {
            name: 'Console command',
        }) as HTMLInputElement;
    const press = (key: string) => fireEvent.keyDown(box(), { key });
    const type = (value: string) =>
        fireEvent.change(box(), { target: { value } });

    it('shows the box and the Run button', () => {
        render(<ConsoleInput />);

        expect(box()).toHaveAttribute('placeholder', 'Enter G-code here...');
        expect(screen.getByRole('button', { name: 'Run' })).toBeInTheDocument();
    });

    it('Enter sends the command, shows it, saves it and clears the box', () => {
        render(<ConsoleInput />);
        type('G0 X10');

        press('Enter');

        expect(mockWriteln).toHaveBeenCalledWith('G0 X10');
        expect(mockConsoleWrite).toHaveBeenCalledWith({
            message: 'G0 X10',
            type: 'gcode',
        });
        expect(mockDispatch).toHaveBeenCalledWith({
            type: expect.stringContaining('addToInputHistory'),
            payload: 'G0 X10',
        });
        expect(mockCapture).toHaveBeenCalledWith('console_command_executed', {
            command: 'G0 X10',
        });
        expect(box().value).toBe('');
    });

    it('the Run button sends the command too', () => {
        render(<ConsoleInput />);
        type('$$');

        fireEvent.click(screen.getByRole('button', { name: 'Run' }));

        expect(mockWriteln).toHaveBeenCalledWith('$$');
    });

    it('does nothing for an empty box', () => {
        render(<ConsoleInput />);

        press('Enter');
        fireEvent.click(screen.getByRole('button', { name: 'Run' }));

        expect(mockWriteln).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('still sends when analytics is off', () => {
        mockPosthog = undefined;
        render(<ConsoleInput />);
        type('?');

        press('Enter');

        expect(mockWriteln).toHaveBeenCalledWith('?');
    });

    it('other keys do nothing', () => {
        render(<ConsoleInput />);
        type('G0');

        press('a');

        expect(mockWriteln).not.toHaveBeenCalled();
        expect(box().value).toBe('G0');
    });

    describe('command history', () => {
        beforeEach(() => {
            mockHistory = ['$X', 'G28', '$H'];
        });

        it('Up shows the newest command first, then older ones', () => {
            render(<ConsoleInput />);

            press('ArrowUp');
            expect(box().value).toBe('$H');
            press('ArrowUp');
            expect(box().value).toBe('G28');
            press('ArrowUp');
            expect(box().value).toBe('$X');
        });

        it('Up stops at the oldest command', () => {
            render(<ConsoleInput />);

            for (let i = 0; i < 5; i++) press('ArrowUp');

            expect(box().value).toBe('$X');
        });

        it('Down goes back to newer commands', () => {
            render(<ConsoleInput />);
            press('ArrowUp');
            press('ArrowUp');
            press('ArrowUp');

            press('ArrowDown');

            expect(box().value).toBe('G28');
        });

        it('Down past the newest command clears the box', () => {
            render(<ConsoleInput />);
            press('ArrowUp');

            press('ArrowDown');

            expect(box().value).toBe('');
        });

        // NOTE for Kevin: with no command chosen, Down jumps to the OLDEST
        // command. Most terminals do nothing here. If this is changed,
        // update this test.
        it('Down with nothing chosen shows the oldest command (odd)', () => {
            render(<ConsoleInput />);
            type('G0');

            press('ArrowDown');

            expect(box().value).toBe('$X');
        });

        it('starts again from the newest after sending', () => {
            render(<ConsoleInput />);
            press('ArrowUp');
            press('ArrowUp');

            press('Enter');
            press('ArrowUp');

            expect(mockWriteln).toHaveBeenCalledWith('G28');
            expect(box().value).toBe('$H');
        });

        it('starts again from the newest after deleting the last letter', () => {
            render(<ConsoleInput />);
            press('ArrowUp');
            press('ArrowUp');
            type('G');

            press('Backspace');
            press('ArrowUp');

            expect(box().value).toBe('$H');
        });

        it('Backspace on a longer command keeps the place in history', () => {
            render(<ConsoleInput />);
            press('ArrowUp');
            press('ArrowUp');

            press('Backspace');
            press('ArrowUp');

            expect(box().value).toBe('$X');
        });

        it('arrows do nothing with no history', () => {
            mockHistory = [];
            render(<ConsoleInput />);
            type('G0');

            press('ArrowUp');
            press('ArrowDown');

            expect(box().value).toBe('G0');
        });
    });
});
