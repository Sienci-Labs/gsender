const handlers: Record<string, (...args: unknown[]) => void> = {};

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { type: 'Grbl', command: jest.fn() },
    addControllerEvents: (events: Record<string, () => void>) => {
        Object.assign(handlers, events);
    },
    removeControllerEvents: jest.fn(),
}));

jest.mock('app/i18n', () => ({
    i18n: { t: (key: string) => key },
}));

jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: jest.fn() },
}));

import { markPortAnnounced, startConsoleIngest } from '../consoleIngest';
import {
    clearConsole,
    flushConsoleWrites,
    getMessages,
} from '../consoleStore';

describe('connection banner', () => {
    let stop: () => void;

    beforeEach(() => {
        stop = startConsoleIngest();
        handlers['serialport:close']();
        clearConsole();
    });

    afterEach(() => {
        stop();
    });

    it('prints the banner when a port opens', () => {
        handlers['serialport:open']({ port: 'COM1', baudrate: 115200 });
        flushConsoleWrites();

        expect(getMessages().length).toBeGreaterThan(0);
    });

    it('does not repeat the banner for a port already announced', () => {
        markPortAnnounced('COM1');
        handlers['serialport:open']({ port: 'COM1', baudrate: 115200 });
        flushConsoleWrites();

        expect(getMessages()).toHaveLength(0);
    });
});
