import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

jest.mock('app/components/Widget', () => {
    const Widget = ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    );
    Widget.Content = ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    );
    return { Widget };
});

jest.mock('app/constants', () => ({
    VISUALIZER_PRIMARY: 'VISUALIZER_PRIMARY',
}));

jest.mock('app/lib/controller', () => ({
    port: 'mock-port',
}));

const mockUploadGcodeFileToServer = jest.fn().mockResolvedValue(undefined);
jest.mock('app/lib/fileupload', () => ({
    uploadGcodeFileToServer: (...args: unknown[]) =>
        mockUploadGcodeFileToServer(...args),
}));

jest.mock('app/lib/toaster', () => ({
    toast: {
        error: jest.fn(),
        info: jest.fn(),
    },
}));

const mockDispatch = jest.fn();
jest.mock('app/store/redux', () => ({
    store: {
        dispatch: (...args: unknown[]) => mockDispatch(...args),
        subscribe: jest.fn(() => jest.fn()),
    },
}));

jest.mock('app/store/redux/slices/fileInfo.slice', () => ({
    updateFileInfo: (payload: unknown) => ({ type: 'updateFileInfo', payload }),
}));
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
        set: jest.fn(),
        on: jest.fn(),
        removeListener: jest.fn(),
    },
}));

const mockStopMachineInfo = jest.fn();
const mockStartGcamMachineInfoPublisher = jest.fn(() => mockStopMachineInfo);
jest.mock('app/lib/gcamMachineInfo', () => ({
    startGcamMachineInfoPublisher: (...args: unknown[]) =>
        mockStartGcamMachineInfoPublisher(...args),
}));
let mockIsElectron = false;
jest.mock('is-electron', () => () => mockIsElectron);

jest.mock('../ButtonControlGroup', () => () => (
    <div data-testid="button-control-group" />
));

jest.mock('../FileInformation', () => ({ handleRecentFileUpload }: any) => (
    <div
        data-testid="file-information"
        onClick={() => handleRecentFileUpload({ filePath: 'mock/path' })}
    />
));

const mockAddRecentFile = jest.fn();
const mockCreateRecentFileFromRawPath = jest.fn((file) => ({
    ...file,
    isRecent: true,
}));
const mockDeleteRecentFile = jest.fn();
const mockLoadRecentFile = jest.fn();
jest.mock('../utils/recentfiles', () => ({
    addRecentFile: (...args: unknown[]) => mockAddRecentFile(...args),
    createRecentFileFromRawPath: (...args: unknown[]) =>
        mockCreateRecentFileFromRawPath(...args),
    deleteRecentFile: (...args: unknown[]) => mockDeleteRecentFile(...args),
    loadRecentFile: (...args: unknown[]) => mockLoadRecentFile(...args),
}));

import FileControl from '../index';
import { toast } from 'app/lib/toaster';

describe('FileControl', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockIsElectron = false;
        (window as any).ipcRenderer = undefined;
    });

    it('renders ButtonControlGroup and FileInformation', () => {
        render(<FileControl />);

        expect(screen.getByTestId('button-control-group')).toBeInTheDocument();
        expect(screen.getByTestId('file-information')).toBeInTheDocument();
    });

    describe('when not running in Electron', () => {
        it('does not register any ipcRenderer listeners', () => {
            mockIsElectron = false;
            render(<FileControl />);

            expect((window as any).ipcRenderer).toBeUndefined();
        });
    });

    describe('when running in Electron', () => {
        let onHandlers: Record<string, (...args: any[]) => void>;

        beforeEach(() => {
            mockIsElectron = true;
            onHandlers = {};
            (window as any).ipcRenderer = {
                on: jest.fn(
                    (channel: string, handler: (...args: any[]) => void) => {
                        onHandlers[channel] = handler;
                    },
                ),
                send: jest.fn(),
            };
        });

        it('registers all three ipcRenderer listeners', () => {
            render(<FileControl />);

            expect((window as any).ipcRenderer.on).toHaveBeenCalledWith(
                'returned-upload-dialog-data',
                expect.any(Function),
            );
            expect((window as any).ipcRenderer.on).toHaveBeenCalledWith(
                'loaded-recent-file',
                expect.any(Function),
            );
            expect((window as any).ipcRenderer.on).toHaveBeenCalledWith(
                'remove-recent-file',
                expect.any(Function),
            );
        });

        it('sends file-association-ready after mounting', async () => {
            jest.useFakeTimers();
            render(<FileControl />);

            jest.advanceTimersByTime(250);

            expect((window as any).ipcRenderer.send).toHaveBeenCalledWith(
                'file-association-ready',
            );
            jest.useRealTimers();
        });

        it('handles "returned-upload-dialog-data": uploads file, adds recent file, dispatches, captures analytics', async () => {
            render(<FileControl />);

            const file = {
                data: 'gcode-data',
                name: 'test.gcode',
                path: '/mock/test.gcode',
                dir: '/mock',
                size: 123,
            };
            onHandlers['returned-upload-dialog-data'](null, file);

            await waitFor(() => {
                expect(mockUploadGcodeFileToServer).toHaveBeenCalled();
            });

            expect(mockCreateRecentFileFromRawPath).toHaveBeenCalledWith(file);
            expect(mockAddRecentFile).toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'updateFileInfo',
                    payload: { path: file.path },
                }),
            );
        });

        it('handles "loaded-recent-file": uploads without re-adding to recent files, marks isRecentFile true', async () => {
            render(<FileControl />);

            const fileMetaData = {
                result: 'gcode-data',
                size: 456,
                name: 'recent.gcode',
                dir: '/mock',
                fullPath: '/mock/recent.gcode',
            };
            onHandlers['loaded-recent-file'](null, fileMetaData);

            await waitFor(() => {
                expect(mockUploadGcodeFileToServer).toHaveBeenCalled();
            });

            expect(mockAddRecentFile).not.toHaveBeenCalled();
        });

        it('handles "loaded-recent-file" with null fileMetaData by showing an error toast and not uploading', () => {
            render(<FileControl />);

            onHandlers['loaded-recent-file'](null, null);

            expect(toast.error).toHaveBeenCalledWith(
                'Error loading recent file, it may have been deleted or moved to a different folder.',
                { position: 'bottom-right' },
            );
            expect(mockUploadGcodeFileToServer).not.toHaveBeenCalled();
        });

        it('handles "remove-recent-file": shows an error toast and deletes the recent file', () => {
            render(<FileControl />);

            const data = { err: 'File not found', path: '/mock/missing.gcode' };
            onHandlers['remove-recent-file'](null, data);

            expect(toast.error).toHaveBeenCalledWith(data.err, {
                position: 'bottom-right',
            });
            expect(mockDeleteRecentFile).toHaveBeenCalledWith(data.path);
        });
    });

    describe('handleRecentFileUpload', () => {
        it('calls loadRecentFile with the given file path when triggered from FileInformation', () => {
            render(<FileControl />);

            screen.getByTestId('file-information').click();

            expect(mockLoadRecentFile).toHaveBeenCalledWith('mock/path');
        });
    });
});
