/**
 * Tests for features/Keyboard/Keyboard (the Keyboard Shortcuts settings page)
 *
 * Feature: Config → Keyboard Shortcuts.
 * - Adds any new actions to the saved shortcuts the first time it opens.
 * - Category tabs filter the list.
 * - Edit / Add opens the "Edit Shortcut" dialog; Delete clears the keys;
 *   the switch turns one shortcut on or off.
 * - Enable All / Disable All.
 * - Import / Export the shortcuts as a .json file, and Print them.
 * - While the page is open, shortcuts are paused so pressing keys to edit
 *   them does not move the machine.
 *
 * The table and the edit dialog have their own tests
 * (ShortcutsTableEditArea.test.tsx), so they are stubs here.
 */

import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import Keyboard from 'app/features/Keyboard/Keyboard';
import shuttleEvents from 'app/lib/shuttleEvents';
import Mousetrap from 'mousetrap';
import pubsub from 'pubsub-js';

// ─── Stubs for the table and the edit dialog ─────────────────────────
let mockTableProps: any = null;
jest.mock('app/features/Keyboard/ShortcutsTable', () => ({
    __esModule: true,
    default: (props: any) => {
        mockTableProps = props;
        return (
            <ul data-testid="table">
                {props.dataSet.map((row: any) => (
                    <li key={row.cmd}>{row.cmd}</li>
                ))}
            </ul>
        );
    },
}));

let mockEditProps: any = null;
jest.mock('app/features/Keyboard/Keyboard/EditArea', () => ({
    __esModule: true,
    default: (props: any) => {
        mockEditProps = props;
        return <div data-testid="edit-area">{props.shortcut?.cmd}</div>;
    },
}));

jest.mock('app/components/shadcn/Dialog', () => ({
    Dialog: ({ children, open, onOpenChange }: any) =>
        open ? (
            <div role="dialog">
                <button type="button" onClick={() => onOpenChange(false)}>
                    close-dialog
                </button>
                {children}
            </div>
        ) : null,
    DialogContent: ({ children }: any) => <div>{children}</div>,
    DialogHeader: ({ children }: any) => <div>{children}</div>,
    DialogTitle: ({ children }: any) => <h2>{children}</h2>,
    DialogDescription: ({ children }: any) => <p>{children}</p>,
}));

