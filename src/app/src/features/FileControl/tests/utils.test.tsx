jest.mock('app/lib/toaster', () => ({
    toast: {
        error: jest.fn(),
        info: jest.fn(),
    },
}));

const mockStoreGet = jest.fn();
const mockStoreReplace = jest.fn();
jest.mock('app/store', () => ({
    get: (...args: unknown[]) => mockStoreGet(...args),
    replace: (...args: unknown[]) => mockStoreReplace(...args),
}));

const mockPubsubPublish = jest.fn();
jest.mock('pubsub-js', () => ({
    publish: (...args: unknown[]) => mockPubsubPublish(...args),
}));

import { toast } from 'app/lib/toaster';
import {
    RECENT_FILE_LIMIT,
    recentFileExists,
    createRecentFile,
    createRecentFileFromRawPath,
    updateRecentFileDate,
    addRecentFile,
    getRecentFiles,
    updateStoredRecentFiles,
    trimRecentFilesToLimit,
    recentFileSortHandler,
    sortRecentFiles,
    loadRecentFile,
    deleteRecentFile,
} from '../utils/recentfiles';

describe('recentfiles utils', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (window as any).ipcRenderer = { send: jest.fn() };
    });

    describe('RECENT_FILE_LIMIT', () => {
        it('is 8', () => {
            expect(RECENT_FILE_LIMIT).toBe(8);
        });
    });

    describe('recentFileExists', () => {
        it('returns true when a file with the given path exists', () => {
            const files = [
                { filePath: '/a.gcode' },
                { filePath: '/b.gcode' },
            ] as any;

            expect(recentFileExists('/a.gcode', files)).toBe(true);
        });

        it('returns false when no file matches the given path', () => {
            const files = [{ filePath: '/a.gcode' }] as any;

            expect(recentFileExists('/z.gcode', files)).toBe(false);
        });

        it('returns false for an empty list', () => {
            expect(recentFileExists('/a.gcode', [])).toBe(false);
        });
    });

    describe('createRecentFile', () => {
        it('builds a recent file object with a Windows-style backslash path', () => {
            const now = 1700000000000;
            jest.spyOn(Date, 'now').mockReturnValue(now);

            const result = createRecentFile({
                name: 'test.gcode',
                dir: 'C:\\Users\\shilp',
            });

            expect(result).toEqual({
                fileName: 'test.gcode',
                filePath: 'C:\\Users\\shilp\\test.gcode',
                timeUploaded: now,
            });
        });
    });

    describe('createRecentFileFromRawPath', () => {
        it('maps FileData fields into a RecentFile shape', () => {
            const now = 1700000000000;
            jest.spyOn(Date, 'now').mockReturnValue(now);

            const result = createRecentFileFromRawPath({
                name: 'test.gcode',
                path: '/mock/test.gcode',
                size: 1234,
                dir: '/mock',
                data: 'gcode-content',
            });

            expect(result).toEqual({
                fileName: 'test.gcode',
                filePath: '/mock/test.gcode',
                fileSize: 1234,
                timeUploaded: now,
            });
        });
    });

    describe('updateRecentFileDate', () => {
        it('updates timeUploaded only for the matching file', () => {
            const now = 1700000000000;
            jest.spyOn(Date, 'now').mockReturnValue(now);
            const files = [
                { filePath: '/a.gcode', timeUploaded: 1 },
                { filePath: '/b.gcode', timeUploaded: 2 },
            ];

            const result = updateRecentFileDate('/a.gcode', files);

            expect(result[0].timeUploaded).toBe(now);
            expect(result[1].timeUploaded).toBe(2);
        });

        it('leaves the list unchanged if no file matches', () => {
            const files = [{ filePath: '/a.gcode', timeUploaded: 1 }];

            const result = updateRecentFileDate('/z.gcode', files);

            expect(result[0].timeUploaded).toBe(1);
        });
    });

    describe('getRecentFiles', () => {
        it('returns a copy of the stored recent files', () => {
            const storedFiles = [{ filePath: '/a.gcode' }];
            mockStoreGet.mockReturnValue(storedFiles);

            const result = getRecentFiles();

            expect(result).toEqual(storedFiles);
            expect(result).not.toBe(storedFiles); // .slice() returns a new array
            expect(mockStoreGet).toHaveBeenCalledWith(
                'workspace.recentFiles',
                [],
            );
        });

        it('defaults to an empty array when nothing is stored', () => {
            mockStoreGet.mockReturnValue([]);

            expect(getRecentFiles()).toEqual([]);
        });
    });

    describe('updateStoredRecentFiles', () => {
        it('replaces the stored recent files', () => {
            const files = [{ filePath: '/a.gcode' }] as any;

            updateStoredRecentFiles(files);

            expect(mockStoreReplace).toHaveBeenCalledWith(
                'workspace.recentFiles',
                files,
            );
        });
    });

    describe('trimRecentFilesToLimit', () => {
        it('trims the list down to the given limit', () => {
            const files = Array.from({ length: 12 }, (_, i) => ({
                filePath: `/${i}`,
            }));

            const result = trimRecentFilesToLimit(files, 8);

            expect(result).toHaveLength(8);
            expect(result[0]).toEqual({ filePath: '/0' });
        });

        it('uses RECENT_FILE_LIMIT (8) as the default limit', () => {
            const files = Array.from({ length: 10 }, (_, i) => ({
                filePath: `/${i}`,
            }));

            const result = trimRecentFilesToLimit(files);

            expect(result).toHaveLength(8);
        });

        it('returns the list unchanged when it is under the limit', () => {
            const files = [{ filePath: '/a' }, { filePath: '/b' }];

            const result = trimRecentFilesToLimit(files, 8);

            expect(result).toHaveLength(2);
        });
    });

    describe('recentFileSortHandler', () => {
        it('sorts descending by timeUploaded (most recent first)', () => {
            const a = { timeUploaded: 100 };
            const b = { timeUploaded: 200 };

            expect(recentFileSortHandler(a, b)).toBeGreaterThan(0);
            expect(recentFileSortHandler(b, a)).toBeLessThan(0);
            expect(recentFileSortHandler(a, a)).toBe(0);
        });
    });

    describe('sortRecentFiles', () => {
        it('sorts files by most recently uploaded first', () => {
            const files = [
                { filePath: '/old', timeUploaded: 100 },
                { filePath: '/new', timeUploaded: 300 },
                { filePath: '/mid', timeUploaded: 200 },
            ] as any;

            const result = sortRecentFiles(files);

            expect(result.map((f: any) => f.filePath)).toEqual([
                '/new',
                '/mid',
                '/old',
            ]);
        });

        it('defaults to an empty array when called with no argument', () => {
            expect(sortRecentFiles()).toEqual([]);
        });
    });

    describe('loadRecentFile', () => {
        it('sends load-recent-file via ipcRenderer with the given path', () => {
            const result = loadRecentFile('/mock/test.gcode');

            expect((window as any).ipcRenderer.send).toHaveBeenCalledWith(
                'load-recent-file',
                {
                    filePath: '/mock/test.gcode',
                },
            );
            expect(result).toBe(true);
        });
    });

    describe('addRecentFile', () => {
        it('shows an error toast and does nothing when fileMetaData is null', () => {
            addRecentFile(null);

            expect(toast.error).toHaveBeenCalledWith(
                'Unable to load file - file may have been moved or deleted.',
                { position: 'bottom-right' },
            );
            expect(mockStoreReplace).not.toHaveBeenCalled();
            expect(mockPubsubPublish).not.toHaveBeenCalled();
        });

        it('updates the date and re-sorts when the file already exists', () => {
            const existing = [
                { filePath: '/a.gcode', timeUploaded: 100 },
                { filePath: '/b.gcode', timeUploaded: 200 },
            ];
            mockStoreGet.mockReturnValue(existing);
            const now = 1700000000000;
            jest.spyOn(Date, 'now').mockReturnValue(now);

            addRecentFile({
                filePath: '/a.gcode',
                fileName: 'a.gcode',
                timeUploaded: 100,
            } as any);

            expect(mockStoreReplace).toHaveBeenCalled();
            const storedArg = mockStoreReplace.mock.calls[0][1];
            // /a.gcode's date was bumped to `now`, making it most recent -> sorted first
            expect(storedArg[0].filePath).toBe('/a.gcode');
            expect(storedArg[0].timeUploaded).toBe(now);
            expect(mockPubsubPublish).toHaveBeenCalledWith(
                'recent-files-updated',
                storedArg,
            );
        });

        it('adds, sorts, and trims when the file is new', () => {
            const existing = [{ filePath: '/old.gcode', timeUploaded: 100 }];
            mockStoreGet.mockReturnValue(existing);

            addRecentFile({
                filePath: '/new.gcode',
                fileName: 'new.gcode',
                timeUploaded: 500,
            } as any);

            expect(mockStoreReplace).toHaveBeenCalled();
            const storedArg = mockStoreReplace.mock.calls[0][1];
            expect(storedArg[0].filePath).toBe('/new.gcode'); // newest first
            expect(mockPubsubPublish).toHaveBeenCalledWith(
                'recent-files-updated',
                storedArg,
            );
        });

        it('trims to RECENT_FILE_LIMIT when adding a new file pushes the list over the limit', () => {
            const existing = Array.from({ length: 8 }, (_, i) => ({
                filePath: `/file${i}.gcode`,
                timeUploaded: i,
            }));
            mockStoreGet.mockReturnValue(existing);

            addRecentFile({
                filePath: '/newest.gcode',
                fileName: 'newest.gcode',
                timeUploaded: 999,
            } as any);

            const storedArg = mockStoreReplace.mock.calls[0][1];
            expect(storedArg).toHaveLength(8);
            expect(storedArg[0].filePath).toBe('/newest.gcode');
        });
    });

    describe('deleteRecentFile', () => {
        it('removes the matching file, updates storage, and publishes the update', () => {
            const files = [{ filePath: '/a.gcode' }, { filePath: '/b.gcode' }];
            mockStoreGet.mockReturnValue(files);

            deleteRecentFile('/a.gcode');

            expect(mockStoreReplace).toHaveBeenCalledWith(
                'workspace.recentFiles',
                [{ filePath: '/b.gcode' }],
            );
            expect(mockPubsubPublish).toHaveBeenCalledWith(
                'recent-files-updated',
                [{ filePath: '/b.gcode' }],
            );
        });

        it('logs an error and does not update storage when the file is not found', () => {
            const files = [{ filePath: '/a.gcode' }];
            mockStoreGet.mockReturnValue(files);
            const consoleErrorSpy = jest
                .spyOn(console, 'error')
                .mockImplementation(() => {});

            deleteRecentFile('/does-not-exist.gcode');

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                'Recent file to be deleted cannot be found in storage',
            );
            expect(mockStoreReplace).not.toHaveBeenCalled();
            expect(mockPubsubPublish).not.toHaveBeenCalled();

            consoleErrorSpy.mockRestore();
        });
    });
});
