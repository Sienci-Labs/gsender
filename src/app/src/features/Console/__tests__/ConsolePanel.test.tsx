/**
 * Tests for the Console panel and its message list
 *
 * Feature: the Console panel in the workspace (and its pop-out window).
 * - ConsoleList: the scrolling list of lines. Shows "No console output yet"
 *   or "No messages match this filter" when empty, and a "Scroll to latest"
 *   button when the user has scrolled up.
 * - Console (index): puts toolbar, list and command box together.
 *   Filters, Copy last 50, Clear, Pop out, "Not connected" cover,
 *   and sharing history with the pop-out window.
 *
 * The toolbar, icons and command box have their own tests
 * (ConsoleParts.test.tsx). The message store has its own tests too
 * (consoleStore.test.ts), so here it is a stand-in.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import Console from 'app/features/Console';
import ConsoleList from 'app/features/Console/components/ConsoleList';
import type { ConsoleMessage } from 'app/features/Console/definitions';
import { CarveVisibleContext } from 'app/hooks/useCarveVisible';

// ─── Virtuoso stand-in: draws every row, records its props ──────────
let mockVirtuosoProps: any = null;
const mockScrollToIndex = jest.fn();
jest.mock('react-virtuoso', () => {
    const { forwardRef, useImperativeHandle } = require('react');
    return {
        Virtuoso: forwardRef((props: any, ref: any) => {
            mockVirtuosoProps = props;
            useImperativeHandle(ref, () => ({
                scrollToIndex: mockScrollToIndex,
            }));
            return (
                <div data-testid="virtuoso">
                    {props.data.map((item: any, i: number) => (
                        <div key={props.computeItemKey(i, item)}>
                            {props.itemContent(i, item)}
                        </div>
                    ))}
                </div>
            );
        }),
    };
});

// ─── Message store stand-in ──────────────────────────────────────────
let mockMessages: ConsoleMessage[] = [];
jest.mock('app/features/Console/useConsoleMessages', () => ({
    useConsoleMessages: () => mockMessages,
}));
jest.mock('app/features/Console/consoleStore', () => ({
    clearConsole: jest.fn(),
    getMessages: jest.fn(() => mockMessages),
    seedConsole: jest.fn(),
    consoleWrite: jest.fn(),
}));
const mockStore = require('app/features/Console/consoleStore');

jest.mock('app/features/Console/consoleIngest', () => ({
    markPortAnnounced: jest.fn(),
}));
const {
    markPortAnnounced: mockMarkPortAnnounced,
} = require('app/features/Console/consoleIngest');

// ─── App services ────────────────────────────────────────────────────
const mockListeners: Record<string, Function> = {};
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: {
        port: '',
        type: 'Grbl',
        writeln: jest.fn(),
        addClient: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
    },
}));
const mockController = require('app/lib/controller').default;

jest.mock('app/lib/toaster', () => ({
    toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
const { toast: mockToast } = require('app/lib/toaster');

let mockIsElectron = false;
jest.mock('is-electron', () => ({
    __esModule: true,
    default: () => mockIsElectron,
}));

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector({ console: { inputHistory: [] } }),
}));
jest.mock('react-redux', () => ({
    useDispatch: () => jest.fn(),
}));

// ─── Fake Electron IPC ───────────────────────────────────────────────
const ipcHandlers: Record<string, Function> = {};
const mockIpc = {
    send: jest.fn(),
    on: jest.fn((name: string, fn: Function) => {
        ipcHandlers[name] = fn;
    }),
    removeListener: jest.fn(),
};

// ─── Helpers ─────────────────────────────────────────────────────────
const line = (
    id: string,
    message: string,
    type: ConsoleMessage['type'] = 'response',
): ConsoleMessage => ({ id, message, type });

const SAMPLE = [
    line('1', 'G0 X10', 'gcode'),
    line('2', 'ok', 'response'),
    line('3', 'ALARM:1', 'alarm'),
    line('4', 'Connected', 'system'),
];

const renderConsole = (props: Record<string, any> = {}) =>
    render(<Console isActive {...props} />);

const notConnectedCover = () =>
    screen.getByText('Not connected to a device').closest('div.absolute');

beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    mockMessages = [];
    mockVirtuosoProps = null;
    mockIsElectron = false;
    mockController.port = '';
    for (const key of Object.keys(ipcHandlers)) delete ipcHandlers[key];
    for (const key of Object.keys(mockListeners)) delete mockListeners[key];
    mockController.addListener.mockImplementation(
        (name: string, fn: Function) => {
            mockListeners[name] = fn;
        },
    );
    (window as any).ipcRenderer = mockIpc;
});

//----------------------------------//
// ─── ConsoleList ─────────────────//
//----------------------------------//

describe('ConsoleList', () => {
    it('shows "No console output yet" when empty', () => {
        render(<ConsoleList messages={[]} />);
        expect(screen.getByText('No console output yet')).toBeInTheDocument();
    });

    it('shows "No messages match this filter" when a filter hides everything', () => {
        render(<ConsoleList messages={[]} isFiltered />);
        expect(
            screen.getByText('No messages match this filter'),
        ).toBeInTheDocument();
    });

    it('draws nothing while the tab is hidden', () => {
        const { container } = render(
            <ConsoleList messages={SAMPLE} isActive={false} />,
        );

        expect(screen.queryByTestId('virtuoso')).toBeNull();
        expect(container.textContent).toBe('');
    });

    it('shows each line with its icon', () => {
        render(<ConsoleList messages={SAMPLE} />);

        expect(screen.getByText('G0 X10')).toBeInTheDocument();
        expect(screen.getByText('ok')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Sent' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Alarm' })).toBeInTheDocument();
    });

    it.each([
        ['gcode', 'text-content-primary'],
        ['response', 'text-content-muted'],
        ['warning', 'text-orange-300'],
        ['error', 'text-yellow-400'],
        ['alarm', 'text-red-500'],
        ['system', 'text-green-300'],
    ] as const)('%s lines use %s', (type, colour) => {
        render(<ConsoleList messages={[line('1', 'text', type)]} />);
        expect(screen.getByText('text')).toHaveClass(colour);
    });

    it('uses a plain colour for an unknown type', () => {
        render(<ConsoleList messages={[line('1', 'text', 'other' as any)]} />);
        expect(screen.getByText('text')).toHaveClass('text-content-secondary');
    });

    it('opens on the newest line and follows new lines only at the bottom', () => {
        render(<ConsoleList messages={SAMPLE} />);

        expect(mockVirtuosoProps.initialTopMostItemIndex).toEqual({
            index: 'LAST',
            align: 'end',
        });
        expect(mockVirtuosoProps.followOutput(true)).toBe('auto');
        expect(mockVirtuosoProps.followOutput(false)).toBe(false);
        expect(mockVirtuosoProps.computeItemKey(0, SAMPLE[2])).toBe('3');
    });

    describe('"Scroll to latest" button', () => {
        const scrollButton = () =>
            screen.queryByRole('button', { name: 'Scroll to latest message' });

        beforeEach(() => jest.useFakeTimers());

        it('is hidden at the bottom', () => {
            render(<ConsoleList messages={SAMPLE} />);
            expect(scrollButton()).toBeNull();
        });

        it('shows up shortly after scrolling up', () => {
            render(<ConsoleList messages={SAMPLE} />);

            act(() => mockVirtuosoProps.atBottomStateChange(false));
            expect(scrollButton()).toBeNull();

            act(() => jest.advanceTimersByTime(180));
            expect(scrollButton()).toBeInTheDocument();
        });

        it('does not flash for a quick blip', () => {
            render(<ConsoleList messages={SAMPLE} />);

            act(() => mockVirtuosoProps.atBottomStateChange(false));
            act(() => jest.advanceTimersByTime(100));
            act(() => mockVirtuosoProps.atBottomStateChange(true));
            act(() => jest.advanceTimersByTime(500));

            expect(scrollButton()).toBeNull();
        });

        it('scrolls to the last line and hides when clicked', () => {
            render(<ConsoleList messages={SAMPLE} />);
            act(() => mockVirtuosoProps.atBottomStateChange(false));
            act(() => jest.advanceTimersByTime(180));

            fireEvent.click(scrollButton() as HTMLElement);

            expect(mockScrollToIndex).toHaveBeenCalledWith({
                index: 'LAST',
                behavior: 'auto',
            });
            expect(scrollButton()).toBeNull();
        });

        it('clicking cancels a pending show', () => {
            render(<ConsoleList messages={SAMPLE} />);
            act(() => mockVirtuosoProps.atBottomStateChange(false));
            act(() => jest.advanceTimersByTime(180));
            fireEvent.click(scrollButton() as HTMLElement);

            act(() => mockVirtuosoProps.atBottomStateChange(false));
            fireEvent.click(document.body);
            act(() => jest.advanceTimersByTime(50));

            expect(scrollButton()).toBeNull();
        });

        it('leaves no timer running after closing', () => {
            const { unmount } = render(<ConsoleList messages={SAMPLE} />);
            act(() => mockVirtuosoProps.atBottomStateChange(false));

            unmount();

            expect(jest.getTimerCount()).toBe(0);
        });
    });
});

//----------------------------------//
// ─── Console panel ───────────────//
//----------------------------------//

describe('Console panel', () => {
    it('shows the "Not connected" cover with no port', () => {
        renderConsole();

        expect(notConnectedCover()).toHaveClass('opacity-100');
    });

    it('hides the cover when already connected', () => {
        mockController.port = 'COM3';
        renderConsole();

        expect(notConnectedCover()).toHaveClass('opacity-0');
    });

    it('hides the cover when a port opens, shows it when it closes', () => {
        renderConsole();

        act(() => mockListeners['serialport:open']({ port: 'COM3' }));
        expect(notConnectedCover()).toHaveClass('opacity-0');

        act(() => mockListeners['serialport:close']());
        expect(notConnectedCover()).toHaveClass('opacity-100');
    });

    it('stops listening to the machine when closed', () => {
        const { unmount } = renderConsole();

        unmount();

        expect(mockController.removeListener).toHaveBeenCalledWith(
            'serialport:open',
            expect.any(Function),
        );
        expect(mockController.removeListener).toHaveBeenCalledWith(
            'serialport:close',
            expect.any(Function),
        );
    });

    it('shows the toolbar, list and command box', () => {
        mockMessages = SAMPLE;
        renderConsole();

        expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
        expect(screen.getByText('ALARM:1')).toBeInTheDocument();
        expect(
            screen.getByRole('textbox', { name: 'Console command' }),
        ).toBeInTheDocument();
    });

    describe('filters', () => {
        it('shows only matching lines', () => {
            mockMessages = SAMPLE;
            renderConsole();

            fireEvent.click(screen.getByRole('button', { name: 'Faults' }));

            expect(screen.getByText('ALARM:1')).toBeInTheDocument();
            expect(screen.queryByText('G0 X10')).toBeNull();
            expect(screen.queryByText('ok')).toBeNull();
        });

        it('goes back to every line with "All"', () => {
            mockMessages = SAMPLE;
            renderConsole();
            fireEvent.click(screen.getByRole('button', { name: 'G-code' }));

            fireEvent.click(screen.getByRole('button', { name: 'All' }));

            expect(screen.getByText('ok')).toBeInTheDocument();
            expect(screen.getByText('G0 X10')).toBeInTheDocument();
        });

        it('says "No messages match" when a filter hides everything', () => {
            mockMessages = [line('1', 'ok')];
            renderConsole();

            fireEvent.click(screen.getByRole('button', { name: 'Faults' }));

            expect(
                screen.getByText('No messages match this filter'),
            ).toBeInTheDocument();
        });

        it('says "No console output yet" with a filter but no lines at all', () => {
            renderConsole();

            fireEvent.click(screen.getByRole('button', { name: 'Faults' }));

            expect(
                screen.getByText('No console output yet'),
            ).toBeInTheDocument();
        });
    });

    it('hides the list while the tab is not active', () => {
        mockMessages = SAMPLE;
        renderConsole({ isActive: false });
        expect(screen.queryByText('G0 X10')).toBeNull();
    });

    it('hides the list while the Carve screen is hidden', () => {
        mockMessages = SAMPLE;
        render(
            <CarveVisibleContext.Provider value={false}>
                <Console isActive />
            </CarveVisibleContext.Provider>,
        );
        expect(screen.queryByText('G0 X10')).toBeNull();
    });

    it('hides Copy and Clear when showActions is false', () => {
        renderConsole({ showActions: false });
        expect(
            screen.queryByRole('button', { name: 'Clear console' }),
        ).toBeNull();
    });

    it('Clear empties the console and says so', () => {
        renderConsole();

        fireEvent.click(screen.getByRole('button', { name: 'Clear console' }));

        expect(mockStore.clearConsole).toHaveBeenCalled();
        expect(mockToast.info).toHaveBeenCalledWith('Console cleared', {
            position: 'bottom-right',
        });
        expect(mockCapture).toHaveBeenCalledWith('console_cleared');
    });

    describe('Copy last 50 messages', () => {
        const copyButton = () =>
            screen.getByRole('button', { name: 'Copy last 50 messages' });
        let writeText: jest.Mock;

        beforeEach(() => {
            writeText = jest.fn().mockResolvedValue(undefined);
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText },
            });
        });

        it('copies the lines, one per row', async () => {
            mockMessages = SAMPLE;
            renderConsole();

            await act(async () => fireEvent.click(copyButton()));

            expect(writeText).toHaveBeenCalledWith(
                'G0 X10\nok\nALARM:1\nConnected',
            );
            expect(mockToast.success).toHaveBeenCalledWith(
                'Copied last 4 commands to clipboard',
                { duration: 3000, position: 'bottom-right' },
            );
            expect(mockCapture).toHaveBeenCalledWith('console_history_copied', {
                commands: ['G0 X10', 'ok', 'ALARM:1', 'Connected'],
            });
        });

        it('copies only the last 50', async () => {
            mockMessages = Array.from({ length: 60 }, (_, i) =>
                line(String(i), `line ${i}`),
            );
            renderConsole();

            await act(async () => fireEvent.click(copyButton()));

            const copied = writeText.mock.calls[0][0].split('\n');
            expect(copied).toHaveLength(50);
            expect(copied[0]).toBe('line 10');
            expect(copied[49]).toBe('line 59');
        });

        it('copies every line even when a filter is on', async () => {
            mockMessages = SAMPLE;
            renderConsole();
            fireEvent.click(screen.getByRole('button', { name: 'Faults' }));

            await act(async () => fireEvent.click(copyButton()));

            expect(writeText.mock.calls[0][0]).toContain('G0 X10');
        });

        it('does nothing when the console is empty', async () => {
            renderConsole();

            await act(async () => fireEvent.click(copyButton()));

            expect(writeText).not.toHaveBeenCalled();
            expect(mockToast.success).not.toHaveBeenCalled();
        });

        it('shows an error if copying fails', async () => {
            const errorSpy = jest
                .spyOn(console, 'error')
                .mockImplementation(() => {});
            writeText.mockRejectedValue(new Error('denied'));
            mockMessages = SAMPLE;
            renderConsole();

            await act(async () => fireEvent.click(copyButton()));

            expect(mockToast.error).toHaveBeenCalledWith(
                'Failed to copy commands to clipboard',
                { duration: 3000, position: 'bottom-right' },
            );
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('Pop out', () => {
        it('says it is not available in the browser', () => {
            renderConsole();

            fireEvent.click(
                screen.getByRole('button', { name: 'Pop out console' }),
            );

            expect(mockToast.info).toHaveBeenCalledWith(
                'This functionality is not available on web view.',
                { position: 'bottom-right' },
            );
            expect(mockIpc.send).not.toHaveBeenCalled();
        });

        it('opens a new window in the desktop app', () => {
            mockIsElectron = true;
            renderConsole();

            fireEvent.click(
                screen.getByRole('button', { name: 'Pop out console' }),
            );

            expect(mockIpc.send).toHaveBeenCalledWith(
                'open-new-window',
                '/console',
            );
            expect(mockCapture).toHaveBeenCalledWith('console_popout_opened');
        });

        it('is not shown inside the pop-out window itself', () => {
            renderConsole({ isChildWindow: true });
            expect(
                screen.queryByRole('button', { name: 'Pop out console' }),
            ).toBeNull();
        });
    });

    describe('main window (desktop app)', () => {
        beforeEach(() => {
            mockIsElectron = true;
        });

        it('sends its port and history to a pop-out that asks', () => {
            mockController.port = 'COM3';
            mockMessages = [line('1', 'G0 X10', 'gcode'), line('2', 'ok')];
            renderConsole();

            ipcHandlers['get-data-console']();

            expect(mockIpc.send).toHaveBeenCalledWith('receive-data', {
                widget: 'console',
                data: {
                    port: 'COM3',
                    history: [
                        { message: 'G0 X10', type: 'gcode' },
                        { message: 'ok', type: 'response' },
                    ],
                },
            });
        });

        it('does not ask for data or join ports itself', () => {
            renderConsole();

            act(() => mockListeners['serialport:open']({ port: 'COM3' }));

            expect(mockIpc.send).not.toHaveBeenCalledWith(
                'get-data',
                'console',
            );
            expect(mockController.addClient).not.toHaveBeenCalled();
        });

        it('stops listening when closed', () => {
            const { unmount } = renderConsole();

            unmount();

            expect(mockIpc.removeListener).toHaveBeenCalledWith(
                'get-data-console',
                expect.any(Function),
            );
        });
    });

    describe('pop-out window (desktop app)', () => {
        beforeEach(() => {
            mockIsElectron = true;
        });

        it('asks the main window for data when it opens', () => {
            renderConsole({ isChildWindow: true });
            expect(mockIpc.send).toHaveBeenCalledWith('get-data', 'console');
        });

        it('loads the history and joins the port it receives', () => {
            renderConsole({ isChildWindow: true });
            const history = [{ message: 'ok', type: 'response' }];

            act(() =>
                ipcHandlers['recieve-data-console'](null, {
                    port: 'COM3',
                    history,
                }),
            );

            expect(mockStore.seedConsole).toHaveBeenCalledWith(history);
            expect(mockMarkPortAnnounced).toHaveBeenCalledWith('COM3');
            expect(mockController.port).toBe('COM3');
            expect(mockController.addClient).toHaveBeenCalledWith('COM3');
            expect(notConnectedCover()).toHaveClass('opacity-0');
        });

        it('handles data with no history and no port', () => {
            renderConsole({ isChildWindow: true });

            act(() => ipcHandlers['recieve-data-console'](null, { port: '' }));

            expect(mockStore.seedConsole).not.toHaveBeenCalled();
            expect(mockMarkPortAnnounced).not.toHaveBeenCalled();
            expect(mockController.addClient).not.toHaveBeenCalled();
            expect(notConnectedCover()).toHaveClass('opacity-100');
        });

        it('joins a port only once', () => {
            renderConsole({ isChildWindow: true });

            act(() => mockListeners['serialport:open']({ port: 'COM3' }));
            act(() => mockListeners['serialport:open']({ port: 'COM3' }));

            expect(mockController.addClient).toHaveBeenCalledTimes(1);
        });

        it('joins again after the port closes and reopens', () => {
            renderConsole({ isChildWindow: true });

            act(() => mockListeners['serialport:open']({ port: 'COM3' }));
            act(() => mockListeners['serialport:close']());
            act(() => mockListeners['serialport:open']({ port: 'COM3' }));

            expect(mockController.addClient).toHaveBeenCalledTimes(2);
        });

        it('reconnects to a new port and firmware', () => {
            renderConsole({ isChildWindow: true });

            act(() =>
                ipcHandlers.reconnect(null, { port: 'COM5', type: 'grblHAL' }),
            );

            expect(mockController.port).toBe('COM5');
            expect(mockController.type).toBe('grblHAL');
            expect(mockController.addClient).toHaveBeenCalledWith('COM5');
        });

        it('stops listening when closed', () => {
            const { unmount } = renderConsole({ isChildWindow: true });

            unmount();

            expect(mockIpc.removeListener).toHaveBeenCalledWith(
                'recieve-data-console',
                expect.any(Function),
            );
            expect(mockIpc.removeListener).toHaveBeenCalledWith(
                'reconnect',
                expect.any(Function),
            );
        });
    });
});
