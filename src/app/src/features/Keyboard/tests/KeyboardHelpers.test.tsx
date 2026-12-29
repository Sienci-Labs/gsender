/**
 * Tests for the Keyboard Shortcuts settings — helpers and small parts
 *
 * Feature: Config → Keyboard Shortcuts lists every action that can have a
 * keyboard shortcut, lets the user filter by category, and can print them.
 * - generateList (utils): which shortcuts are shown and in what order.
 * - formatShortcut / shouldHideShiftForKey (helpers): how keys are shown.
 * - getShortcutTitle / getCategoryLabel (shortcutLabels): display names.
 * - CategoryFilter: the category tabs.
 * - index (Shortcuts): only shows the page once shortcuts are loaded.
 *
 * Not tested: ShortcutTable.jsx and printableShortcuts.tsx are not used by
 * the app (only referenced in commented-out code).
 */

import { fireEvent, render, screen } from '@testing-library/react';
import CategoryFilter from 'app/features/Keyboard/CategoryFilter';
import {
    formatShortcut,
    shouldHideShiftForKey,
} from 'app/features/Keyboard/helpers';
import Shortcuts from 'app/features/Keyboard';
import {
    getCategoryLabel,
    getShortcutTitle,
} from 'app/features/Keyboard/shortcutLabels';
import { AVAILABILITY_TYPES, generateList } from 'app/features/Keyboard/utils';
import shuttleEvents from 'app/lib/shuttleEvents';

// The page itself is tested in KeyboardSettings.test.tsx
jest.mock('app/features/Keyboard/Keyboard', () => ({
    __esModule: true,
    default: () => <div data-testid="keyboard-settings" />,
}));

let mockShortcutsState = { isFinished: false };
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector({ shortcuts: mockShortcutsState }),
}));

// Simple stand-in for the Radix tabs
jest.mock('app/components/shadcn/Tabs', () => {
    let onValueChange: (value: string) => void = () => {};
    return {
        Tabs: ({ children, value, onValueChange: change }: any) => {
            onValueChange = change;
            return <div data-value={value}>{children}</div>;
        },
        TabsList: ({ children }: any) => <div role="tablist">{children}</div>,
        TabsTrigger: ({ children, value }: any) => (
            <button
                type="button"
                role="tab"
                onClick={() => onValueChange(value)}
            >
                {children}
            </button>
        ),
    };
});

// Known actions (as registered by the app's widgets)
const events = shuttleEvents.allShuttleControlEvents as Record<string, any>;
const knownEvents = {
    ZERO_X_AXIS: { cmd: 'ZERO_X_AXIS', title: 'Zero X', category: 'Location' },
    START_JOB: { cmd: 'START_JOB', title: 'Start', category: 'Carving' },
    JOG_X_P: { cmd: 'JOG_X_P', title: 'Jog X+', category: 'Jogging' },
    STOP_CONT_JOG: { cmd: 'STOP_CONT_JOG', title: 'Stop', category: 'Jogging' },
    NO_CATEGORY: { cmd: 'NO_CATEGORY', title: 'No category' },
};

const shortcut = (cmd: string, extra: Record<string, any> = {}) => ({
    cmd,
    keys: '',
    isActive: true,
    ...extra,
});

beforeEach(() => {
    for (const key of Object.keys(events)) {
        if (key !== 'MACRO') delete events[key];
    }
    Object.assign(events, knownEvents);
    mockShortcutsState = { isFinished: false };
});

afterAll(() => {
    for (const key of Object.keys(knownEvents)) {
        delete events[key];
    }
});

//----------------------------------//
// ─── generateList ────────────────//
//----------------------------------//

describe('generateList (which shortcuts are listed)', () => {
    it('gives an empty list when there are no shortcuts', () => {
        expect(generateList(undefined as any)).toEqual([]);
        expect(generateList({})).toEqual([]);
    });

    it('lists known actions', () => {
        const list = generateList({
            ZERO_X_AXIS: shortcut('ZERO_X_AXIS'),
        } as any);
        expect(list.map((s) => s.cmd)).toEqual(['ZERO_X_AXIS']);
    });

    it('hides STOP_CONT_JOG (it is not a user shortcut)', () => {
        const list = generateList({
            STOP_CONT_JOG: shortcut('STOP_CONT_JOG'),
            JOG_X_P: shortcut('JOG_X_P'),
        } as any);
        expect(list.map((s) => s.cmd)).toEqual(['JOG_X_P']);
    });

    it('hides saved shortcuts for actions that no longer exist', () => {
        const list = generateList({
            OLD_ACTION: shortcut('OLD_ACTION', { category: 'General' }),
        } as any);
        expect(list).toEqual([]);
    });

    it('keeps macro shortcuts', () => {
        const list = generateList({
            'macro-1': shortcut('macro-1', { category: 'Macros' }),
        } as any);
        expect(list.map((s) => s.cmd)).toEqual(['macro-1']);
    });

    it('sorts the list by category name', () => {
        const list = generateList({
            ZERO_X_AXIS: shortcut('ZERO_X_AXIS'), // Location
            'macro-1': shortcut('macro-1', { category: 'Macros' }),
            START_JOB: shortcut('START_JOB'), // Carving
            JOG_X_P: shortcut('JOG_X_P'), // Jogging
        } as any);

        expect(list.map((s) => s.cmd)).toEqual([
            'START_JOB',
            'JOG_X_P',
            'ZERO_X_AXIS',
            'macro-1',
        ]);
    });

    it('treats an action with no category as a macro when sorting', () => {
        const list = generateList({
            NO_CATEGORY: shortcut('NO_CATEGORY'),
            START_JOB: shortcut('START_JOB'),
        } as any);
        expect(list.map((s) => s.cmd)).toEqual(['START_JOB', 'NO_CATEGORY']);
    });

    it('lists the availability types', () => {
        expect(AVAILABILITY_TYPES).toEqual({
            DEFAULT: 'DEFAULT',
            AVAILABLE: 'AVAILABLE',
            UNAVAILABLE: 'UNAVAILABLE',
            IS_THE_SAME: 'IS_THE_SAME',
        });
    });
});

