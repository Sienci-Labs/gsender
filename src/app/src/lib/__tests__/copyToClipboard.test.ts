import isElectron from 'is-electron';

import { copyToClipboard } from '../copyToClipboard';

jest.mock('is-electron', () => ({ __esModule: true, default: jest.fn() }));

const setClipboard = (writeText?: jest.Mock) => {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: writeText ? { writeText } : undefined,
    });
};

describe('copyToClipboard', () => {
    const invoke = jest.fn();
    const execCommand = jest.fn();

    beforeEach(() => {
        jest.resetAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        (window as any).ipcRenderer = { invoke };
        document.execCommand = execCommand;
        document.body.innerHTML = '';
        jest.mocked(isElectron).mockReturnValue(false);
        setClipboard();
    });

    afterAll(() => {
        jest.restoreAllMocks();
        delete (window as any).ipcRenderer;
        delete (document as any).execCommand;
        delete (navigator as any).clipboard;
    });

    describe('in Electron', () => {
        beforeEach(() => {
            jest.mocked(isElectron).mockReturnValue(true);
        });

        it('copies over IPC without needing navigator.clipboard', async () => {
            invoke.mockResolvedValue({ success: true });

            expect((await copyToClipboard('G0 X0')).success).toBe(true);
            expect(invoke).toHaveBeenCalledWith('copy-to-clipboard', 'G0 X0');
            expect(execCommand).not.toHaveBeenCalled();
        });

        it('reports a failure returned by the handler', async () => {
            invoke.mockResolvedValue({ success: false, error: 'nope' });

            expect(await copyToClipboard('G0 X0')).toEqual({
                success: false,
                error: 'nope',
            });
        });

        it('uses the browser clipboard when there is no handler', async () => {
            invoke.mockRejectedValue(new Error('No handler registered'));
            const writeText = jest.fn().mockResolvedValue(undefined);
            setClipboard(writeText);

            expect(await copyToClipboard('G0 X0')).toEqual({ success: true });
            expect(writeText).toHaveBeenCalledWith('G0 X0');
        });
    });

    describe('in a browser', () => {
        it('uses navigator.clipboard when available', async () => {
            const writeText = jest.fn().mockResolvedValue(undefined);
            setClipboard(writeText);

            expect(await copyToClipboard('G0 X0')).toEqual({ success: true });
            expect(writeText).toHaveBeenCalledWith('G0 X0');
            expect(invoke).not.toHaveBeenCalled();
            expect(execCommand).not.toHaveBeenCalled();
        });

        it.each([
            ['is missing', undefined],
            ['rejects', () => jest.fn().mockRejectedValue(new Error('denied'))],
        ])(
            'falls back to a selectable textarea when navigator.clipboard %s',
            async (_, makeWriteText) => {
                setClipboard(makeWriteText?.());
                const button = document.createElement('button');
                document.body.appendChild(button);
                button.focus();

                execCommand.mockImplementation(() => {
                    const el = document.activeElement as HTMLTextAreaElement;
                    expect(el.tagName).toBe('TEXTAREA');
                    expect(el.style.getPropertyValue('user-select')).toBe(
                        'text',
                    );
                    expect(
                        el.value.slice(el.selectionStart, el.selectionEnd),
                    ).toBe('G0 X0\nG1 Y1');
                    return true;
                });

                expect(await copyToClipboard('G0 X0\nG1 Y1')).toEqual({
                    success: true,
                });
                expect(execCommand).toHaveBeenCalledWith('copy');
                expect(document.querySelector('textarea')).toBeNull();
                expect(document.activeElement).toBe(button);
            },
        );

        it('keeps the textarea inside an open dialog', async () => {
            document.body.innerHTML =
                '<div role="dialog"><button></button></div>';
            document.querySelector('button')?.focus();
            let inDialog = false;
            execCommand.mockImplementation(() => {
                inDialog = !!document.querySelector('[role="dialog"] textarea');
                return true;
            });

            await copyToClipboard('G0 X0');

            expect(inDialog).toBe(true);
        });

        it.each([
            ['returns false', () => false],
            [
                'throws',
                () => {
                    throw new Error('unsupported');
                },
            ],
        ])('fails and cleans up when execCommand %s', async (_, impl) => {
            execCommand.mockImplementation(impl);

            const result = await copyToClipboard('G0 X0');

            expect(result.success).toBe(false);
            expect(result.error).toBeTruthy();
            expect(document.querySelector('textarea')).toBeNull();
        });
    });
});
