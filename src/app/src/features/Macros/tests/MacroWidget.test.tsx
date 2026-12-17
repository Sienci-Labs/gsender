/**
 * Tests for features/Macros/index (the Macros widget) and MacroForm
 *
 * Feature: the Macros widget on the Carve page.
 * - Loads the saved macros when it opens.
 * - Add / Edit a macro in a form (name, G-code, description, variables).
 * - Run a macro (macro:run), Delete a macro (also removes its keyboard and
 *   gamepad shortcut).
 * - Export all macros to a .json file and Import them back.
 * - Macros only run when connected and the machine is Idle or Run.
 *
 * The two macro columns have their own tests (MacroColumns.test.tsx), so
 * they are a stub here that records what the widget passes in.
 */

import { configureStore } from '@reduxjs/toolkit';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import MacroWidget from 'app/features/Macros';
import MacroForm from 'app/features/Macros/MacroForm';
import pubsub from 'pubsub-js';
import { Provider } from 'react-redux';

// ─── The two columns (stub) ──────────────────────────────────────────
let mockMacroProps: any = null;
jest.mock('app/features/Macros/Macro', () => ({
    __esModule: true,
    default: (props: any) => {
        mockMacroProps = props;
        return (
            <ul data-testid="macro-list">
                {props.state.macros.map((m: any) => (
                    <li key={m.id}>{m.name}</li>
                ))}
            </ul>
        );
    },
}));

jest.mock('app/components/shadcn/Dialog', () => ({
    Dialog: ({ children, onOpenChange }: any) => (
        <div role="dialog">
            <button type="button" onClick={() => onOpenChange(false)}>
                close-dialog
            </button>
            {children}
        </div>
    ),
    DialogContent: ({ children }: any) => <div>{children}</div>,
    DialogHeader: ({ children }: any) => <div>{children}</div>,
    DialogTitle: ({ children }: any) => <h2>{children}</h2>,
    DialogDescription: ({ children }: any) => <p>{children}</p>,
    DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

// ─── App services ────────────────────────────────────────────────────
jest.mock('app/api', () => ({
    __esModule: true,
    default: {
        macros: {
            fetch: jest.fn(),
            create: jest.fn(),
            delete: jest.fn(),
            update: jest.fn(),
            bulkUpdate: jest.fn(),
            read: jest.fn(),
        },
    },
}));
const mockApi = require('app/api').default.macros;

jest.mock('app/lib/combokeys', () => ({
    __esModule: true,
    default: { reload: jest.fn() },
}));
const mockCombokeys = require('app/lib/combokeys').default;

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn(), context: { posx: 0 } },
}));
const mockController = require('app/lib/controller').default;

jest.mock('app/lib/log', () => ({
    __esModule: true,
    default: { error: jest.fn(), debug: jest.fn() },
}));
const mockLog = require('app/lib/log').default;

