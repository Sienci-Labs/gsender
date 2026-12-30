import {
    CONSOLE_HISTORY_LIMIT,
    clearConsole,
    consoleWrite,
    flushConsoleWrites,
    getMessages,
    seedConsole,
    subscribe,
} from '../consoleStore';
import { isMessageVisible, matchesFilter } from '../definitions';

describe('consoleStore', () => {
    beforeEach(() => {
        clearConsole();
    });

    it('defaults untyped writes to response so existing call sites keep working', () => {
        consoleWrite('ok');
        flushConsoleWrites();

        expect(getMessages()).toEqual([
            expect.objectContaining({ message: 'ok', type: 'response' }),
        ]);
    });

    it('accepts both the object and positional write forms', () => {
        consoleWrite({ message: 'G0 X1', type: 'gcode' });
        consoleWrite('ALARM:10', 'alarm');
        flushConsoleWrites();

        expect(getMessages().map((item) => item.type)).toEqual([
            'gcode',
            'alarm',
        ]);
    });

    it('ignores empty writes', () => {
        consoleWrite('');
        flushConsoleWrites();

        expect(getMessages()).toHaveLength(0);
    });

    it('batches a burst into a single notification but keeps every line', () => {
        const listener = jest.fn();
        const unsubscribe = subscribe(listener);

        for (let i = 0; i < 200; i++) {
            consoleWrite(`G1 X${i}`, 'gcode');
        }

        // Nothing is published until the batch flushes.
        expect(listener).not.toHaveBeenCalled();

        flushConsoleWrites();

        expect(listener).toHaveBeenCalledTimes(1);
        expect(getMessages()).toHaveLength(200);
        // No collapsing into synthetic "200 lines" groups.
        expect(getMessages()[199].message).toBe('G1 X199');

        unsubscribe();
    });

    it('gives each line a distinct key so the virtualized list can track rows', () => {
        consoleWrite('ok', 'response');
        consoleWrite('ok', 'response');
        flushConsoleWrites();

        const [first, second] = getMessages();
        expect(first.id).not.toBe(second.id);
    });

    it('bounds history so a long job cannot grow memory without limit', () => {
        for (let i = 0; i < CONSOLE_HISTORY_LIMIT + 250; i++) {
            consoleWrite(`line ${i}`, 'gcode');
            // Flush periodically so trimming is exercised across batches.
            if (i % 100 === 0) {
                flushConsoleWrites();
            }
        }
        flushConsoleWrites();

        const messages = getMessages();
        expect(messages).toHaveLength(CONSOLE_HISTORY_LIMIT);
        // The newest lines survive, the oldest are dropped.
        expect(messages[messages.length - 1].message).toBe(
            `line ${CONSOLE_HISTORY_LIMIT + 249}`,
        );
        expect(messages[0].message).toBe('line 250');
    });

    it('caps the pending queue so a hidden window cannot grow it without bound', () => {
        // No flush in between: this is the backgrounded-window case, where the
        // flush timer is throttled while a job keeps streaming.
        for (let i = 0; i < CONSOLE_HISTORY_LIMIT * 3; i++) {
            consoleWrite(`line ${i}`, 'gcode');
        }
        flushConsoleWrites();

        const messages = getMessages();
        expect(messages).toHaveLength(CONSOLE_HISTORY_LIMIT);
        expect(messages[messages.length - 1].message).toBe(
            `line ${CONSOLE_HISTORY_LIMIT * 3 - 1}`,
        );
    });

    it('keeps a stable snapshot reference between flushes', () => {
        consoleWrite('ok', 'response');
        flushConsoleWrites();

        expect(getMessages()).toBe(getMessages());
    });

    it('drops queued writes when cleared', () => {
        consoleWrite('ok', 'response');
        clearConsole();
        flushConsoleWrites();

        expect(getMessages()).toHaveLength(0);
    });
});

