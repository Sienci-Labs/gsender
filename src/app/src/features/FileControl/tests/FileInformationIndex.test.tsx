import { render, screen, fireEvent, act } from '@testing-library/react';

let mockFileState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: any) => selector({ file: mockFileState }),
}));

jest.mock('app/api', () => ({
    __esModule: true,
    default: {
        jobStats: {
            fetch: jest.fn(),
        },
    },
}));

jest.mock('app/components/shadcn/ScrollArea', () => ({
    ScrollArea: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('app/components/shadcn/Switch', () => ({
    Switch: ({
        checked,
        onChange,
        'data-testid': testId,
        'aria-label': ariaLabel,
    }: any) => (
        <input
            type="checkbox"
            checked={checked}
            onChange={onChange}
            data-testid={testId}
            aria-label={ariaLabel}
        />
    ),
}));

jest.mock('app/components/shadcn/Tooltip', () => ({
    Tooltip: ({ children }: any) => <div>{children}</div>,
    TooltipContent: ({ children }: any) => <div>{children}</div>,
    TooltipProvider: ({ children }: any) => <div>{children}</div>,
    TooltipTrigger: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('app/constants', () => ({
    ...jest.requireActual('app/constants'),
    JOB_STATUS: { COMPLETE: 'Complete', STOPPED: 'Stopped' },
}));

// Step Through has its own tests; keep it out of the file-info tests.
jest.mock('app/features/GcodeStepper', () => ({
    __esModule: true,
    default: () => null,
}));

// Step Through has its own tests; keep it out of the file-info tests.
jest.mock('app/features/GcodeStepper', () => ({
    __esModule: true,
    default: () => null,
}));

jest.mock('app/lib/datetime', () => ({
    convertMillisecondsToTimeStamp: (ms: number) => `${ms}ms-formatted`,
}));

let mockIsElectron = false;
jest.mock('is-electron', () => () => mockIsElectron);

var mockPubsubSubscribe = jest.fn(() => 'token');
var mockPubsubUnsubscribe = jest.fn();
var mockPubsubPublish = jest.fn();
jest.mock('pubsub-js', () => ({
    subscribe: (...args: unknown[]) => mockPubsubSubscribe?.(...args),
    unsubscribe: (...args: unknown[]) => mockPubsubUnsubscribe?.(...args),
    publish: (...args: unknown[]) => mockPubsubPublish?.(...args),
}));

const mockGetRecentFiles = jest.fn(() => []);
jest.mock('../utils/recentfiles', () => ({
    getRecentFiles: (...args: unknown[]) => mockGetRecentFiles(...args),
}));

jest.mock('../FileInformation/Info', () => () => (
    <div data-testid="info-view" />
));
jest.mock('../FileInformation/LoadingAnimation', () => () => (
    <div data-testid="loading-animation" />
));
jest.mock('../FileInformation/Size', () => () => (
    <div data-testid="size-view" />
));

import api from 'app/api';
import FileInformation from '../FileInformation/index';

const renderFileInformation = async (props: {
    handleRecentFileUpload: (...args: any[]) => void;
}) => {
    let utils: ReturnType<typeof render>;
    await act(async () => {
        utils = render(<FileInformation {...props} />);
    });
    return utils!;
};

describe('FileInformation (index)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockIsElectron = false;
        mockGetRecentFiles.mockReturnValue([]);
        (api.jobStats.fetch as jest.Mock).mockResolvedValue({
            data: { jobs: [] },
        });
        mockFileState = {
            name: 'test.gcode',
            size: 2048,
            total: 500,
            path: '/mock/test.gcode',
            fileLoaded: false,
            fileProcessing: false,
        };
    });

    it('renders LoadingAnimation when fileProcessing is true', async () => {
        mockFileState.fileProcessing = true;
        await renderFileInformation({ handleRecentFileUpload: jest.fn() });

        expect(screen.getByTestId('loading-animation')).toBeInTheDocument();
    });

    describe('when no file is loaded', () => {
        beforeEach(() => {
            mockFileState.fileLoaded = false;
        });

        it('does not show the recent files list outside Electron', async () => {
            mockIsElectron = false;
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.queryByText('Recent Files')).not.toBeInTheDocument();
        });

        it('shows the recent files list in Electron', async () => {
            mockIsElectron = true;
            mockGetRecentFiles.mockReturnValue([
                {
                    fileName: 'a.gcode',
                    fileSize: 100,
                    filePath: '/a.gcode',
                    timeUploaded: 1,
                },
            ]);
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('Recent Files')).toBeInTheDocument();
            expect(screen.getAllByText('a.gcode').length).toBeGreaterThan(0);
        });

        it('calls handleRecentFileUpload with isRecentFile=true when a recent file is clicked', async () => {
            mockIsElectron = true;
            const handleRecentFileUpload = jest.fn();
            mockGetRecentFiles.mockReturnValue([
                {
                    fileName: 'a.gcode',
                    fileSize: 100,
                    filePath: '/a.gcode',
                    timeUploaded: 1,
                },
            ]);
            await renderFileInformation({ handleRecentFileUpload });

            fireEvent.click(screen.getByLabelText('Load recent file a.gcode'));

            expect(handleRecentFileUpload).toHaveBeenCalledWith(
                {
                    fileName: 'a.gcode',
                    fileSize: 100,
                    filePath: '/a.gcode',
                    timeUploaded: 1,
                },
                true,
            );
        });

        it('triggers the same upload via Enter key for accessibility', async () => {
            mockIsElectron = true;
            const handleRecentFileUpload = jest.fn();
            mockGetRecentFiles.mockReturnValue([
                {
                    fileName: 'a.gcode',
                    fileSize: 100,
                    filePath: '/a.gcode',
                    timeUploaded: 1,
                },
            ]);
            await renderFileInformation({ handleRecentFileUpload });

            fireEvent.keyDown(
                screen.getByLabelText('Load recent file a.gcode'),
                { key: 'Enter' },
            );

            expect(handleRecentFileUpload).toHaveBeenCalledWith(
                {
                    fileName: 'a.gcode',
                    fileSize: 100,
                    filePath: '/a.gcode',
                    timeUploaded: 1,
                },
                true,
            );
        });

        it('only renders up to 8 recent files', async () => {
            mockIsElectron = true;
            const files = Array.from({ length: 12 }, (_, i) => ({
                fileName: `file${i}.gcode`,
                fileSize: 1,
                filePath: `/file${i}.gcode`,
                timeUploaded: i,
            }));
            mockGetRecentFiles.mockReturnValue(files);
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getAllByText('file0.gcode').length).toBeGreaterThan(
                0,
            );
            expect(screen.getAllByText('file7.gcode').length).toBeGreaterThan(
                0,
            );
            expect(screen.queryByText('file8.gcode')).not.toBeInTheDocument();
        });

        it('renders last job info when a last job is fetched', async () => {
            (api.jobStats.fetch as jest.Mock).mockResolvedValue({
                data: {
                    jobs: [
                        {
                            file: 'lastjob.gcode',
                            jobStatus: 'Complete',
                            duration: 5000,
                        },
                    ],
                },
            });
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(await screen.findByText('Last Job')).toBeInTheDocument();
            expect(screen.getAllByText('lastjob.gcode').length).toBeGreaterThan(
                0,
            );
            expect(await screen.findByText('COMPLETE')).toBeInTheDocument();
            expect(
                await screen.findByText('5000ms-formatted'),
            ).toBeInTheDocument();
        });

        it('does not render "Last Job" section when there is no last job', async () => {
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.queryByText('Last Job')).not.toBeInTheDocument();
        });
    });

    describe('when a file is loaded', () => {
        beforeEach(() => {
            mockFileState.fileLoaded = true;
        });

        it('splits and renders file name and extension', async () => {
            mockFileState.name = 'myfile.gcode';
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('myfile')).toBeInTheDocument();
            expect(screen.getByText('.gcode')).toBeInTheDocument();
        });

        it('handles a file name with no extension', async () => {
            mockFileState.name = 'myfile';
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getAllByText('myfile').length).toBeGreaterThan(0);
        });

        it('formats file size in Bytes for small files', async () => {
            mockFileState.size = 500;
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('500 Bytes')).toBeInTheDocument();
        });

        it('formats file size in KB for medium files', async () => {
            mockFileState.size = 2048;
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('2 KB')).toBeInTheDocument();
        });

        it('formats file size in MB for large files', async () => {
            mockFileState.size = 5 * 1024 * 1024;
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('5 MB')).toBeInTheDocument();
        });

        it('renders total line count', async () => {
            mockFileState.total = 500;
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('(500 lines)')).toBeInTheDocument();
        });

        it('renders the file path when present', async () => {
            mockFileState.path = '/mock/test.gcode';
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByText('/mock/test.gcode')).toBeInTheDocument();
        });

        it('does not render a path element when path is empty', async () => {
            mockFileState.path = '';
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(
                screen.queryByText('/mock/test.gcode'),
            ).not.toBeInTheDocument();
        });

        it('shows Size view by default (toggleInfo is initially false)', async () => {
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByTestId('size-view')).toBeInTheDocument();
            expect(screen.queryByTestId('info-view')).not.toBeInTheDocument();
        });

        it('switches to Info view when the toggle is flipped', async () => {
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            fireEvent.click(screen.getByTestId('toggle-info'));

            expect(screen.getByTestId('info-view')).toBeInTheDocument();
            expect(screen.queryByTestId('size-view')).not.toBeInTheDocument();
        });

        it('renders the gcode editor switch when file is loaded', async () => {
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });

            expect(screen.getByTestId('show-gcode-editor')).toBeInTheDocument();
        });

        it('publishes "gcode-editor:toggle" when the editor switch changes', async () => {
            await renderFileInformation({ handleRecentFileUpload: jest.fn() });
            mockPubsubPublish.mockClear();

            fireEvent.click(screen.getByTestId('show-gcode-editor'));

            expect(mockPubsubPublish).toHaveBeenCalledWith(
                'gcode-editor:toggle',
                true,
            );
        });
    });

    describe('pubsub subscriptions', () => {
        it('subscribes to all 5 expected topics on mount and unsubscribes all on unmount', async () => {
            const { unmount } = await renderFileInformation({
                handleRecentFileUpload: jest.fn(),
            });

            const subscribedTopics = mockPubsubSubscribe.mock.calls.map(
                (call) => call[0],
            );
            expect(subscribedTopics).toEqual(
                expect.arrayContaining([
                    'recent-files-updated',
                    'lastJob',
                    'gcode-editor:toggle',
                    'outline:start',
                    'macro:run',
                ]),
            );

            unmount();

            expect(mockPubsubUnsubscribe).toHaveBeenCalledTimes(5);
        });
    });
});
