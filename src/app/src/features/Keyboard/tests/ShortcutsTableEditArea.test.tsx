/**
 * Tests for the Keyboard Shortcuts table and the edit dialog
 *
 * Feature: Config → Keyboard Shortcuts.
 * - ShortcutsTable: one row per action with its keys, category and an
 *   on/off switch. Rows with a shortcut have Edit + Delete buttons, rows
 *   without one have an Add button. grblHAL-only actions show a *.
 * - EditArea: the "Edit Shortcut" dialog. The user presses keys, the dialog
 *   shows the combo and says whether it is free or already used by another
 *   action. "Update Shortcut" only works when the combo is free.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import EditArea from 'app/features/Keyboard/Keyboard/EditArea';
import ShortcutsTable from 'app/features/Keyboard/ShortcutsTable';
import shuttleEvents from 'app/lib/shuttleEvents';

// Known actions (as registered by the app's widgets)
const events = shuttleEvents.allShuttleControlEvents as Record<string, any>;
const knownEvents = {
    ZERO_X_AXIS: { cmd: 'ZERO_X_AXIS', title: 'Zero X', category: 'Location' },
    START_JOB: { cmd: 'START_JOB', title: 'Start', category: 'Carving' },
    JOG_X_P: { cmd: 'JOG_X_P', title: 'Jog X+', category: 'Jogging' },
    CONTROLLER_COMMAND_VIRTUAL_STOP_TOGGLE: {
        cmd: 'CONTROLLER_COMMAND_VIRTUAL_STOP_TOGGLE',
        title: 'Virtual stop',
        category: 'General',
        payload: { type: 'grblHAL' },
    },
    ODD_CATEGORY: { cmd: 'ODD_CATEGORY', title: 'Odd', category: 'Other' },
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
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    (console.log as jest.Mock).mockRestore();
});

afterAll(() => {
    for (const key of Object.keys(knownEvents)) {
        delete events[key];
    }
});

//----------------------------------//
// ─── ShortcutsTable ──────────────//
//----------------------------------//

describe('ShortcutsTable', () => {
    const renderTable = (dataSet: any[]) => {
        const props = {
            onEdit: jest.fn(),
            onDelete: jest.fn(),
            onShortcutToggle: jest.fn(),
            dataSet,
        };
        const utils = render(<ShortcutsTable {...props} />);
        return { props, ...utils };
    };

    const rowFor = (title: string) =>
        screen.getByText(title).closest('tr') as HTMLElement;

    it('shows the column headings', () => {
        renderTable([]);
        for (const heading of ['Action', 'Shortcut', 'Category', 'Active']) {
            expect(
                screen.getByRole('columnheader', { name: heading }),
            ).toBeInTheDocument();
        }
    });

    it('shows one row per shortcut with its title and category', () => {
        renderTable([
            shortcut('ZERO_X_AXIS', { keys: 'shift+x' }),
            shortcut('START_JOB', { keys: '~' }),
        ]);

        expect(screen.getAllByRole('row')).toHaveLength(3);
        expect(rowFor('Zero X-axis')).toHaveTextContent('Location');
        expect(rowFor('Start job')).toHaveTextContent('Carving');
    });

    it('shows the keys of a shortcut as separate boxes', () => {
        renderTable([shortcut('ZERO_X_AXIS', { keys: 'ctrl+shift+x' })]);

        const keys = [...rowFor('Zero X-axis').querySelectorAll('kbd')].map(
            (k) => k.textContent,
        );
        expect(keys).toEqual(['ctrl', 'shift', 'x']);
    });

    it('shows the + key on its own', () => {
        renderTable([shortcut('ZERO_X_AXIS', { keys: '+' })]);

        const keys = [...rowFor('Zero X-axis').querySelectorAll('kbd')].map(
            (k) => k.textContent,
        );
        expect(keys).toEqual(['+']);
    });

    it('shows a combo that ends with the + key', () => {
        renderTable([shortcut('ZERO_X_AXIS', { keys: 'shift++' })]);

        const keys = [...rowFor('Zero X-axis').querySelectorAll('kbd')].map(
            (k) => k.textContent,
        );
        expect(keys).toEqual(['shift', '+']);
    });

    it('has Edit and Delete for a shortcut with keys', () => {
        const { props } = renderTable([
            shortcut('ZERO_X_AXIS', { keys: 'shift+x' }),
        ]);

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Edit shortcut for Zero X-axis',
            }),
        );
        expect(props.onEdit).toHaveBeenCalledWith(
            expect.objectContaining({ cmd: 'ZERO_X_AXIS' }),
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Delete shortcut for Zero X-axis',
            }),
        );
        expect(props.onDelete).toHaveBeenCalledWith(
            expect.objectContaining({ cmd: 'ZERO_X_AXIS' }),
        );
        expect(
            screen.queryByRole('button', { name: /Add shortcut/ }),
        ).toBeNull();
    });

    it('has only Add for an action with no shortcut', () => {
        const { props } = renderTable([shortcut('START_JOB')]);

        expect(rowFor('Start job').querySelector('kbd')).toBeNull();
        expect(
            screen.queryByRole('button', { name: /Edit shortcut/ }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: /Delete shortcut/ }),
        ).toBeNull();

        fireEvent.click(
            screen.getByRole('button', { name: 'Add shortcut for Start job' }),
        );
        expect(props.onEdit).toHaveBeenCalledWith(
            expect.objectContaining({ cmd: 'START_JOB' }),
        );
    });

    it('turns a shortcut off with its switch', () => {
        const { props } = renderTable([
            shortcut('ZERO_X_AXIS', { keys: 'shift+x' }),
        ]);
        const toggle = screen.getByRole('switch', {
            name: 'Toggle active status for Zero X-axis',
        });
        expect(toggle).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(toggle);

        expect(props.onShortcutToggle).toHaveBeenCalledWith(
            expect.objectContaining({ cmd: 'ZERO_X_AXIS', isActive: false }),
            false,
        );
    });

    it('turns a disabled shortcut back on', () => {
        const { props } = renderTable([
            shortcut('ZERO_X_AXIS', { keys: 'shift+x', isActive: false }),
        ]);

        fireEvent.click(screen.getByRole('switch'));

        expect(props.onShortcutToggle).toHaveBeenCalledWith(
            expect.objectContaining({ isActive: true }),
            false,
        );
    });

    it('fades the keys of a disabled shortcut', () => {
        renderTable([
            shortcut('ZERO_X_AXIS', { keys: 'shift+x', isActive: false }),
        ]);
        expect(
            rowFor('Zero X-axis').querySelector('.opacity-40'),
        ).not.toBeNull();
    });

    it('marks grblHAL-only actions with *', () => {
        renderTable([shortcut('CONTROLLER_COMMAND_VIRTUAL_STOP_TOGGLE')]);

        const titleCell = rowFor('Feed hold').querySelector('td');
        expect(titleCell?.querySelector('strong')).toHaveTextContent('*');
    });

    it('does not mark normal actions', () => {
        renderTable([shortcut('ZERO_X_AXIS')]);
        expect(rowFor('Zero X-axis').querySelector('strong')).toBeNull();
    });

    it('shows a macro with its own title and category', () => {
        renderTable([
            shortcut('macro-1', {
                keys: 'f5',
                title: 'My Macro',
                category: 'Macros',
            }),
        ]);

        expect(rowFor('My Macro')).toHaveTextContent('Macros');
    });

    it.each([
        ['ZERO_X_AXIS', 'Zero X-axis', 'bg-orange-100'],
        ['START_JOB', 'Start job', 'bg-green-100'],
        ['JOG_X_P', 'Jog X+ (right)', 'bg-red-100'],
    ])('colours the %s category', (cmd, title, colour) => {
        renderTable([shortcut(cmd)]);
        expect(rowFor(title).querySelector(`.${colour}`)).not.toBeNull();
    });

    it('uses grey for an unknown category', () => {
        renderTable([shortcut('ODD_CATEGORY')]);
        const badge = rowFor('Odd').querySelectorAll('td')[2].firstChild;
        expect(badge).toHaveClass('bg-gray-100');
        expect(badge).toHaveTextContent('Other');
    });
});

//----------------------------------//
// ─── EditArea ────────────────────//
//----------------------------------//

describe('EditArea (edit shortcut dialog)', () => {
    const allShortcuts = {
        ZERO_X_AXIS: shortcut('ZERO_X_AXIS', { keys: 'shift+x' }),
        START_JOB: shortcut('START_JOB', { keys: 'ctrl+s' }),
        JOG_X_P: shortcut('JOG_X_P', { keys: 'right', isActive: false }),
        'macro-1': shortcut('macro-1', {
            keys: 'f5',
            title: 'My Macro',
            category: 'Macros',
        }),
    };

    const renderEdit = (current = allShortcuts.ZERO_X_AXIS) => {
        const props = {
            shortcut: current,
            shortcuts: allShortcuts,
            edit: jest.fn(),
            onClose: jest.fn(),
        };
        const utils = render(<EditArea {...props} />);
        return { props, ...utils };
    };

    const press = (key: string, modifiers: Record<string, boolean> = {}) =>
        act(() => {
            fireEvent.keyDown(document, { key, ...modifiers });
        });

    const updateButton = () =>
        screen.getByRole('button', { name: 'Update Shortcut' });

    it('shows the action and its current shortcut', () => {
        renderEdit();

        expect(screen.getByText('Zero X-axis')).toBeInTheDocument();
        const current = screen.getByText('Current Shortcut')
            .parentElement as HTMLElement;
        expect(
            [...current.querySelectorAll('kbd')].map((k) => k.textContent),
        ).toEqual(['shift', 'x']);
    });

    it('shows "None" when the action has no shortcut', () => {
        renderEdit(shortcut('START_JOB', { keys: '' }) as any);
        expect(screen.getByText('None')).toBeInTheDocument();
    });

    it('shows a current shortcut that ends with the + key', () => {
        renderEdit(shortcut('START_JOB', { keys: 'shift++' }) as any);
        const current = screen.getByText('Current Shortcut')
            .parentElement as HTMLElement;
        expect(
            [...current.querySelectorAll('kbd')].map((k) => k.textContent),
        ).toEqual(['shift', '+']);
    });

    it('shows the + key alone as the current shortcut', () => {
        renderEdit(shortcut('START_JOB', { keys: '+' }) as any);
        const current = screen.getByText('Current Shortcut')
            .parentElement as HTMLElement;
        // "+".split('+') gives two empty parts, so nothing is boxed
        expect(current.querySelectorAll('kbd')).toHaveLength(0);
    });

    it('asks for keys and cannot update before any are pressed', () => {
        renderEdit();

        expect(screen.getByText('Press Some Keys...')).toBeInTheDocument();
        expect(updateButton()).toBeDisabled();
    });

    it('says a free combo is available and saves it', () => {
        const { props } = renderEdit();

        press('q', { ctrlKey: true });

        expect(screen.getByText('Shortcut is Available')).toBeInTheDocument();
        expect(screen.getByText('Ctrl')).toBeInTheDocument();
        expect(screen.getByText('Q')).toBeInTheDocument();
        expect(updateButton()).toBeEnabled();

        fireEvent.click(updateButton());

        expect(props.edit).toHaveBeenCalledWith(
            expect.objectContaining({
                cmd: 'ZERO_X_AXIS',
                keys: 'ctrl+q',
                isActive: true,
            }),
        );
    });

    it('builds combos with every modifier', () => {
        const { props } = renderEdit();

        press('k', {
            metaKey: true,
            altKey: true,
            ctrlKey: true,
            shiftKey: true,
        });
        fireEvent.click(updateButton());

        expect(props.edit.mock.calls[0][0].keys).toBe(
            'command+alt+ctrl+shift+k',
        );
        for (const label of ['Command', 'Ctrl', 'Alt', 'Shift', 'K']) {
            expect(screen.getByText(label)).toBeInTheDocument();
        }
    });

    it.each([
        ['ArrowUp', 'up'],
        ['ArrowLeft', 'left'],
        [' ', 'space'],
        ['Escape', 'escape'],
        ['Delete', 'del'],
        ['PageDown', 'pagedown'],
        ['Home', 'home'],
        ['F2', 'f2'],
    ])('names the %j key "%s"', (key, name) => {
        const { props } = renderEdit();

        press(key);
        fireEvent.click(updateButton());

        expect(props.edit.mock.calls[0][0].keys).toBe(name);
    });

    it('leaves Shift out for symbols that already need it', () => {
        const { props } = renderEdit();

        press('!', { shiftKey: true });

        expect(screen.queryByText('Shift')).toBeNull();
        fireEvent.click(updateButton());
        expect(props.edit.mock.calls[0][0].keys).toBe('!');
    });

    it('ignores a modifier pressed on its own', () => {
        renderEdit();

        press('Shift', { shiftKey: true });
        press('Control', { ctrlKey: true });

        expect(screen.getByText('Press Some Keys...')).toBeInTheDocument();
        expect(updateButton()).toBeDisabled();
    });

    it('warns when the combo is used by another action', () => {
        const { props } = renderEdit();

        press('s', { ctrlKey: true });

        expect(
            screen.getByText(
                'This shortcut is already in use by action "Start job"',
            ),
        ).toBeInTheDocument();
        expect(updateButton()).toBeDisabled();
        fireEvent.click(updateButton());
        expect(props.edit).not.toHaveBeenCalled();
    });

    it('names a macro that already uses the combo', () => {
        renderEdit();

        press('F5');

        expect(
            screen.getByText(
                'This shortcut is already in use by action "My Macro"',
            ),
        ).toBeInTheDocument();
    });

    it('allows a combo that only a disabled action uses', () => {
        renderEdit();

        press('ArrowRight');

        expect(screen.getByText('Shortcut is Available')).toBeInTheDocument();
        expect(updateButton()).toBeEnabled();
    });

    it('shows no message when pressing the current shortcut again', () => {
        renderEdit();

        press('X', { shiftKey: true });

        expect(screen.queryByText('Shortcut is Available')).toBeNull();
        expect(screen.queryByText(/already in use/)).toBeNull();
        expect(updateButton()).toBeDisabled();
    });

    it('updates the message as different keys are pressed', () => {
        renderEdit();

        press('s', { ctrlKey: true });
        expect(screen.getByText(/already in use/)).toBeInTheDocument();

        press('q', { ctrlKey: true });
        expect(screen.queryByText(/already in use/)).toBeNull();
        expect(screen.getByText('Shortcut is Available')).toBeInTheDocument();
    });

    it('Cancel closes the dialog', () => {
        const { props } = renderEdit();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(props.onClose).toHaveBeenCalled();
    });

    it('stops listening to keys after closing', () => {
        const { unmount } = renderEdit();
        const removeSpy = jest.spyOn(document, 'removeEventListener');

        unmount();

        expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
        removeSpy.mockRestore();
    });
});