jest.mock('app/lib/toaster', () => ({
    toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
const { toast: mockToast } = require('app/lib/toaster');

jest.mock('app/lib/gamepad', () => ({
    deleteGamepadMacro: jest.fn(),
}));
const { deleteGamepadMacro: mockDeleteGamepadMacro } =
    require('app/lib/gamepad');

jest.mock('posthog-js', () => ({
    __esModule: true,
    default: { capture: jest.fn() },
}));
const mockPosthog = require('posthog-js').default;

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
const mockStoreValues: Record<string, any> =
    require('app/store').mockStoreValues;

// ─── Test data ───────────────────────────────────────────────────────
const macros = () => [
    {
        id: 'm1',
        name: 'Go Home',
        content: 'G0 X0 Y0',
        description: 'Moves to XY0  ',
        column: 'column1',
        rowIndex: 0,
    },
    {
        id: 'm2',
        name: 'Spindle Warmup',
        content: 'M3 S10000',
        description: '',
        column: 'column2',
        rowIndex: 0,
    },
];

const makeState = (overrides: Record<string, any> = {}) => ({
    connection: { isConnected: true },
    controller: {
        type: 'Grbl',
        state: { status: { activeState: 'Idle' } },
        workflow: { state: 'idle' },
        ...overrides,
    },
});

const renderWidget = async (
    state = makeState(),
    props: Record<string, any> = {},
) => {
    if (state.connection.isConnected === undefined) {
        delete (state.connection as any).isConnected;
    }
    const reduxStore = configureStore({ reducer: () => state });
    const utils = render(
        <Provider store={reduxStore}>
            <MacroWidget {...props} />
        </Provider>,
    );
    await waitFor(() => expect(mockApi.fetch).toHaveBeenCalled());
    await act(async () => {});
    return utils;
};

const listed = () => mockMacroProps.state.macros.map((m: any) => m.name);
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockStoreValues.commandKeys = {
        m1: { cmd: 'm1', title: 'Go Home', keys: 'f5', category: 'Macros' },
        m2: {
            cmd: 'm2',
            title: 'Spindle Warmup',
            keys: '',
            category: 'Macros',
        },
        START_JOB: { cmd: 'START_JOB', keys: '~' },
    };
    mockApi.fetch.mockResolvedValue({ data: { records: macros() } });
    mockApi.read.mockImplementation(async (id: string) => ({
        data: macros().find((m) => m.id === id),
    }));
    mockMacroProps = null;
});

afterEach(() => {
    pubsub.clearAllSubscriptions();
});

//----------------------------------//
// ─── Loading ─────────────────────//
//----------------------------------//

describe('Macros widget — loading', () => {
    it('shows the saved macros', async () => {
        await renderWidget();
        expect(listed()).toEqual(['Go Home', 'Spindle Warmup']);
    });

    it('shows nothing when loading fails', async () => {
        mockApi.fetch.mockRejectedValue(new Error('offline'));
        await renderWidget();
        expect(listed()).toEqual([]);
    });

    it('is taller in remote mode', async () => {
        const { container } = await renderWidget(makeState(), {
            isRemote: true,
        });
        expect(container.firstChild).toHaveClass('h-48');
    });

    it('fills its space normally', async () => {
        const { container } = await renderWidget();
        expect(container.firstChild).toHaveClass('h-full');
    });
});

//----------------------------------//
// ─── When macros can run ─────────//
//----------------------------------//

describe('Macros widget — when macros can run', () => {
    it.each([
        ['Idle', true],
        ['Run', true],
        ['Hold', false],
        ['Alarm', false],
        ['Jog', false],
    ])('machine %s → can run: %s', async (activeState, allowed) => {
        await renderWidget(makeState({ state: { status: { activeState } } }));
        expect(mockMacroProps.state.canClick).toBe(allowed);
    });

    it.each(['Grbl', 'grblHAL', 'Marlin', 'Smoothie', 'TinyG'])(
        'works with %s',
        async (type) => {
            await renderWidget(makeState({ type }));
            expect(mockMacroProps.state.canClick).toBe(true);
        },
    );

    it('cannot run with an unknown controller', async () => {
        await renderWidget(makeState({ type: 'Other' }));
        expect(mockMacroProps.state.canClick).toBe(false);
    });

    it('cannot run while a job is running', async () => {
        await renderWidget(makeState({ workflow: { state: 'running' } }));
        expect(mockMacroProps.state.canClick).toBe(false);
    });

    it('cannot run when not connected', async () => {
        const state = makeState();
        state.connection.isConnected = false;
        await renderWidget(state);
        expect(mockMacroProps.state.canClick).toBe(false);
    });
});

//----------------------------------//
// ─── Running ─────────────────────//
//----------------------------------//

describe('Macros widget — running a macro', () => {
    it('sends macro:run with the macro id', async () => {
        const runs: string[] = [];
        pubsub.subscribe('macro:run', (msg: string) => runs.push(msg));
        await renderWidget();

        act(() => mockMacroProps.actions.runMacro('m1', { name: 'Go Home' }));

        expect(mockController.command).toHaveBeenCalledWith(
            'macro:run',
            'm1',
            mockController.context,
            expect.any(Function),
        );
        expect(mockPosthog.capture).toHaveBeenCalledWith('macro:run', {
            name: 'Go Home',
        });
        await waitFor(() => expect(runs).toContain('macro:run'));
    });

    it('logs an error when the macro fails to run', async () => {
        await renderWidget();
        act(() => mockMacroProps.actions.runMacro('m1', { name: 'Go Home' }));

        const callback = mockController.command.mock.calls[0][3];
        callback(new Error('busy'));

        expect(mockLog.error).toHaveBeenCalledWith(
            'Failed to run the macro: id=m1, name="Go Home"',
        );
    });

    it('logs nothing when the macro runs fine', async () => {
        await renderWidget();
        act(() => mockMacroProps.actions.runMacro('m1', { name: 'Go Home' }));

        mockController.command.mock.calls[0][3](null, {});

        expect(mockLog.error).not.toHaveBeenCalled();
    });

    it('can load a macro', async () => {
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.loadMacro('m2');
        });

        expect(mockController.command).toHaveBeenCalledWith(
            'macro:load',
            'm2',
            mockController.context,
            expect.any(Function),
        );
        const callback = mockController.command.mock.calls[0][3];
        callback(null, { ok: true });
        expect(mockLog.debug).toHaveBeenCalledWith({ ok: true });
        callback(new Error('no'));
        expect(mockLog.error).toHaveBeenCalledWith(
            'Failed to load the macro: id=m2, name="Spindle Warmup"',
        );
    });

    it('ignores a macro that cannot be read for loading', async () => {
        mockApi.read.mockRejectedValue(new Error('gone'));
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.loadMacro('m9');
        });

        expect(mockController.command).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── Adding ──────────────────────//
//----------------------------------//

describe('Macros widget — adding a macro', () => {
    it('opens an empty "Add Macro" form', async () => {
        await renderWidget();

        fireEvent.click(button('Add'));

        expect(screen.getByText('Add Macro')).toBeInTheDocument();
        expect(button('Add New Macro')).toBeInTheDocument();
        expect(
            (document.querySelector('input[name="name"]') as HTMLInputElement)
                .value,
        ).toBe('');
    });

    it('saves a new macro, closes the form and says so', async () => {
        mockApi.create.mockResolvedValue({
            data: { macro: { id: 'm3', name: 'Probe Z', column: 'column1' } },
        });
        await renderWidget();
        fireEvent.click(button('Add'));

        fireEvent.change(document.querySelector('input[name="name"]')!, {
            target: { value: 'Probe Z' },
        });
        fireEvent.change(document.querySelector('textarea[name="content"]')!, {
            target: { value: 'G38.2 Z-10 F100' },
        });
        fireEvent.change(
            document.querySelector('textarea[name="description"]')!,
            { target: { value: 'Find the top' } },
        );
        await act(async () => {
            fireEvent.click(button('Add New Macro'));
        });

        expect(mockApi.create).toHaveBeenCalledWith({
            name: 'Probe Z',
            content: 'G38.2 Z-10 F100',
            description: 'Find the top',
        });
        expect(listed()).toEqual(['Go Home', 'Spindle Warmup', 'Probe Z']);
        expect(mockCombokeys.reload).toHaveBeenCalled();
        expect(mockToast.success).toHaveBeenCalledWith('Added New Macro');
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mockPosthog.capture).toHaveBeenCalledWith('macro:add', {
            name: 'Probe Z',
        });
    });

    it('says so when saving fails', async () => {
        mockApi.create.mockRejectedValue(new Error('disk full'));
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.addMacro({
                name: 'X',
                content: 'G0',
                description: '',
            });
        });

        expect(mockToast.error).toHaveBeenCalledWith('Failed to add macro');
        expect(listed()).toHaveLength(2);
    });

    it('Cancel closes the form', async () => {
        await renderWidget();
        fireEvent.click(button('Add'));

        fireEvent.click(button('Cancel'));

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mockApi.create).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── Editing ─────────────────────//
//----------------------------------//

describe('Macros widget — editing a macro', () => {
    const openEdit = async (id = 'm1') => {
        await act(async () => {
            mockMacroProps.actions.openEditMacroModal(id);
        });
    };

    it('opens the form filled with the macro', async () => {
        await renderWidget();
        await openEdit();

        expect(screen.getByText('Edit Macro')).toBeInTheDocument();
        expect(
            (document.querySelector('input[name="name"]') as HTMLInputElement)
                .value,
        ).toBe('Go Home');
        expect(
            (
                document.querySelector(
                    'textarea[name="content"]',
                ) as HTMLTextAreaElement
            ).value,
        ).toBe('G0 X0 Y0');
        expect(button('Update Macro')).toBeInTheDocument();
    });

    it('saves the changes, renames its shortcut and says so', async () => {
        mockApi.update.mockResolvedValue({});
        await renderWidget();
        await openEdit();
        mockApi.fetch.mockResolvedValue({
            data: {
                records: [
                    { ...macros()[0], name: 'Go Home Fast' },
                    macros()[1],
                ],
            },
        });

        fireEvent.change(document.querySelector('input[name="name"]')!, {
            target: { value: 'Go Home Fast' },
        });
        await act(async () => {
            fireEvent.click(button('Update Macro'));
        });

        expect(mockApi.update).toHaveBeenCalledWith('m1', {
            name: 'Go Home Fast',
            content: 'G0 X0 Y0',
            description: 'Moves to XY0  ',
        });
        expect(listed()).toEqual(['Go Home Fast', 'Spindle Warmup']);
        expect(mockStoreValues.commandKeys.m1.title).toBe('Go Home Fast');
        expect(mockStoreValues.commandKeys.m1.keys).toBe('f5');
        expect(mockCombokeys.reload).toHaveBeenCalled();
        expect(mockToast.success).toHaveBeenCalledWith(
            "Updated macro 'Go Home Fast'",
            { position: 'bottom-right' },
        );
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('can save quietly (used by import)', async () => {
        mockApi.update.mockResolvedValue({});
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.updateMacro(
                { ...macros()[0], name: 'Quiet' },
                true,
            );
        });

        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('does nothing more when saving fails', async () => {
        mockApi.update.mockRejectedValue(new Error('no'));
        await renderWidget();
        await openEdit();

        await act(async () => {
            fireEvent.click(button('Update Macro'));
        });

        expect(mockToast.success).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('can open a macro to run it', async () => {
        await renderWidget();

        await act(async () => {
            mockMacroProps.actions.openRunMacroModal('m2');
        });

        expect(mockApi.read).toHaveBeenCalledWith('m2');
    });

    it('can update its open dialog settings', async () => {
        await renderWidget();
        await openEdit();

        act(() => mockMacroProps.actions.updateModalParams({ extra: 1 }));
        act(() => mockMacroProps.actions.updateModalParams());

        expect(screen.getByText('Edit Macro')).toBeInTheDocument();
    });
});

//----------------------------------//
// ─── Deleting / reordering ───────//
//----------------------------------//

describe('Macros widget — deleting and reordering', () => {
    it('deletes the macro and its shortcuts', async () => {
        mockApi.delete.mockResolvedValue({});
        await renderWidget();
        mockApi.fetch.mockResolvedValue({ data: { records: [macros()[1]] } });

        await act(async () => {
            await mockMacroProps.actions.deleteMacro('m1');
        });

        expect(mockApi.delete).toHaveBeenCalledWith('m1');
        expect(listed()).toEqual(['Spindle Warmup']);
        expect(mockStoreValues.commandKeys.m1).toBeUndefined();
        expect(mockStoreValues.commandKeys.START_JOB).toBeDefined();
        expect(mockDeleteGamepadMacro).toHaveBeenCalledWith('m1');
        expect(mockCombokeys.reload).toHaveBeenCalled();
        expect(mockToast.success).toHaveBeenCalledWith('Deleted Macro');
    });

    it('keeps everything when the delete fails', async () => {
        mockApi.delete.mockRejectedValue(new Error('no'));
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.deleteMacro('m1');
        });

        expect(listed()).toHaveLength(2);
        expect(mockStoreValues.commandKeys.m1).toBeDefined();
        expect(mockDeleteGamepadMacro).not.toHaveBeenCalled();
    });

    it('saves a new order', async () => {
        mockApi.bulkUpdate.mockResolvedValue({});
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.updateMacros(macros());
        });

        expect(mockApi.bulkUpdate).toHaveBeenCalledWith(macros());
    });

    it('does not save an empty order', async () => {
        await renderWidget();

        await act(async () => {
            await mockMacroProps.actions.updateMacros();
        });

        expect(mockApi.bulkUpdate).not.toHaveBeenCalled();
    });

    it('ignores a failed order save', async () => {
        mockApi.bulkUpdate.mockRejectedValue(new Error('no'));
        await renderWidget();

        await expect(
            mockMacroProps.actions.updateMacros(macros()),
        ).resolves.toBeUndefined();
    });
});

//----------------------------------//
// ─── Export ──────────────────────//
//----------------------------------//

describe('Macros widget — export', () => {
    let clickSpy: jest.SpyInstance;
    let downloaded: string | null;
    let blobs: Blob[];

    beforeEach(() => {
        downloaded = null;
        blobs = [];
        (window.URL as any).createObjectURL = jest.fn((blob: Blob) => {
            blobs.push(blob);
            return 'blob:macros';
        });
        clickSpy = jest
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(function (this: HTMLAnchorElement) {
                downloaded = this.getAttribute('download');
            });
    });

    afterEach(() => {
        clickSpy.mockRestore();
    });

    const readBlob = (blob: Blob) =>
        new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.readAsText(blob);
        });

    it('downloads the macros as a gSender-macros file', async () => {
        await renderWidget();

        fireEvent.click(button('Export'));

        expect(downloaded).toMatch(/^gSender-macros-/);
        const data = JSON.parse(await readBlob(blobs[0]));
        expect(data).toEqual([
            {
                name: 'Go Home',
                content: 'G0 X0 Y0',
                description: 'Moves to XY0',
                id: 'm1',
            },
            {
                name: 'Spindle Warmup',
                content: 'M3 S10000',
                description: '',
                id: 'm2',
            },
        ]);
        expect(mockPosthog.capture).toHaveBeenCalledWith('macros_export', {
            macros_count: 2,
        });
    });

    it('says there is nothing to export when there are no macros', async () => {
        mockApi.fetch.mockResolvedValue({ data: { records: [] } });
        await renderWidget();

        fireEvent.click(button('Export'));

        expect(mockToast.error).toHaveBeenCalledWith('No Macros to Export');
        expect(downloaded).toBeNull();
    });
});

