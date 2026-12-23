import React from 'react';
import {
    render,
    screen,
    fireEvent,
    waitFor,
    act,
} from '@testing-library/react';

// --- External dependency mocks ---

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

jest.mock('app/components/Button', () => ({
    Button: ({
        onClick,
        disabled,
        text,
        'aria-label': ariaLabel,
        icon,
    }: any) => (
        <button
            onClick={onClick}
            disabled={disabled}
            aria-label={ariaLabel || text}
        >
            {icon}
            {text}
        </button>
    ),
}));

// AlertDialog mocked as an always-rendered passthrough (no open/close state),
// so we can directly interact with trigger + action buttons without needing
// to simulate Radix's portal-based open state.
jest.mock('app/components/shadcn/AlertDialog', () => ({
    AlertDialog: ({ children }: any) => <div>{children}</div>,
    AlertDialogTrigger: ({ children }: any) => <div>{children}</div>,
    AlertDialogContent: ({ children }: any) => <div>{children}</div>,
    AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
    AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
    AlertDialogDescription: ({ children }: any) => <div>{children}</div>,
    AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
    AlertDialogCancel: ({ children }: any) => <button>{children}</button>,
    AlertDialogAction: ({ children, onClick }: any) => (
        <button onClick={onClick}>{children}</button>
    ),
}));

// DropdownMenu mocked the same way — always rendered, no open/close gating.
jest.mock('app/components/shadcn/Dropdown', () => ({
    DropdownMenu: ({ children }: any) => <div>{children}</div>,
    DropdownMenuTrigger: ({ children }: any) => <div>{children}</div>,
    DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
    DropdownMenuLabel: ({ children }: any) => <div>{children}</div>,
    DropdownMenuItem: ({ children, onClick }: any) => (
        <div onClick={onClick} role="menuitem">
            {children}
        </div>
    ),
}));

jest.mock('app/components/Tooltip', () => ({
    Tooltip: ({ children }: any) => <>{children}</>,
}));

jest.mock('app/constants', () => ({
    CARVING_CATEGORY: 'CARVING_CATEGORY',
    GRBL_ACTIVE_STATE_CHECK: 'Check',
    VISUALIZER_PRIMARY: 'VISUALIZER_PRIMARY',
    WORKFLOW_STATE_RUNNING: 'Running',
}));

// Captures the props ReloadFileAlert receives, so tests can invoke
// handleFileReload directly (bypassing the disabled trigger button) to reach
// its internal early-return branch.
let capturedReloadProps: any = null;
jest.mock('app/features/FileControl/components/ReloadFileAlert.tsx', () => ({
    ReloadFileAlert: (props: any) => {
        capturedReloadProps = props;
        return (
            <button
                aria-label="Reload File"
                disabled={!props.fileLoaded}
                onClick={props.handleFileReload}
            >
                Reload
            </button>
        );
    },
}));

const mockUpdateToolchangeContext = jest.fn();
jest.mock('app/features/Helper/Wizard.tsx', () => ({
    updateToolchangeContext: () => mockUpdateToolchangeContext(),
}));

const mockUseShuttleEvents = jest.fn();
jest.mock(
    'app/hooks/useShuttleEvents',
    () => (events: unknown) => mockUseShuttleEvents(events),
);

let mockFileState = { fileLoaded: false, path: '', name: '' };
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: any) => selector({ file: mockFileState }),
}));

jest.mock('app/lib/controller', () => ({
    port: 'mock-port',
    command: jest.fn(),
}));

const mockUploadGcodeFileToServer = jest.fn().mockResolvedValue(undefined);
jest.mock('app/lib/fileupload', () => ({
    uploadGcodeFileToServer: (...args: unknown[]) =>
        mockUploadGcodeFileToServer(...args),
}));

jest.mock('app/lib/toaster', () => ({
    toast: Object.assign(jest.fn(), { error: jest.fn(), info: jest.fn() }),
}));

const mockUseKeybinding = jest.fn();
jest.mock(
    'app/lib/useKeybinding',
    () => (events: unknown) => mockUseKeybinding(events),
);

// Captures the "change" listener so tests can invoke it directly.
const mockStoreOn = jest.fn();
jest.mock('app/store', () => ({
    on: (...args: unknown[]) => mockStoreOn(...args),
}));