describe('matchesFilter', () => {
    const message = (type: string) =>
        ({ id: '1', message: 'x', type }) as Parameters<
            typeof matchesFilter
        >[0];

    it('shows everything under all', () => {
        expect(matchesFilter(message('alarm'), 'all')).toBe(true);
        expect(matchesFilter(message('gcode'), 'all')).toBe(true);
    });

    it('groups every problem type under the faults filter', () => {
        expect(matchesFilter(message('warning'), 'faults')).toBe(true);
        expect(matchesFilter(message('error'), 'faults')).toBe(true);
        expect(matchesFilter(message('alarm'), 'faults')).toBe(true);
    });

    it('keeps ordinary traffic out of the faults filter', () => {
        expect(matchesFilter(message('gcode'), 'faults')).toBe(false);
        expect(matchesFilter(message('response'), 'faults')).toBe(false);
        expect(matchesFilter(message('system'), 'faults')).toBe(false);
    });

    it('matches remaining types exactly', () => {
        expect(matchesFilter(message('gcode'), 'gcode')).toBe(true);
        expect(matchesFilter(message('response'), 'gcode')).toBe(false);
        expect(matchesFilter(message('system'), 'system')).toBe(true);
    });
});

describe('isMessageVisible', () => {
    const line = (message: string, type: string) =>
        ({ id: '1', message, type }) as Parameters<typeof isMessageVisible>[0];

    it('keeps ok lines while the toggle is off', () => {
        expect(isMessageVisible(line('ok', 'response'), 'all', false)).toBe(
            true,
        );
    });

    it.each(['ok', ' ok ', 'ok\r\n'])('hides a bare ok reply: %j', (text) => {
        expect(isMessageVisible(line(text, 'response'), 'all', true)).toBe(
            false,
        );
    });

    it.each([
        ['ok then', 'response'],
        ['[MSG:probe ok]', 'response'],
        ['okay', 'response'],
        ['error:20', 'error'],
        ['error:20', 'response'],
        ['ok', 'gcode'],
        ['ok', 'system'],
    ])('keeps %j of type %s', (text, type) => {
        expect(isMessageVisible(line(text, type), 'all', true)).toBe(true);
    });

    it('applies on top of the active filter', () => {
        const ok = line('ok', 'response');
        const reply = line('<Idle>', 'response');
        const error = line('error:20', 'error');

        expect(isMessageVisible(ok, 'response', false)).toBe(true);
        expect(isMessageVisible(ok, 'response', true)).toBe(false);
        expect(isMessageVisible(reply, 'response', true)).toBe(true);
        expect(isMessageVisible(reply, 'faults', true)).toBe(false);
        expect(isMessageVisible(error, 'faults', true)).toBe(true);
    });
});

describe('seedConsole', () => {
    beforeEach(() => {
        clearConsole();
    });

    it('puts seeded history ahead of lines already written', () => {
        consoleWrite('live', 'response');
        seedConsole([
            { message: 'G0 X1', type: 'gcode' },
            { message: 'ok', type: 'response' },
        ]);

        expect(getMessages().map((item) => item.message)).toEqual([
            'G0 X1',
            'ok',
            'live',
        ]);
    });

    it('issues ids that do not collide with existing ones', () => {
        consoleWrite('live');
        flushConsoleWrites();
        seedConsole([{ message: 'a', type: 'system' }]);

        const ids = getMessages().map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('keeps only the most recent lines within the history limit', () => {
        seedConsole(
            Array.from({ length: CONSOLE_HISTORY_LIMIT + 5 }, (_, i) => ({
                message: `line ${i}`,
                type: 'response' as const,
            })),
        );

        const all = getMessages();
        expect(all).toHaveLength(CONSOLE_HISTORY_LIMIT);
        expect(all[all.length - 1].message).toBe(
            `line ${CONSOLE_HISTORY_LIMIT + 4}`,
        );
    });

    it('notifies subscribers, and ignores empty history', () => {
        const listener = jest.fn();
        const unsubscribe = subscribe(listener);

        seedConsole([]);
        expect(listener).not.toHaveBeenCalled();

        seedConsole([{ message: 'ok', type: 'response' }]);
        expect(listener).toHaveBeenCalledTimes(1);

        unsubscribe();
    });
});