//----------------------------------//
// ─── Import ──────────────────────//
//----------------------------------//

describe('Macros widget — import', () => {
    const fileInput = () =>
        document.querySelector('input[type="file"]') as HTMLInputElement;

    const importFile = async (content: string) => {
        const file = new File([content], 'macros.json', {
            type: 'application/json',
        });
        await act(async () => {
            fireEvent.change(fileInput(), { target: { files: [file] } });
        });
    };

    beforeEach(() => {
        mockApi.create.mockImplementation(async ({ name }: any) => ({
            data: { macro: { id: `new-${name}`, name } },
        }));
        mockApi.update.mockResolvedValue({});
    });

    it('Import opens the file picker for .json files', async () => {
        await renderWidget();
        const clickSpy = jest.spyOn(fileInput(), 'click');

        fireEvent.click(button('Import'));

        expect(clickSpy).toHaveBeenCalled();
        expect(fileInput().accept).toBe('.json');
    });

    it('clears the picker so the same file can be chosen again', async () => {
        await renderWidget();
        const input = fileInput();

        fireEvent.click(input);

        expect(input.value).toBe('');
    });

    it('adds new macros and updates ones that already exist', async () => {
        await renderWidget();

        await importFile(
            JSON.stringify([
                {
                    id: 'x1',
                    name: 'New One',
                    content: 'G0 Z5',
                    description: '',
                },
                {
                    id: 'm1',
                    name: 'Go Home v2',
                    content: 'G0 X0',
                    description: '',
                },
            ]),
        );

        await waitFor(() =>
            expect(mockToast.success).toHaveBeenCalledWith(
                'Successfully imported 1 macro(s), updated 1 existing macro(s)',
            ),
        );
        expect(mockApi.create).toHaveBeenCalledWith({
            name: 'New One',
            content: 'G0 Z5',
            description: '',
        });
        expect(mockApi.update).toHaveBeenCalledWith('m1', {
            name: 'Go Home v2',
            content: 'G0 X0',
            description: '',
        });
        expect(mockPosthog.capture).toHaveBeenCalledWith('macros_import', {
            imported_count: 1,
            updated_count: 1,
        });
    });

    it('reports only new macros when none existed', async () => {
        await renderWidget();

        await importFile(
            JSON.stringify([
                { id: 'x1', name: 'A', content: 'G0', description: '' },
                { id: 'x2', name: 'B', content: 'G1', description: '' },
            ]),
        );

        await waitFor(() =>
            expect(mockToast.success).toHaveBeenCalledWith(
                'Successfully imported 2 macro(s)',
            ),
        );
    });

    it('reports only updates when every macro existed', async () => {
        await renderWidget();

        await importFile(
            JSON.stringify([
                { id: 'm2', name: 'Warmup', content: 'M3', description: '' },
            ]),
        );

        await waitFor(() =>
            expect(mockToast.success).toHaveBeenCalledWith(
                'Updated 1 existing macro(s)',
            ),
        );
        expect(mockApi.create).not.toHaveBeenCalled();
    });

    it('skips macros without a name or G-code', async () => {
        await renderWidget();

        await importFile(
            JSON.stringify([
                { id: 'x1', name: '', content: 'G0', description: '' },
                { id: 'x2', name: 'No code', content: '', description: '' },
            ]),
        );

        await waitFor(() =>
            expect(mockPosthog.capture).toHaveBeenCalledWith('macros_import', {
                imported_count: 0,
                updated_count: 0,
            }),
        );
        expect(mockApi.create).not.toHaveBeenCalled();
        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('does nothing when no file is chosen', async () => {
        await renderWidget();

        await act(async () => {
            fireEvent.change(fileInput(), { target: { files: [] } });
        });

        expect(mockApi.create).not.toHaveBeenCalled();
    });

    it('shows an error when the file cannot be read', async () => {
        const readSpy = jest
            .spyOn(FileReader.prototype, 'readAsText')
            .mockImplementation(function (this: FileReader) {
                setTimeout(() => (this.onerror as any)?.(new Event('error')));
            });
        await renderWidget();

        await importFile('[]');

        await waitFor(() =>
            expect(mockToast.error).toHaveBeenCalledWith(
                'Error Importing Macros',
            ),
        );
        readSpy.mockRestore();
    });

    // BUG: a file that is not valid JSON makes JSON.parse throw inside the
    // file reader, and the user gets no message.
    // Expected: "Error Importing Macros".
    it('shows no error message for a file that is not JSON (bug)', async () => {
        const parseSpy = jest.spyOn(JSON, 'parse');
        const onError = (event: ErrorEvent) => event.preventDefault();
        window.addEventListener('error', onError);
        await renderWidget();

        await importFile('this is not json');

        await waitFor(() =>
            expect(parseSpy.mock.results.some((r) => r.type === 'throw')).toBe(
                true,
            ),
        );
        expect(mockToast.error).not.toHaveBeenCalled();
        expect(mockApi.create).not.toHaveBeenCalled();

        window.removeEventListener('error', onError);
        parseSpy.mockRestore();
    });
});

//----------------------------------//
// ─── MacroForm ───────────────────//
//----------------------------------//

describe('MacroForm', () => {
    const renderForm = (overrides: Record<string, any> = {}) => {
        const props = {
            onSubmit: jest.fn(),
            onCancel: jest.fn(),
            title: 'Add Macro',
            submitLabel: 'Save',
            ...overrides,
        };
        render(<MacroForm {...props} />);
        return props;
    };

    const nameInput = () =>
        document.querySelector('input[name="name"]') as HTMLInputElement;
    const gcodeBox = () =>
        document.querySelector(
            'textarea[name="content"]',
        ) as HTMLTextAreaElement;
    const descriptionBox = () =>
        document.querySelector(
            'textarea[name="description"]',
        ) as HTMLTextAreaElement;

    it('shows the title, help text and fields', () => {
        renderForm();

        expect(screen.getByText('Add Macro')).toBeInTheDocument();
        expect(
            screen.getByText(/Macros are a way to store and reuse commands/),
        ).toBeInTheDocument();
        expect(nameInput()).toBeInTheDocument();
        expect(gcodeBox()).toBeInTheDocument();
        expect(descriptionBox()).toBeInTheDocument();
    });

    it('limits the name and description to 128 characters', () => {
        renderForm();
        expect(nameInput().maxLength).toBe(128);
        expect(descriptionBox().maxLength).toBe(128);
    });

    it('can show its own help text', () => {
        renderForm({ dialogDescription: 'Custom help' });
        expect(screen.getByText('Custom help')).toBeInTheDocument();
    });

    it('starts with the given macro', () => {
        renderForm({
            id: 'm1',
            macroName: 'Go Home',
            macroContent: 'G0 X0',
            macroDescription: 'desc',
        });

        expect(nameInput().value).toBe('Go Home');
        expect(gcodeBox().value).toBe('G0 X0');
        expect(descriptionBox().value).toBe('desc');
    });

    it('sends the typed macro', () => {
        const props = renderForm({ id: 'm1' });

        fireEvent.change(nameInput(), { target: { value: 'Park' } });
        fireEvent.change(gcodeBox(), { target: { value: 'G53 G0 Z-1' } });
        fireEvent.change(descriptionBox(), { target: { value: 'Lift Z' } });
        fireEvent.click(button('Save'));

        expect(props.onSubmit).toHaveBeenCalledWith({
            id: 'm1',
            name: 'Park',
            content: 'G53 G0 Z-1',
            description: 'Lift Z',
        });
    });

    it.each([
        ['', 'G0'],
        ['   ', 'G0'],
        ['Park', ''],
        ['Park', '   '],
    ])('does not save with name "%s" and G-code "%s"', (name, content) => {
        const props = renderForm();

        fireEvent.change(nameInput(), { target: { value: name } });
        fireEvent.change(gcodeBox(), { target: { value: content } });
        fireEvent.click(button('Save'));

        expect(props.onSubmit).not.toHaveBeenCalled();
    });

    it('can allow empty G-code', () => {
        const props = renderForm({ allowEmptyContent: true });

        fireEvent.change(nameInput(), { target: { value: 'Empty' } });
        fireEvent.click(button('Save'));

        expect(props.onSubmit).toHaveBeenCalled();
    });

    it('can hide the name and description', () => {
        const props = renderForm({
            showNameField: false,
            showDescriptionField: false,
        });

        expect(nameInput()).toBeNull();
        expect(descriptionBox()).toBeNull();

        fireEvent.change(gcodeBox(), { target: { value: 'M5' } });
        fireEvent.click(button('Save'));
        expect(props.onSubmit).toHaveBeenCalledWith(
            expect.objectContaining({ content: 'M5', name: '' }),
        );
    });

    it('Cancel and closing call onCancel', () => {
        const props = renderForm();

        fireEvent.click(button('Cancel'));
        fireEvent.click(button('close-dialog'));

        expect(props.onCancel).toHaveBeenCalledTimes(2);
    });

    it('does not submit the page when Enter is pressed', () => {
        renderForm();
        const form = document.querySelector('form') as HTMLFormElement;
        const event = new Event('submit', { bubbles: true, cancelable: true });

        form.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
    });

    it('inserts a variable at the cursor', () => {
        renderForm();
        fireEvent.change(gcodeBox(), { target: { value: 'G0 X Y0' } });
        gcodeBox().selectionStart = 4;
        gcodeBox().selectionEnd = 4;

        const control = document.querySelector(
            '[class*="control"]',
        ) as HTMLElement;
        fireEvent.mouseDown(control);
        expect(screen.getByText('Current work position')).toBeInTheDocument();
        fireEvent.click(screen.getByText('[posx]'));

        expect(gcodeBox().value).toBe('G0 X[posx] Y0');
    });

    it('groups the variables in the list', () => {
        renderForm();
        fireEvent.mouseDown(
            document.querySelector('[class*="control"]') as HTMLElement,
        );

        for (const group of [
            'Wait until the planner queue is empty',
            'Save modal state',
            'Get current Parameters',
        ]) {
            expect(screen.getByText(group)).toBeInTheDocument();
        }
    });
});