//----------------------------------//
// ─── helpers ─────────────────────//
//----------------------------------//

describe('formatShortcut (how keys are shown)', () => {
    const renderKeys = (keys: string[], isActive?: boolean) =>
        render(<div>{formatShortcut(keys, isActive)}</div>).container;

    it('shows each key in its own box joined by +', () => {
        const container = renderKeys(['ctrl', 'shift', 'x']);

        const boxes = container.querySelectorAll('kbd');
        expect([...boxes].map((k) => k.textContent)).toEqual([
            'ctrl',
            'shift',
            'x',
        ]);
        expect(container.textContent).toBe('ctrl + shift + x');
    });

    it('shows a single key with no +', () => {
        const container = renderKeys(['f1']);
        expect(container.textContent).toBe('f1');
    });

    it('shows nothing for no keys', () => {
        expect(formatShortcut()).toEqual([]);
    });

    it('fades the keys of a disabled shortcut', () => {
        const container = renderKeys(['ctrl', 'x'], false);
        expect(container.querySelectorAll('.opacity-40')).toHaveLength(3);
        expect(container.querySelector('.opacity-100')).toBeNull();
    });

    it('shows active shortcuts at full strength', () => {
        const container = renderKeys(['ctrl', 'x']);
        expect(container.querySelector('.opacity-40')).toBeNull();
    });
});

describe('shouldHideShiftForKey', () => {
    it.each([
        '!',
        '@',
        '#',
        '$',
        '%',
        '^',
        '&',
        '*',
        '(',
        ')',
        '_',
        '+',
        '{',
        '}',
        '|',
        ':',
        '"',
        '<',
        '>',
        '?',
        '~',
    ])('hides Shift for "%s" (Shift is already part of it)', (key) => {
        expect(shouldHideShiftForKey(key)).toBe(true);
    });

    it.each(['a', '1', 'f1', 'up', '-', '='])('keeps Shift for "%s"', (key) => {
        expect(shouldHideShiftForKey(key)).toBe(false);
    });
});

//----------------------------------//
// ─── shortcutLabels ──────────────//
//----------------------------------//

describe('shortcut labels', () => {
    it('gives the display name for a known action', () => {
        expect(getShortcutTitle('ZERO_X_AXIS')).toBe('Zero X-axis');
        expect(getShortcutTitle('START_JOB', 'ignored')).toBe('Start job');
    });

    it('falls back to the given title (e.g. a macro name)', () => {
        expect(getShortcutTitle('macro-1', 'My Macro')).toBe('My Macro');
    });

    it('falls back to the command when there is no title', () => {
        expect(getShortcutTitle('macro-1')).toBe('macro-1');
    });

    it.each([
        ['All', 'All'],
        ['Carving', 'Carving'],
        ['Spindle/Laser', 'Spindle/Laser'],
        ['Macros', 'Macros'],
    ])('gives the label for category %s', (category, label) => {
        expect(getCategoryLabel(category)).toBe(label);
    });

    it('shows an unknown category as it is', () => {
        expect(getCategoryLabel('Something')).toBe('Something');
    });
});

//----------------------------------//
// ─── CategoryFilter ──────────────//
//----------------------------------//

describe('CategoryFilter (category tabs)', () => {
    it('shows a tab for every category', () => {
        render(<CategoryFilter onChange={jest.fn()} filterCategory="All" />);

        const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
        expect(tabs).toEqual([
            'All',
            'Carving',
            'Coolant',
            'General',
            'Jogging',
            'Location',
            'Macros',
            'Overrides',
            'Probing',
            'Spindle/Laser',
            'Toolbar',
            'Visualizer',
        ]);
    });

    it('filters when a tab is clicked', () => {
        const onChange = jest.fn();
        render(<CategoryFilter onChange={onChange} filterCategory="All" />);

        fireEvent.click(screen.getByRole('tab', { name: 'Probing' }));

        expect(onChange).toHaveBeenCalledWith('Probing');
    });

    it('marks the current category', () => {
        const { container } = render(
            <CategoryFilter onChange={jest.fn()} filterCategory="Jogging" />,
        );
        expect(
            container.querySelector('[data-value="Jogging"]'),
        ).not.toBeNull();
    });
});

//----------------------------------//
// ─── Shortcuts page wrapper ──────//
//----------------------------------//

describe('Shortcuts page', () => {
    it('waits until the shortcuts are loaded', () => {
        render(<Shortcuts />);
        expect(screen.queryByTestId('keyboard-settings')).toBeNull();
    });

    it('shows the settings once loaded', () => {
        mockShortcutsState = { isFinished: true };
        render(<Shortcuts />);
        expect(screen.getByTestId('keyboard-settings')).toBeInTheDocument();
    });
});