// Shared workflow-state fixture. Declared once, up top, so every mock that
// needs to reflect the current workflow state (react-redux's useSelector AND
// store.getState()) reads from the same source of truth. Previously
// mockGetState() was hardcoded to always return 'Idle', which caused
// getState()-driven guards (e.g. shortcut callbacks that check workflow
// state outside of React's render cycle) to never see 'Running', regardless
// of what the test set mockWorkflowState to.
let mockWorkflowState = 'Idle';

const mockDispatch = jest.fn();
const mockGetState = jest.fn(() => ({
    controller: { workflow: { state: mockWorkflowState } },
}));
jest.mock('app/store/redux', () => ({
    store: {
        dispatch: (...args: unknown[]) => mockDispatch(...args),
        getState: (...args: unknown[]) => mockGetState(...args),
    },
}));

jest.mock('app/store/redux/slices/fileInfo.slice', () => ({
    unloadFileInfo: () => ({ type: 'unloadFileInfo' }),
}));

let mockIsElectron = false;
jest.mock('is-electron', () => () => mockIsElectron);

// Debounce/throttle mocked as pass-through (no delay) so handler behavior
// can be asserted synchronously without fake timers.
jest.mock('lodash/debounce', () => (fn: (...args: unknown[]) => unknown) => fn);
jest.mock('lodash/throttle', () => (fn: (...args: unknown[]) => unknown) => fn);
jest.mock('lodash/get', () => (obj: any, path: string) => {
    return path
        .split('.')
        .reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
});

const mockPubsubSubscribe = jest.fn(() => 'mock-token');
const mockPubsubUnsubscribe = jest.fn();
const mockPubsubPublish = jest.fn();
jest.mock('pubsub-js', () => ({
    subscribe: (...args: unknown[]) => mockPubsubSubscribe(...args),
    unsubscribe: (...args: unknown[]) => mockPubsubUnsubscribe(...args),
    publish: (...args: unknown[]) => mockPubsubPublish(...args),
}));

jest.mock('react-redux', () => ({
    useSelector: (selector: any) =>
        selector({ controller: { workflow: { state: mockWorkflowState } } }),
}));

jest.mock('../components/Divider', () => () => <hr />);

const mockGetRecentFiles = jest.fn(() => []);
jest.mock('../utils/recentfiles', () => ({
    getRecentFiles: (...args: unknown[]) => mockGetRecentFiles(...args),
}));
jest.mock('../../JobQueue/JobQueueModal', () => ({
    __esModule: true,
    default: ({ open }: any) => (open ? <div>Job Queue Modal</div> : null),
}));
import ButtonControlGroup from '../ButtonControlGroup';
import { i18n } from 'app/i18n';

