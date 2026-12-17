/**
 * Tests for the Notifications bell in the top bar
 *
 * Feature: the bell icon. Clicking it opens a list of past toasts.
 * - The red badge counts unread ERROR notifications only.
 * - Opening the list marks everything as read.
 * - Tabs: All / Errors / Info / Success, newest first.
 * - Each item has a coloured bar (red error, green success, ...) and
 *   "x minutes ago".
 * - The bin button clears the list.
 * - The "Display Notifications" shortcut (keyboard / gamepad) opens it.
 *
 * Uses the real preferences slice, so the clicks really change the list.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import NotificationsArea from 'app/features/NotificationsArea';
import { NotificationItem } from 'app/features/NotificationsArea/NotificationItem';
import { Provider } from 'react-redux';

// ─── A small real store with only the preferences slice ──────────────
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: (_key: string, fallback: unknown) => fallback,
        set: jest.fn(),
    },
}));
jest.mock('app/store/redux', () => {
    const { configureStore } = require('@reduxjs/toolkit');
    const preferences =
        require('app/store/redux/slices/preferences.slice').default;
    const store = configureStore({ reducer: { preferences } });
    return { __esModule: true, default: store, store };
});
const mockStore = require('app/store/redux').default;
const {
    setNotifications,
} = require('app/store/redux/slices/preferences.slice');

// ─── Simple stand-ins for Radix Popover, Tabs and Tooltip ────────────
jest.mock('app/components/shadcn/Popover', () => {
    const React = require('react');
    const Ctx = React.createContext({ open: false, toggle: () => {} });
    return {
        Popover: ({ open, onOpenChange, children }: any) => (
            <Ctx.Provider value={{ open, toggle: () => onOpenChange(!open) }}>
                {children}
            </Ctx.Provider>
        ),
        PopoverTrigger: ({ children }: any) => {
            const { toggle } = React.useContext(Ctx);
            return React.cloneElement(children, { onClick: toggle });
        },
        PopoverContent: ({ children }: any) => {
            const { open } = React.useContext(Ctx);
            return open ? <div data-testid="popover">{children}</div> : null;
        },
    };
});

jest.mock('app/components/shadcn/Tabs', () => {
    const React = require('react');
    const Ctx = React.createContext({ value: '', set: (_: string) => {} });
    return {
        Tabs: ({ defaultValue, children }: any) => {
            const [value, set] = React.useState(defaultValue);
            return (
                <Ctx.Provider value={{ value, set }}>{children}</Ctx.Provider>
            );
        },
        TabsList: ({ children }: any) => <div role="tablist">{children}</div>,
        TabsTrigger: ({ value, children }: any) => {
            const ctx = React.useContext(Ctx);
            return (
                <button
                    type="button"
                    role="tab"
                    aria-selected={ctx.value === value}
                    onClick={() => ctx.set(value)}
                >
                    {children}
                </button>
            );
        },
        TabsContent: ({ value, children }: any) => {
            const ctx = React.useContext(Ctx);
            return ctx.value === value ? <div>{children}</div> : null;
        },
    };
});

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));

// ─── Shortcut hooks ──────────────────────────────────────────────────
let mockShuttleEvents: any = null;
jest.mock('app/hooks/useShuttleEvents', () => ({
    __esModule: true,
    default: (events: any) => {
        mockShuttleEvents = events;
    },
}));
jest.mock('app/lib/useKeybinding', () => ({
    __esModule: true,
    default: jest.fn(),
}));
const mockUseKeybinding = require('app/lib/useKeybinding').default;

// ─── Helpers ─────────────────────────────────────────────────────────
const minutesAgo = (m: number) =>
    new Date(Date.now() - m * 60 * 1000).toISOString();

const note = (
    id: string,
    type: string,
    status = 'unread',
    message = `${type} ${id}`,
) => ({ id, type, status, message, timestamp: minutesAgo(5) });

const setList = (list: any[]) =>
    act(() => {
        mockStore.dispatch(setNotifications(list));
    });

const renderBell = () =>
    render(
        <Provider store={mockStore}>
            <NotificationsArea />
        </Provider>,
    );

const bell = () => screen.getByRole('button', { name: /^Notifications/ });
const openList = () => fireEvent.click(bell());
const messages = () =>
    [
        ...screen
            .getByTestId('popover')
            .querySelectorAll('.py-2 > div > div:first-child'),
    ].map((d) => d.textContent);

beforeEach(() => {
    jest.clearAllMocks();
    mockShuttleEvents = null;
    setList([]);
});

//----------------------------------//
// ─── Bell and badge ──────────────//
//----------------------------------//

describe('bell and badge', () => {
    it('shows the bell with no badge when there is nothing unread', () => {
        renderBell();

        expect(bell()).toHaveAccessibleName('Notifications');
        expect(screen.queryByText('1')).toBeNull();
    });

    it('counts unread errors in the badge and the label', () => {
        setList([
            note('1', 'error'),
            note('2', 'error'),
            note('3', 'info'), // not an error
            note('4', 'error', 'read'), // already read
        ]);
        renderBell();

        expect(screen.getByText('2')).toBeInTheDocument();
        expect(bell()).toHaveAccessibleName('Notifications, 2 unread');
    });

    it('opening the list marks everything read and hides the badge', () => {
        setList([note('1', 'error')]);
        renderBell();

        openList();

        expect(screen.getByTestId('popover')).toBeInTheDocument();
        expect(screen.queryByText('1')).toBeNull();
        expect(
            mockStore
                .getState()
                .preferences.notifications.map((n: any) => n.status),
        ).toEqual(['Read']);
    });

    it('clicking the bell again closes the list', () => {
        renderBell();

        openList();
        openList();

        expect(screen.queryByTestId('popover')).toBeNull();
    });
});

//----------------------------------//
// ─── List and tabs ───────────────//
//----------------------------------//

describe('notification list', () => {
    it('says "No notifications" when empty', () => {
        renderBell();
        openList();

        expect(screen.getByText('Notifications')).toBeInTheDocument();
        expect(screen.getByText('No notifications')).toBeInTheDocument();
    });

    it('shows the four tabs, "All" first', () => {
        renderBell();
        openList();

        expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
            'All',
            'Errors',
            'Info',
            'Success',
        ]);
        expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
    });

    it('shows every notification, newest first', () => {
        setList([
            note('1', 'info', 'unread', 'first'),
            note('2', 'error', 'unread', 'second'),
            note('3', 'success', 'unread', 'third'),
        ]);
        renderBell();
        openList();

        expect(messages()).toEqual(['third', 'second', 'first']);
    });

    it.each([
        ['Errors', 'error 1'],
        ['Info', 'info 2'],
        ['Success', 'success 3'],
    ])('the %s tab shows only "%s"', (tab, message) => {
        setList([note('1', 'error'), note('2', 'info'), note('3', 'success')]);
        renderBell();
        openList();

        fireEvent.click(screen.getByRole('tab', { name: tab }));

        expect(messages()).toEqual([message]);
    });

    it('a tab with no matches says "No notifications"', () => {
        setList([note('1', 'info')]);
        renderBell();
        openList();

        fireEvent.click(screen.getByRole('tab', { name: 'Errors' }));

        expect(screen.getByText('No notifications')).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── Clear all ───────────────────//
//----------------------------------//

describe('clear all', () => {
    const binButton = () =>
        screen.getByRole('button', { name: 'Clear all notifications' });

    it('empties the list', () => {
        setList([note('1', 'info'), note('2', 'error')]);
        renderBell();
        openList();

        fireEvent.click(binButton());

        expect(mockStore.getState().preferences.notifications).toEqual([]);
        expect(screen.getByText('No notifications')).toBeInTheDocument();
    });

    it('is turned off when the list is empty', () => {
        renderBell();
        openList();

        expect(binButton()).toBeDisabled();
    });
});

//----------------------------------//
// ─── Shortcut ────────────────────//
//----------------------------------//

describe('"Display Notifications" shortcut', () => {
    it('is registered for keyboard and gamepad', () => {
        renderBell();

        expect(mockShuttleEvents.DISPLAY_NOTIFICATIONS).toMatchObject({
            title: 'Display Notifications',
            cmd: 'DISPLAY_NOTIFICATIONS',
            isActive: true,
        });
        expect(mockUseKeybinding).toHaveBeenCalledWith(mockShuttleEvents);
    });

    it('opens and closes the list', () => {
        renderBell();

        act(() => mockShuttleEvents.DISPLAY_NOTIFICATIONS.callback());
        expect(screen.getByTestId('popover')).toBeInTheDocument();

        act(() => mockShuttleEvents.DISPLAY_NOTIFICATIONS.callback());
        expect(screen.queryByTestId('popover')).toBeNull();
    });
});

//----------------------------------//
// ─── NotificationItem ────────────//
//----------------------------------//

describe('NotificationItem', () => {
    it.each([
        ['success', 'bg-green-500'],
        ['error', 'bg-red-500'],
        ['info', 'bg-blue-500'],
        ['warning', 'bg-yellow-500'],
    ])('%s has a %s bar', (type, colour) => {
        const { container } = render(
            <NotificationItem notification={note('1', type) as any} />,
        );
        expect(container.querySelector(`.${colour}`)).not.toBeNull();
    });

    it('shows the message and how long ago', () => {
        render(<NotificationItem notification={note('1', 'info') as any} />);

        expect(screen.getByText('info 1')).toBeInTheDocument();
        expect(screen.getByText('5 minutes ago')).toBeInTheDocument();
    });

    it('also accepts a Date as the time', () => {
        const notification = {
            ...note('1', 'info'),
            timestamp: new Date(Date.now() - 60 * 60 * 1000),
        };
        render(<NotificationItem notification={notification as any} />);

        expect(screen.getByText('about 1 hour ago')).toBeInTheDocument();
    });
});
