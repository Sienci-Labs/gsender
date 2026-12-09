import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import type React from 'react';
import StepperSheet from '../StepperSheet';

class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}
// biome-ignore lint/suspicious/noExplicitAny: test-only global polyfill
(global as any).ResizeObserver = ResizeObserverStub;

const FILE_LINES = [
    'G21 G90',
    'G0 X10 Y5',
    'G1 Z-1 F500',
    'M3 S12000',
    'G1 X20',
];

const mockState = {
    file: { content: FILE_LINES.join('\n'), usedAxes: ['X', 'Y', 'Z'] },
};

jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (s: unknown) => unknown) =>
        selector(mockState),
}));

jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: 'mm', enableDarkMode: true }),
}));

jest.mock('react-syntax-highlighter', () => ({
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => children,
}));

const renderSheet = () => {
    const onPreviewChange = jest.fn();
    const onClose = jest.fn();
    render(
        <StepperSheet onClose={onClose} onPreviewChange={onPreviewChange} />,
    );
    return { onPreviewChange, onClose };
};

const lastPreview = (fn: jest.Mock) =>
    fn.mock.calls[fn.mock.calls.length - 1][0];

const tap = (label: string) => {
    const button = screen.getByRole('button', { name: label });
    act(() => {
        fireEvent.pointerDown(button, { isPrimary: true });
        fireEvent.pointerUp(button, { isPrimary: true });
    });
};

describe('StepperSheet', () => {
    it('reports the position each stepped line leaves the machine at', async () => {
        const { onPreviewChange } = renderSheet();
        await waitFor(() =>
            expect(lastPreview(onPreviewChange).position).not.toBeNull(),
        );
        expect(lastPreview(onPreviewChange)).toMatchObject({
            line: 1,
            totalLines: FILE_LINES.length,
        });

        tap('Forward 1 line');
        expect(lastPreview(onPreviewChange)).toMatchObject({
            line: 2,
            position: { x: 10, y: 5, z: 0 },
        });

        tap('Forward 1 line');
        expect(lastPreview(onPreviewChange).position).toMatchObject({
            x: 10,
            y: 5,
            z: -1,
        });
    });

    it('clamps stepping to the file and disables the buttons at its ends', async () => {
        const { onPreviewChange } = renderSheet();
        await waitFor(() =>
            expect(lastPreview(onPreviewChange).position).not.toBeNull(),
        );
        expect(
            screen.getByRole('button', { name: 'Back 1 line' }),
        ).toBeDisabled();

        tap('Forward 100 lines');
        expect(lastPreview(onPreviewChange).line).toBe(FILE_LINES.length);
        expect(
            screen.getByRole('button', { name: 'Forward 1 line' }),
        ).toBeDisabled();
    });

    it('highlights the modal a line changes', async () => {
        const { onPreviewChange } = renderSheet();
        await waitFor(() =>
            expect(lastPreview(onPreviewChange).position).not.toBeNull(),
        );
        tap('Forward 100 lines');
        tap('Back 1 line'); // line 4: M3 S12000

        const changed = Array.from(
            document.querySelectorAll('[data-changed]'),
        ).map((el) => el.textContent);
        expect(changed).toEqual(
            expect.arrayContaining([
                expect.stringContaining('M3'),
                expect.stringContaining('S12000'),
            ]),
        );
    });

    it('closes from its close button', () => {
        const { onClose } = renderSheet();
        fireEvent.click(
            screen.getByRole('button', { name: 'Close step through' }),
        );
        expect(onClose).toHaveBeenCalled();
    });
});
