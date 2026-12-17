/**
 * Tests for features/Macros/Macro (the two macro columns)
 *
 * Feature: the Macros widget shows macros in two columns. Each macro keeps
 * its column and row. Macros cannot run while a job is running. Dragging a
 * macro reorders it (or moves it to the other column) and saves the order.
 *
 * DroppableColumn has its own tests (MacroParts.test.tsx), so it is a stub
 * here that records its props.
 */

import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen } from '@testing-library/react';
import Macro from 'app/features/Macros/Macro';
import { Provider } from 'react-redux';

let mockColumns: Record<string, any> = {};
jest.mock('app/features/Macros/DroppableColumn', () => ({
    __esModule: true,
    default: (props: any) => {
        mockColumns[props.droppableId] = props;
        return <div data-testid={props.droppableId} />;
    },
}));

// Drag and drop: capture the handlers so a drag can be simulated
let mockDnd: any = null;
jest.mock('@dnd-kit/core', () => {
    const actual = jest.requireActual('@dnd-kit/core');
    return {
        ...actual,
        DndContext: (props: any) => {
            mockDnd = props;
            return <div>{props.children}</div>;
        },
        DragOverlay: ({ children }: any) => (
            <div data-testid="drag-overlay">{children}</div>
        ),
    };
});

const macro = (id: string, extra: Record<string, any> = {}) => ({
    id,
    name: `Macro ${id}`,
    description: '',
    column: 'column1',
    rowIndex: 0,
    ...extra,
});

const renderMacro = ({
    macros = [] as any[],
    canClick = true,
    workflow = 'idle',
} = {}) => {
    const reduxStore = configureStore({
        reducer: () => ({ controller: { workflow: { state: workflow } } }),
    });
    const actions = {
        updateMacros: jest.fn(),
        runMacro: jest.fn(),
        openEditMacroModal: jest.fn(),
        deleteMacro: jest.fn(),
    };
    render(
        <Provider store={reduxStore}>
            <Macro state={{ macros, canClick }} actions={actions} />
        </Provider>,
    );
    return actions;
};

beforeEach(() => {
    mockColumns = {};
    mockDnd = null;
});

describe('Macro (the two columns)', () => {
    it('shows a message when there are no macros', () => {
        renderMacro();
        expect(screen.getByText('No Macros...')).toBeInTheDocument();
    });

    it('splits macros into their columns in row order', () => {
        renderMacro({
            macros: [
                macro('a', { column: 'column1', rowIndex: 1 }),
                macro('b', { column: 'column2', rowIndex: 0 }),
                macro('c', { column: 'column1', rowIndex: 0 }),
            ],
        });

        expect(mockColumns.column1.macros.map((m: any) => m.id)).toEqual([
            'c',
            'a',
        ]);
        expect(mockColumns.column2.macros.map((m: any) => m.id)).toEqual(['b']);
        // row numbers are tidied to 0, 1, ...
        expect(mockColumns.column1.macros.map((m: any) => m.rowIndex)).toEqual([
            0, 1,
        ]);
    });

    it('leaves out macros with no column', () => {
        renderMacro({ macros: [macro('a', { column: undefined })] });
        expect(mockColumns.column1.macros).toEqual([]);
        expect(mockColumns.column2.macros).toEqual([]);
    });

    it.each([
        ['idle', true, false],
        ['paused', true, false],
        ['running', true, true],
        ['idle', false, true],
    ])(
        'workflow %s with canClick %s → disabled: %s',
        (workflow, canClick, disabled) => {
            renderMacro({ macros: [macro('a')], canClick, workflow });
            expect(mockColumns.column1.disabled).toBe(disabled);
            expect(mockColumns.column2.disabled).toBe(disabled);
        },
    );

    describe('dragging', () => {
        const three = () => [
            macro('a', { column: 'column1', rowIndex: 0 }),
            macro('b', { column: 'column1', rowIndex: 1 }),
            macro('c', { column: 'column2', rowIndex: 0 }),
        ];

        const dragEvent = (
            activeId: string,
            activeColumn: string,
            overId: string | null,
            overColumn?: string,
        ) => ({
            active: {
                id: activeId,
                data: { current: { column: activeColumn } },
            },
            over:
                overId === null
                    ? null
                    : { id: overId, data: { current: { column: overColumn } } },
        });

        it('shows the dragged macro name while dragging', () => {
            renderMacro({ macros: three() });

            act(() => mockDnd.onDragStart({ active: { id: 'b' } }));

            expect(screen.getByTestId('drag-overlay')).toHaveTextContent(
                'Macro b',
            );
        });

        it('reorders within a column and saves the order', () => {
            const actions = renderMacro({ macros: three() });

            act(() => mockDnd.onDragStart({ active: { id: 'a' } }));
            act(() =>
                mockDnd.onDragEnd(dragEvent('a', 'column1', 'b', 'column1')),
            );

            expect(mockColumns.column1.macros.map((m: any) => m.id)).toEqual([
                'b',
                'a',
            ]);
            expect(actions.updateMacros).toHaveBeenCalled();
            expect(screen.getByTestId('drag-overlay')).toBeEmptyDOMElement();
        });

        it('moves a macro to the other column while dragging over it', () => {
            renderMacro({ macros: three() });

            act(() =>
                mockDnd.onDragOver(dragEvent('a', 'column1', 'c', 'column2')),
            );

            expect(mockColumns.column1.macros.map((m: any) => m.id)).toEqual([
                'b',
            ]);
            expect(mockColumns.column2.macros.map((m: any) => m.id)).toEqual([
                'a',
                'c',
            ]);
            expect(mockColumns.column2.macros[0].column).toBe('column2');
        });

        it('saves both columns after a move between columns', () => {
            const actions = renderMacro({ macros: three() });

            act(() =>
                mockDnd.onDragOver(dragEvent('a', 'column1', 'c', 'column2')),
            );
            act(() =>
                mockDnd.onDragEnd(dragEvent('a', 'column2', 'c', 'column2')),
            );

            const saved = actions.updateMacros.mock.calls[0][0];
            expect(saved.map((m: any) => [m.id, m.column])).toEqual(
                expect.arrayContaining([
                    ['b', 'column1'],
                    ['a', 'column2'],
                    ['c', 'column2'],
                ]),
            );
        });

        it('ignores dragging over the same column', () => {
            renderMacro({ macros: three() });

            act(() =>
                mockDnd.onDragOver(dragEvent('a', 'column1', 'b', 'column1')),
            );

            expect(mockColumns.column1.macros.map((m: any) => m.id)).toEqual([
                'a',
                'b',
            ]);
        });

        it('does nothing when dropped outside the columns', () => {
            const actions = renderMacro({ macros: three() });

            act(() => mockDnd.onDragOver(dragEvent('a', 'column1', null)));
            act(() => mockDnd.onDragEnd(dragEvent('a', 'column1', null)));

            expect(actions.updateMacros).not.toHaveBeenCalled();
            expect(mockColumns.column1.macros).toHaveLength(2);
        });
    });
});