jest.mock('app/components/shadcn/Tabs', () => {
    let onValueChange: (value: string) => void = () => {};
    return {
        Tabs: ({ children, onValueChange: change }: any) => {
            onValueChange = change;
            return <div>{children}</div>;
        },
        TabsList: ({ children }: any) => <div>{children}</div>,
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

// ─── App services ────────────────────────────────────────────────────
jest.mock('app/store', () => {
    const values: Record<string, any> = {};
    return {
        __esModule: true,
        mockStoreValues: values,
        default: {
            get: (key: string, fallback?: unknown) =>
                key in values ? values[key] : fallback,
            replace: jest.fn((key: string, value: unknown) => {
                values[key] = value;
            }),
        },
    };
});
const storeModule = require('app/store');
const mockStoreValues: Record<string, any> = storeModule.mockStoreValues;
const mockStore = storeModule.default;

jest.mock('app/lib/combokeys', () => ({
    __esModule: true,
    default: { reload: jest.fn(), on: jest.fn() },
}));
const mockCombokeys = require('app/lib/combokeys').default;

jest.mock('app/lib/toaster', () => ({
    toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
const { toast: mockToast } = require('app/lib/toaster');

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    ...jest.requireActual('react-redux'),
    useDispatch: () => mockDispatch,
}));

jest.mock('app/store/redux/slices/preferences.slice', () => ({
    holdShortcuts: () => ({ type: 'holdShortcuts' }),
    unholdShortcuts: () => ({ type: 'unholdShortcuts' }),
}));

// ─── Known actions ───────────────────────────────────────────────────
const events = shuttleEvents.allShuttleControlEvents as Record<string, any>;
const knownEvents = {
    ZERO_X_AXIS: {
        cmd: 'ZERO_X_AXIS',
        title: 'Zero X',
        category: 'Location',
        keys: 'shift+x',
    },
    START_JOB: {
        cmd: 'START_JOB',
        title: 'Start',
        category: 'Carving',
        keys: '~',
    },
    JOG_X_P: { cmd: 'JOG_X_P', title: 'Jog X+', category: 'Jogging' },
    STOP_CONT_JOG: { cmd: 'STOP_CONT_JOG', title: 'Stop', category: 'Jogging' },
};

const savedShortcuts = () => ({
    ZERO_X_AXIS: {
        cmd: 'ZERO_X_AXIS',
        keys: 'shift+x',
        isActive: true,
        category: 'Location',
    },
    START_JOB: {
        cmd: 'START_JOB',
        keys: '~',
        isActive: true,
        category: 'Carving',
    },
    JOG_X_P: {
        cmd: 'JOG_X_P',
        keys: 'right',
        isActive: true,
        category: 'Jogging',
    },
    'macro-1': {
        cmd: 'macro-1',
        keys: 'f5',
        isActive: true,
        category: 'Macros',
        title: 'My Macro',
    },
});

const listed = () => mockTableProps.dataSet.map((row: any) => row.cmd);
const saved = () => mockStoreValues.commandKeys;

const originalStopCallback = Mousetrap.prototype.stopCallback;

beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    for (const key of Object.keys(events)) {
        if (key !== 'MACRO') delete events[key];
    }
    Object.assign(events, knownEvents);
    mockStoreValues.commandKeys = savedShortcuts();
    mockTableProps = null;
    mockEditProps = null;
    Mousetrap.prototype.stopCallback = originalStopCallback;
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    pubsub.clearAllSubscriptions();
    (console.error as jest.Mock).mockRestore();
});

afterAll(() => {
    for (const key of Object.keys(knownEvents)) {
        delete events[key];
    }
});

const button = (name: string) => screen.getByRole('button', { name });

//----------------------------------//
// ─── Opening the page ────────────//
//----------------------------------//

describe('Keyboard settings — opening', () => {
    it('lists the saved shortcuts (sorted by category)', () => {
        render(<Keyboard />);
        expect(listed()).toEqual([
            'START_JOB',
            'JOG_X_P',
            'ZERO_X_AXIS',
            'macro-1',
        ]);
    });

    it('pauses shortcuts while the page is open', () => {
        render(<Keyboard />);

        expect(mockDispatch).toHaveBeenCalledWith({ type: 'holdShortcuts' });
        expect(mockCombokeys.reload).toHaveBeenCalled();
    });

    it('turns shortcuts back on when the page closes', () => {
        const published: string[] = [];
        pubsub.subscribe('addshortcutsListener', (msg: string) =>
            published.push(msg),
        );
        const { unmount } = render(<Keyboard />);
        mockCombokeys.reload.mockClear();

        unmount();

        expect(mockDispatch).toHaveBeenCalledWith({ type: 'unholdShortcuts' });
        expect(mockCombokeys.reload).toHaveBeenCalled();
    });

    it('adds actions that are missing from the saved shortcuts', () => {
        delete mockStoreValues.commandKeys.JOG_X_P;
        render(<Keyboard />);

        expect(mockStore.replace).toHaveBeenCalled();
        expect(saved().JOG_X_P).toMatchObject({
            cmd: 'JOG_X_P',
            keys: '',
            isActive: true,
            category: 'Jogging',
            preventDefault: false,
        });
        // STOP_CONT_JOG and MACRO are never added
        expect(saved().STOP_CONT_JOG).toBeUndefined();
        expect(saved().MACRO).toBeUndefined();
        expect(listed()).toContain('JOG_X_P');
    });

    it('keeps the default keys of a newly added action', () => {
        mockStoreValues.commandKeys = {};
        render(<Keyboard />);
        expect(saved().ZERO_X_AXIS.keys).toBe('shift+x');
    });

    it('does not rewrite the saved shortcuts when nothing is missing', () => {
        render(<Keyboard />);
        expect(mockStore.replace).not.toHaveBeenCalled();
    });

    it('copes with no saved shortcuts', () => {
        delete mockStoreValues.commandKeys;
        render(<Keyboard />);
        expect(listed()).toEqual(['START_JOB', 'JOG_X_P', 'ZERO_X_AXIS']);
    });
});

//----------------------------------//
// ─── Category filter ─────────────//
//----------------------------------//

describe('Keyboard settings — category filter', () => {
    it('shows only the chosen category', () => {
        render(<Keyboard />);

        fireEvent.click(screen.getByRole('tab', { name: 'Jogging' }));
        expect(listed()).toEqual(['JOG_X_P']);

        fireEvent.click(screen.getByRole('tab', { name: 'Macros' }));
        expect(listed()).toEqual(['macro-1']);
    });

    it('shows everything again with All', () => {
        render(<Keyboard />);
        fireEvent.click(screen.getByRole('tab', { name: 'Jogging' }));

        fireEvent.click(screen.getByRole('tab', { name: 'All' }));

        expect(listed()).toHaveLength(4);
    });

    it('keeps the filter after a change', () => {
        render(<Keyboard />);
        fireEvent.click(screen.getByRole('tab', { name: 'Jogging' }));

        act(() => mockTableProps.onDelete({ cmd: 'JOG_X_P' }));

        expect(listed()).toEqual(['JOG_X_P']);
    });
});

//----------------------------------//
// ─── Edit / delete / toggle ──────//
//----------------------------------//

describe('Keyboard settings — changing one shortcut', () => {
    it('Delete clears the keys and says so', () => {
        render(<Keyboard />);

        act(() => mockTableProps.onDelete({ cmd: 'ZERO_X_AXIS' }));

        expect(saved().ZERO_X_AXIS.keys).toBe('');
        expect(saved().ZERO_X_AXIS.isActive).toBe(true);
        expect(mockToast.info).toHaveBeenCalledWith('Shortcut Cleared', {
            duration: 3000,
            position: 'bottom-right',
        });
    });

    it('tells other parts of the app when shortcuts change', () => {
        jest.useFakeTimers();
        const published: string[] = [];
        pubsub.subscribe('keybindingsUpdated', (msg: string) =>
            published.push(msg),
        );
        render(<Keyboard />);

        act(() => mockTableProps.onDelete({ cmd: 'ZERO_X_AXIS' }));
        act(() => {
            jest.runOnlyPendingTimers();
        });

        expect(published).toContain('keybindingsUpdated');
        jest.useRealTimers();
    });

    it('the switch turns a shortcut off without a message', () => {
        render(<Keyboard />);

        act(() =>
            mockTableProps.onShortcutToggle(
                { ...savedShortcuts().START_JOB, isActive: false },
                false,
            ),
        );

        expect(saved().START_JOB.isActive).toBe(false);
        expect(mockToast.info).not.toHaveBeenCalled();
    });

    it('the switch can also show the "updated" message', () => {
        render(<Keyboard />);

        act(() =>
            mockTableProps.onShortcutToggle(
                { ...savedShortcuts().START_JOB, isActive: false },
                true,
            ),
        );

        expect(mockToast.info).toHaveBeenCalledWith(
            'Shortcut Updated',
            expect.any(Object),
        );
    });

    describe('edit dialog', () => {
        it('opens for the chosen shortcut', () => {
            render(<Keyboard />);

            act(() => mockTableProps.onEdit({ cmd: 'ZERO_X_AXIS' }));

            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText('Edit Shortcut')).toBeInTheDocument();
            expect(mockEditProps.shortcut.cmd).toBe('ZERO_X_AXIS');
            expect(mockEditProps.shortcuts).toEqual(saved());
        });

        it('opens for a macro by its id', () => {
            render(<Keyboard />);

            act(() => mockTableProps.onEdit({ id: 'macro-1' }));

            expect(mockEditProps.shortcut.cmd).toBe('macro-1');
        });

        it('pauses all other shortcuts while open', () => {
            render(<Keyboard />);

            act(() => mockTableProps.onEdit({ cmd: 'ZERO_X_AXIS' }));

            expect(Mousetrap.prototype.stopCallback(null, null, null)).toBe(
                true,
            );
        });

        it('saves the new keys, closes, and says so', () => {
            render(<Keyboard />);
            act(() => mockTableProps.onEdit({ cmd: 'ZERO_X_AXIS' }));

            act(() =>
                mockEditProps.edit({
                    ...savedShortcuts().ZERO_X_AXIS,
                    keys: 'ctrl+q',
                }),
            );

            expect(saved().ZERO_X_AXIS.keys).toBe('ctrl+q');
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(mockToast.info).toHaveBeenCalledWith(
                'Shortcut Updated',
                expect.any(Object),
            );
            expect(Mousetrap.prototype.stopCallback).toBe(originalStopCallback);
        });

        it('Cancel closes without saving', () => {
            render(<Keyboard />);
            act(() => mockTableProps.onEdit({ cmd: 'ZERO_X_AXIS' }));

            act(() => mockEditProps.onClose());

            expect(screen.queryByRole('dialog')).toBeNull();
            expect(mockStore.replace).not.toHaveBeenCalled();
            expect(Mousetrap.prototype.stopCallback).toBe(originalStopCallback);
        });

        it('closing the dialog itself also cancels', () => {
            render(<Keyboard />);
            act(() => mockTableProps.onEdit({ cmd: 'ZERO_X_AXIS' }));

            fireEvent.click(button('close-dialog'));

            expect(screen.queryByRole('dialog')).toBeNull();
        });
    });

    // BUG: the message is meant to show at most once every 5 seconds, but a
    // new throttle is made on every render, so quick changes each show it.
    it('shows the message again for quick changes (throttle bug)', () => {
        jest.useFakeTimers();
        render(<Keyboard />);

        act(() => mockTableProps.onDelete({ cmd: 'ZERO_X_AXIS' }));
        act(() => mockTableProps.onDelete({ cmd: 'START_JOB' }));

        // expected 1 if the 5 second throttle worked
        expect(mockToast.info).toHaveBeenCalledTimes(2);
        jest.useRealTimers();
    });

    it('applies shortcuts sent from elsewhere in the app', () => {
        render(<Keyboard />);
        const updated = { ...savedShortcuts() };
        updated.START_JOB = { ...updated.START_JOB, keys: 'f8' };

        act(() => {
            pubsub.publishSync('keybindingsUpdated', updated);
        });

        expect(saved().START_JOB.keys).toBe('f8');
    });

    it('ignores the update message when it has no shortcuts', () => {
        render(<Keyboard />);
        act(() => {
            pubsub.publishSync('keybindingsUpdated');
        });
        expect(mockStore.replace).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── Enable / disable all ────────//
//----------------------------------//

describe('Keyboard settings — enable / disable all', () => {
    it('Enable All is off when everything is already on', () => {
        render(<Keyboard />);
        expect(button('Enable All')).toBeDisabled();
        expect(button('Disable All')).toBeEnabled();
    });

    it('Disable All turns every shortcut off', () => {
        render(<Keyboard />);

        fireEvent.click(button('Disable All'));

        expect(
            Object.values(saved()).every((s: any) => s.isActive === false),
        ).toBe(true);
        expect(button('Disable All')).toBeDisabled();
        expect(button('Enable All')).toBeEnabled();
        expect(mockToast.info).not.toHaveBeenCalled();
    });

    it('Enable All turns every shortcut back on', () => {
        render(<Keyboard />);
        fireEvent.click(button('Disable All'));

        fireEvent.click(button('Enable All'));

        expect(
            Object.values(saved()).every((s: any) => s.isActive === true),
        ).toBe(true);
    });

    it('both buttons work when some are on and some off', () => {
        mockStoreValues.commandKeys.START_JOB.isActive = false;
        render(<Keyboard />);

        expect(button('Enable All')).toBeEnabled();
        expect(button('Disable All')).toBeEnabled();
    });
});

//----------------------------------//
// ─── Export ──────────────────────//
//----------------------------------//

describe('Keyboard settings — export', () => {
    let clickSpy: jest.SpyInstance;
    let downloaded: { name: string; href: string } | null;
    let blobs: Blob[];

    beforeEach(() => {
        downloaded = null;
        blobs = [];
        (URL as any).createObjectURL = jest.fn((blob: Blob) => {
            blobs.push(blob);
            return 'blob:shortcuts';
        });
        (URL as any).revokeObjectURL = jest.fn();
        clickSpy = jest
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(function (this: HTMLAnchorElement) {
                downloaded = { name: this.download, href: this.href };
            });
    });

    afterEach(() => {
        clickSpy.mockRestore();
    });

    it('downloads the shortcuts as a dated .json file', async () => {
        render(<Keyboard />);

        fireEvent.click(button('Export'));

        expect(downloaded?.name).toMatch(
            /^gsender-shortcuts-\d{4}-\d{2}-\d{2}\.json$/,
        );
        expect(downloaded?.href).toBe('blob:shortcuts');
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:shortcuts');
        expect(mockToast.success).toHaveBeenCalledWith(
            'Shortcuts exported successfully!',
            expect.any(Object),
        );

        const text = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.readAsText(blobs[0]);
        });
        const data = JSON.parse(text);
        expect(data.version).toBe('1.0');
        expect(data.shortcuts).toEqual(savedShortcuts());
        expect(typeof data.exportDate).toBe('string');
    });

    it('shows an error when the export fails', () => {
        (URL as any).createObjectURL = jest.fn(() => {
            throw new Error('no blob');
        });
        render(<Keyboard />);

        fireEvent.click(button('Export'));

        expect(mockToast.error).toHaveBeenCalledWith(
            'Failed to export shortcuts.',
            expect.any(Object),
        );
    });
});

//----------------------------------//
// ─── Import ──────────────────────//
//----------------------------------//

describe('Keyboard settings — import', () => {
    let clickSpy: jest.SpyInstance;
    let picker: HTMLInputElement | null;

    beforeEach(() => {
        picker = null;
        clickSpy = jest
            .spyOn(HTMLInputElement.prototype, 'click')
            .mockImplementation(function (this: HTMLInputElement) {
                picker = this;
            });
    });

    afterEach(() => {
        clickSpy.mockRestore();
    });

    const chooseFile = (content: string | null) => {
        const files = content === null ? [] : [new File([content], 's.json')];
        act(() => {
            picker!.onchange!({ target: { files } } as any);
        });
    };

    it('opens a file picker for .json files', () => {
        render(<Keyboard />);

        fireEvent.click(button('Import'));

        expect(picker?.type).toBe('file');
        expect(picker?.accept).toBe('application/json,.json');
    });

    it('merges the imported shortcuts into the current ones', async () => {
        render(<Keyboard />);
        fireEvent.click(button('Import'));

        chooseFile(
            JSON.stringify({
                version: '1.0',
                shortcuts: {
                    START_JOB: { keys: 'f9' },
                    ZERO_X_AXIS: { isActive: false },
                    UNKNOWN_ACTION: { cmd: 'UNKNOWN_ACTION', keys: 'f1' },
                },
            }),
        );

        await waitFor(() =>
            expect(mockToast.success).toHaveBeenCalledWith(
                'Shortcuts imported successfully!',
                expect.any(Object),
            ),
        );
        expect(saved().START_JOB).toMatchObject({
            cmd: 'START_JOB',
            keys: 'f9',
            isActive: true,
        });
        expect(saved().ZERO_X_AXIS.isActive).toBe(false);
        // actions the app does not know about are skipped
        expect(saved().UNKNOWN_ACTION).toBeUndefined();
    });

    it('rejects a file without shortcuts', async () => {
        render(<Keyboard />);
        fireEvent.click(button('Import'));

        chooseFile(JSON.stringify({ version: '1.0' }));

        await waitFor(() =>
            expect(mockToast.error).toHaveBeenCalledWith(
                'Failed to import shortcuts. Please check the file format.',
                expect.any(Object),
            ),
        );
        expect(mockStore.replace).not.toHaveBeenCalled();
    });

    it('rejects a file that is not JSON', async () => {
        render(<Keyboard />);
        fireEvent.click(button('Import'));

        chooseFile('this is not json');

        await waitFor(() => expect(mockToast.error).toHaveBeenCalled());
        expect(mockStore.replace).not.toHaveBeenCalled();
    });

    it('does nothing when no file is chosen', () => {
        render(<Keyboard />);
        fireEvent.click(button('Import'));

        chooseFile(null);

        expect(mockToast.success).not.toHaveBeenCalled();
        expect(mockToast.error).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── Print ───────────────────────//
//----------------------------------//

describe('Keyboard settings — print', () => {
    const printFrame = () =>
        document.getElementById('print-shortcuts-frame') as HTMLIFrameElement;

    afterEach(() => {
        printFrame()?.remove();
    });

    it('builds a print page of active shortcuts grouped by category', () => {
        mockStoreValues.commandKeys.JOG_X_P.isActive = false;
        mockStoreValues.commandKeys.START_JOB.keys = '';
        render(<Keyboard />);

        fireEvent.click(button('Print'));

        const page = printFrame().contentDocument!.body.innerHTML;
        expect(page).toContain('gSender Keyboard Shortcuts');
        expect(page).toContain('Location');
        expect(page).toContain('Zero X-axis');
        expect(page).toContain('Shift + X');
        expect(page).toContain('Macros');
        expect(page).toContain('My Macro');
        expect(page).toContain('F5');
        // disabled, or no keys
        expect(page).not.toContain('Jog X+');
        expect(page).not.toContain('Start job');
    });

    it('colours each category heading', () => {
        render(<Keyboard />);
        fireEvent.click(button('Print'));

        const doc = printFrame().contentDocument!;
        expect(
            doc.querySelector('.category-header.bg-gray-100'),
        ).not.toBeNull();
        expect(
            doc.querySelector('.category-header.bg-purple-100'),
        ).not.toBeNull();
        expect(
            doc.querySelector('.category-header.bg-green-100'),
        ).not.toBeNull();
    });

    it('opens the print window once the page has loaded', () => {
        render(<Keyboard />);
        fireEvent.click(button('Print'));
        const frame = printFrame();
        const print = jest.fn();
        const focus = jest.fn();
        Object.defineProperty(frame, 'contentWindow', {
            value: { print, focus },
        });

        (frame.onload as () => void)();

        expect(focus).toHaveBeenCalled();
        expect(print).toHaveBeenCalled();
    });

    it('replaces an earlier print page', () => {
        render(<Keyboard />);

        fireEvent.click(button('Print'));
        fireEvent.click(button('Print'));

        expect(
            document.querySelectorAll('#print-shortcuts-frame'),
        ).toHaveLength(1);
    });

    it('shows an error when the print page cannot be made', () => {
        const originalCreate = document.createElement.bind(document);
        const createSpy = jest
            .spyOn(document, 'createElement')
            .mockImplementation((tag: string) => {
                const element = originalCreate(tag);
                if (tag === 'iframe') {
                    Object.defineProperty(element, 'contentWindow', {
                        value: null,
                    });
                }
                return element;
            });
        render(<Keyboard />);

        fireEvent.click(button('Print'));

        expect(mockToast.error).toHaveBeenCalledWith(
            'Unable to create print document.',
            expect.any(Object),
        );
        createSpy.mockRestore();
    });

    it('shows an error when printing fails', () => {
        render(<Keyboard />);
        // render first, then make adding the print frame fail
        const appendSpy = jest
            .spyOn(document.body, 'appendChild')
            .mockImplementation(() => {
                throw new Error('blocked');
            });

        fireEvent.click(button('Print'));

        expect(mockToast.error).toHaveBeenCalledWith(
            'Failed to print shortcuts.',
            expect.any(Object),
        );
        appendSpy.mockRestore();
    });
});