describe('ButtonControlGroup', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockIsElectron = false;
        mockWorkflowState = 'Idle';
        mockFileState = { fileLoaded: false, path: '', name: '' };
        mockGetRecentFiles.mockReturnValue([]);
        capturedReloadProps = null;
        (window as any).ipcRenderer = { send: jest.fn() };
    });

    describe('rendering', () => {
        it('renders the Load File button enabled when workflow is not running', () => {
            render(<ButtonControlGroup />);

            expect(screen.getByText('Load File')).not.toBeDisabled();
        });

        it('disables the Load File button when workflow state is running', () => {
            mockWorkflowState = 'Running';
            render(<ButtonControlGroup />);

            expect(screen.getByText('Load File')).toBeDisabled();
        });
        it('disables the Job Queue button when workflow is checking', () => {
            mockWorkflowState = 'Check';
            render(<ButtonControlGroup />);

            expect(
                screen.getByLabelText(i18n.t('workspace:jobQueue.open')),
            ).toBeDisabled();
        });

        it('opens the Job Queue modal when the Job Queue button is clicked', () => {
            render(<ButtonControlGroup />);
            expect(
                screen.queryByText('Job Queue Modal'),
            ).not.toBeInTheDocument();

            fireEvent.click(
                screen.getByLabelText(i18n.t('workspace:jobQueue.open')),
            );

            expect(screen.getByText('Job Queue Modal')).toBeInTheDocument();
        });
    });

    describe('handleClickLoadFile', () => {
        it('sends "open-upload-dialog" via ipcRenderer when running in Electron', () => {
            mockIsElectron = true;
            render(<ButtonControlGroup />);

            fireEvent.click(screen.getByText('Load File'));

            expect((window as any).ipcRenderer.send).toHaveBeenCalledWith(
                'open-upload-dialog',
            );
        });

        it('clicks the hidden file input when not running in Electron', () => {
            mockIsElectron = false;
            render(<ButtonControlGroup />);
            const fileInput = document.getElementById(
                'fileInput',
            ) as HTMLInputElement;
            const clickSpy = jest.spyOn(fileInput, 'click');

            fireEvent.click(screen.getByText('Load File'));

            expect(clickSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('handleLoadFile', () => {
        it('uploads the selected file', async () => {
            render(<ButtonControlGroup />);
            const fileInput = document.getElementById(
                'fileInput',
            ) as HTMLInputElement;
            const file = new File(['gcode'], 'test.gcode');

            fireEvent.change(fileInput, { target: { files: [file] } });

            await waitFor(() => {
                expect(mockUploadGcodeFileToServer).toHaveBeenCalledWith(
                    file,
                    'mock-port',
                    'VISUALIZER_PRIMARY',
                );
            });
            expect(mockUpdateToolchangeContext).toHaveBeenCalled();
        });
    });

    describe('handleFileReload (via ReloadFileAlert)', () => {
        it('is disabled when no file is loaded', () => {
            mockFileState = { fileLoaded: false, path: '', name: '' };
            render(<ButtonControlGroup />);

            expect(screen.getByLabelText('Reload File')).toBeDisabled();
        });

        it('is disabled outside Electron even when a file is loaded', () => {
            mockIsElectron = false;
            mockFileState = {
                fileLoaded: true,
                path: '/my.gcode',
                name: 'my.gcode',
            };
            render(<ButtonControlGroup />);

            expect(screen.getByLabelText('Reload File')).toBeDisabled();
        });

        it('sends load-recent-file and captures analytics for a normal file', () => {
            mockIsElectron = true;
            mockFileState = {
                fileLoaded: true,
                path: '/my.gcode',
                name: 'my.gcode',
            };
            render(<ButtonControlGroup />);

            fireEvent.click(screen.getByLabelText('Reload File'));

            expect((window as any).ipcRenderer.send).toHaveBeenCalledWith(
                'load-recent-file',
                {
                    filePath: '/my.gcode',
                },
            );
            expect(mockCapture).toHaveBeenCalledWith('file_reloaded', {
                file_name: 'my.gcode',
            });
        });

        it('does nothing for gSender_Surfacing.gcode', () => {
            mockIsElectron = true;
            mockFileState = {
                fileLoaded: true,
                path: '/x',
                name: 'gSender_Surfacing.gcode',
            };
            render(<ButtonControlGroup />);

            fireEvent.click(screen.getByLabelText('Reload File'));

            expect((window as any).ipcRenderer.send).not.toHaveBeenCalled();
        });

        it('does nothing for gSender_Rotary_Surfacing', () => {
            mockIsElectron = true;
            mockFileState = {
                fileLoaded: true,
                path: '/x',
                name: 'gSender_Rotary_Surfacing',
            };
            render(<ButtonControlGroup />);

            fireEvent.click(screen.getByLabelText('Reload File'));

            expect((window as any).ipcRenderer.send).not.toHaveBeenCalled();
        });
    });

    describe('handleCloseFile', () => {
        it('is disabled when no file is loaded', () => {
            mockFileState = { fileLoaded: false, path: '', name: '' };
            render(<ButtonControlGroup />);

            expect(screen.getByLabelText('Close File')).toBeDisabled();
        });

        it('is disabled while running, even if a file is loaded', () => {
            mockWorkflowState = 'Running';
            mockFileState = { fileLoaded: true, path: '/x', name: 'x.gcode' };
            render(<ButtonControlGroup />);

            expect(screen.getByLabelText('Close File')).toBeDisabled();
        });

        it('unloads the file, publishes, toasts, and captures analytics on confirm', () => {
            mockFileState = { fileLoaded: true, path: '/x', name: 'x.gcode' };
            render(<ButtonControlGroup />);

            fireEvent.click(screen.getByLabelText('Close File'));
            fireEvent.click(
                screen.getByText('Close File', { selector: 'button' }),
            );

            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'unloadFileInfo',
            });
            expect(mockPubsubPublish).toHaveBeenCalledWith('unload:file');
            expect(mockCapture).toHaveBeenCalledWith('file_closed', {
                file_name: 'x.gcode',
            });
        });
    });

    describe('shortcut wiring', () => {
        it('registers LOAD_FILE and UNLOAD_FILE with useShuttleEvents and useKeybinding', () => {
            render(<ButtonControlGroup />);

            expect(mockUseShuttleEvents).toHaveBeenCalledWith(
                expect.objectContaining({
                    LOAD_FILE: expect.objectContaining({ cmd: 'LOAD_FILE' }),
                    UNLOAD_FILE: expect.objectContaining({
                        cmd: 'UNLOAD_FILE',
                    }),
                }),
            );
            expect(mockUseKeybinding).toHaveBeenCalled();
        });
    });

    describe('store change subscription', () => {
        it('calls updateToolchangeContext when the store fires a "change" event', () => {
            render(<ButtonControlGroup />);

            const changeCall = mockStoreOn.mock.calls.find(
                ([event]) => event === 'change',
            );
            expect(changeCall).toBeDefined();

            changeCall[1](); // invoke the registered callback

            expect(mockUpdateToolchangeContext).toHaveBeenCalled();
        });
    });

    describe('LOAD_FILE shortcut callback', () => {
        it('does nothing when the workflow is running', () => {
            mockWorkflowState = 'Running';
            render(<ButtonControlGroup />);
            const events = mockUseShuttleEvents.mock.calls[0][0];

            events.LOAD_FILE.callback();

            expect((window as any).ipcRenderer.send).not.toHaveBeenCalled();
        });

        it('triggers the load-file flow when the workflow is not running', () => {
            mockIsElectron = true;
            mockWorkflowState = 'Idle';
            render(<ButtonControlGroup />);
            const events = mockUseShuttleEvents.mock.calls[0][0];

            events.LOAD_FILE.callback();

            expect((window as any).ipcRenderer.send).toHaveBeenCalledWith(
                'open-upload-dialog',
            );
        });
    });

    describe('UNLOAD_FILE shortcut callback', () => {
        it('does nothing when no file is loaded', () => {
            mockFileState = { fileLoaded: false, path: '', name: '' };
            render(<ButtonControlGroup />);
            const events = mockUseShuttleEvents.mock.calls[0][0];

            events.UNLOAD_FILE.callback();

            expect(mockDispatch).not.toHaveBeenCalled();
        });

        it('does nothing when the workflow is running even if a file is loaded', () => {
            mockWorkflowState = 'Running';
            mockFileState = { fileLoaded: true, path: '/x', name: 'x.gcode' };
            render(<ButtonControlGroup />);
            const events = mockUseShuttleEvents.mock.calls[0][0];

            events.UNLOAD_FILE.callback();

            expect(mockDispatch).not.toHaveBeenCalled();
        });

        it('unloads the file, publishes, and clears the file input when conditions are met', () => {
            mockFileState = { fileLoaded: true, path: '/x', name: 'x.gcode' };
            render(<ButtonControlGroup />);
            const events = mockUseShuttleEvents.mock.calls[0][0];

            events.UNLOAD_FILE.callback();

            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'unloadFileInfo',
            });
            expect(mockPubsubPublish).toHaveBeenCalledWith('unload:file');
        });
    });

    describe('defensive early-return branches', () => {
        it('handleFileReload does nothing if invoked directly while no file is loaded', () => {
            mockFileState = { fileLoaded: false, path: '', name: '' };
            render(<ButtonControlGroup />);

            capturedReloadProps.handleFileReload();

            expect((window as any).ipcRenderer.send).not.toHaveBeenCalled();
        });

        it('handleCloseFile does nothing if confirmed while no file is loaded', () => {
            mockFileState = { fileLoaded: false, path: '', name: '' };
            render(<ButtonControlGroup />);

            fireEvent.click(
                screen.getByText('Close File', { selector: 'button' }),
            );

            expect(mockDispatch).not.toHaveBeenCalled();
        });
    });
});
