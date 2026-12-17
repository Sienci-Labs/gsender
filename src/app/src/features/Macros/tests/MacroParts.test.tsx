/**
 * Tests for the Macros widget's parts
 *
 * Feature: the Macros widget on the Carve page shows the user's macros as
 * buttons in two columns. Clicking a macro runs it; the "..." menu edits or
 * deletes it; macros can be dragged to reorder them.
 * - insertAtCaret: puts a variable into the G-code box where the cursor is.
 * - MACRO_VARIABLES (constants): the variables offered in the form.
 * - MacroItem: one macro button with its menu.
 * - DroppableColumn: a column of macros; Delete asks first.
 *
 * The two-column layout and dragging are in MacroColumns.test.tsx.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MACRO_VARIABLES } from 'app/features/Macros/constants';
import DroppableColumn from 'app/features/Macros/DroppableColumn';
import insertAtCaret from 'app/features/Macros/insertAtCaret';
import MacroItem from 'app/features/Macros/MacroItem';

// Simple stand-ins for Radix pieces that need a real browser
jest.mock('app/components/shadcn/Dropdown', () => ({
    DropdownMenu: ({ children }: any) => <div>{children}</div>,
    DropdownMenuTrigger: ({ children, ...rest }: any) => (
        <button type="button" aria-label={rest['aria-label']}>
            {children}
        </button>
    ),
    DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
    DropdownMenuItem: ({ children, onClick }: any) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}));

jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children, content }: any) => (
        <div data-tooltip={content}>{children}</div>
    ),
}));

const mockToastInfo = jest.fn();
jest.mock('app/lib/toaster', () => ({
    toast: { info: (...args: unknown[]) => mockToastInfo(...args) },
}));

let mockConfirmOptions: any = null;
jest.mock('app/components/ConfirmationDialog/ConfirmationDialogLib', () => ({
    Confirm: (options: any) => {
        mockConfirmOptions = options;
    },
}));

const macro = (id: string, extra: Record<string, any> = {}) => ({
    id,
    name: `Macro ${id}`,
    description: '',
    column: 'column1',
    rowIndex: 0,
    ...extra,
});

beforeEach(() => {
    jest.clearAllMocks();
    mockConfirmOptions = null;
});

//----------------------------------//
// ─── insertAtCaret ───────────────//
//----------------------------------//

describe('insertAtCaret (insert a variable into the G-code)', () => {
    const textarea = (value: string, start: number, end = start) => {
        const el = document.createElement('textarea');
        document.body.appendChild(el);
        el.value = value;
        el.selectionStart = start;
        el.selectionEnd = end;
        return el;
    };

    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('inserts at the cursor and moves the cursor after it', () => {
        const el = textarea('G0 X10', 3);

        insertAtCaret(el, '[posx]');

        expect(el.value).toBe('G0 [posx]X10');
        expect(el.selectionStart).toBe(9);
        expect(el.selectionEnd).toBe(9);
        expect(document.activeElement).toBe(el);
    });

    it('replaces selected text', () => {
        const el = textarea('G0 X10 Y20', 3, 6);

        insertAtCaret(el, 'X[posx]');

        expect(el.value).toBe('G0 X[posx] Y20');
    });

    it('adds to the end when the cursor is at the end', () => {
        const el = textarea('M3', 2);
        insertAtCaret(el, '\nM5');
        expect(el.value).toBe('M3\nM5');
    });

    it('does nothing with no text', () => {
        const el = textarea('G0', 1);
        insertAtCaret(el);
        expect(el.value).toBe('G0');
    });

    it('keeps the scroll position', () => {
        const el = textarea('G0', 0);
        el.scrollTop = 40;
        insertAtCaret(el, 'x');
        expect(el.scrollTop).toBe(40);
    });
});

//----------------------------------//
// ─── Macro variables ─────────────//
//----------------------------------//

describe('MACRO_VARIABLES', () => {
    it('offers the common variables', () => {
        const texts = MACRO_VARIABLES.map((v) => v.text);

        expect(texts).toContain('%wait');
        expect(texts).toContain('[posx]');
        expect(texts).toContain('%PROBE_Z=params.PRB.z\n');
        expect(texts).toContain('$#\n%wait');
    });

    it('gives every variable some text and a group', () => {
        for (const variable of MACRO_VARIABLES) {
            expect(variable.text.length).toBeGreaterThan(0);
            expect(variable.group).toMatch(
                /^workspace:macros\.variableGroups\./,
            );
        }
    });
});

//----------------------------------//
// ─── MacroItem ───────────────────//
//----------------------------------//

describe('MacroItem (one macro button)', () => {
    const renderItem = (overrides: Record<string, any> = {}) => {
        const props = {
            macro: { id: 'm1', name: 'Go Home', description: '' },
            onRun: jest.fn(),
            onEdit: jest.fn(),
            onDelete: jest.fn(),
            ...overrides,
        };
        const utils = render(<MacroItem {...props} />);
        return { props, ...utils };
    };

    const runButton = () =>
        screen.getByRole('button', { name: /^(Go Home|Running\.\.\.)$/ });

    it('shows the macro name', () => {
        renderItem();
        expect(runButton()).toHaveTextContent('Go Home');
    });

    it('runs the macro and says it started', () => {
        const { props } = renderItem();

        fireEvent.click(runButton());

        expect(props.onRun).toHaveBeenCalledWith(props.macro);
        expect(mockToastInfo).toHaveBeenCalledWith(
            "Started running macro 'Go Home'!",
            { position: 'bottom-right' },
        );
    });

    it('shows "Running..." for 4 seconds after clicking', () => {
        jest.useFakeTimers();
        renderItem();

        fireEvent.click(runButton());
        expect(runButton()).toHaveTextContent('Running...');

        act(() => {
            jest.advanceTimersByTime(4000);
        });
        expect(runButton()).toHaveTextContent('Go Home');
        jest.useRealTimers();
    });

    it('cannot run when disabled', () => {
        const { props } = renderItem({ disabled: true });

        expect(runButton()).toBeDisabled();
        fireEvent.click(runButton());

        expect(props.onRun).not.toHaveBeenCalled();
        expect(mockToastInfo).not.toHaveBeenCalled();
    });

    it('is greyed out when disabled', () => {
        const { container } = renderItem({ disabled: true });
        expect(container.querySelector('.cursor-not-allowed')).not.toBeNull();
    });

    it('has a menu labelled with the macro name', () => {
        renderItem();
        expect(
            screen.getByRole('button', { name: 'Options for macro Go Home' }),
        ).toBeInTheDocument();
    });

    it('Edit opens the macro for editing', () => {
        const { props } = renderItem();
        fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
        expect(props.onEdit).toHaveBeenCalledWith(props.macro);
    });

    it('Delete passes the macro id', () => {
        const { props } = renderItem();
        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(props.onDelete).toHaveBeenCalledWith('m1');
    });

    it('shows the description as a tooltip', () => {
        const { container } = renderItem({
            macro: { id: 'm1', name: 'Go Home', description: 'Moves to XY0' },
        });
        expect(
            container.querySelector('[data-tooltip="Moves to XY0"]'),
        ).not.toBeNull();
    });

    it('has no tooltip when the description is blank', () => {
        const { container } = renderItem({
            macro: { id: 'm1', name: 'Go Home', description: '   ' },
        });
        expect(container.querySelector('[data-tooltip]')).toBeNull();
    });
});

//----------------------------------//
// ─── DroppableColumn ─────────────//
//----------------------------------//

describe('DroppableColumn (a column of macros)', () => {
    const { DndContext } = require('@dnd-kit/core');
    const { SortableContext } = require('@dnd-kit/sortable');

    const renderColumn = (disabled = false) => {
        const actions = {
            runMacro: jest.fn(),
            openEditMacroModal: jest.fn(),
            deleteMacro: jest.fn(),
        };
        const macros = [macro('m1'), macro('m2')];
        render(
            <DndContext>
                <SortableContext items={['m1', 'm2']}>
                    <DroppableColumn
                        droppableId="column1"
                        macros={macros}
                        actions={actions}
                        disabled={disabled}
                    />
                </SortableContext>
            </DndContext>,
        );
        return actions;
    };

    it('shows every macro in the column', () => {
        renderColumn();
        expect(screen.getByText('Macro m1')).toBeInTheDocument();
        expect(screen.getByText('Macro m2')).toBeInTheDocument();
    });

    it('runs a macro by id and name', () => {
        const actions = renderColumn();

        fireEvent.click(screen.getByText('Macro m2'));

        expect(actions.runMacro).toHaveBeenCalledWith('m2', {
            name: 'Macro m2',
        });
    });

    it('does not run when disabled', () => {
        const actions = renderColumn(true);
        fireEvent.click(screen.getByText('Macro m1'));
        expect(actions.runMacro).not.toHaveBeenCalled();
    });

    it('opens the editor for a macro', () => {
        const actions = renderColumn();
        fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
        expect(actions.openEditMacroModal).toHaveBeenCalledWith('m1');
    });

    it('asks before deleting, and deletes on confirm', () => {
        const actions = renderColumn();

        fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);

        expect(actions.deleteMacro).not.toHaveBeenCalled();
        expect(mockConfirmOptions.title).toBe('Delete Macro');
        expect(mockConfirmOptions.confirmLabel).toBe('Delete');
        render(<div>{mockConfirmOptions.content}</div>);
        expect(
            screen.getByText('Are you sure you want to delete this macro?'),
        ).toBeInTheDocument();

        mockConfirmOptions.onConfirm();

        expect(actions.deleteMacro).toHaveBeenCalledWith('m2');
    });
});
