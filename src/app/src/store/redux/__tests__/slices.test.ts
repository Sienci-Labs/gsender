/**
 * Tests for the small Redux store slices
 *
 * The Redux store holds app-wide state. Each "slice" is one part of it,
 * with a starting value and actions that change it.
 * - connection: port, baud rate, connected or not, list of ports
 * - console: command history (up to 300)
 * - shortcuts: shuttle status
 * - gSenderInfo: release notes / update available
 * - visualizer: which visualizer is shown, job overrides toggle
 * - pluginState: a plugin can mark the machine "busy" with a label
 * - jobQueue: the queued jobs stitched into one file
 * - helper: wizard / info helper panels open, closed, minimized
 * - preferences: shortcuts, IP list, notifications, accessibility
 * - fileInfo: the loaded G-code file and its details
 *
 * The controller slice is bigger and has its own file.
 */

import connection, {
    closeConnection,
    listPorts,
    openConnection,
    scanNetwork,
    setConnectionState,
} from 'app/store/redux/slices/connection.slice';
import consoleSlice, {
    addToInputHistory,
    setInputHistory,
} from 'app/store/redux/slices/console.slice';
import fileInfo, {
    unloadFileInfo,
    updateFileContent,
    updateFileInfo,
    updateFileProcessing,
    updateFileRenderState,
} from 'app/store/redux/slices/fileInfo.slice';
import gSenderInfo, {
    updateReleaseNotes,
} from 'app/store/redux/slices/gSenderInfo.slice';
import helper, {
    disableInfoHelper,
    disableWizard,
    enableInfoHelper,
    enableWizard,
    toggleInfoHelperVisibility,
    toggleWizardVisibility,
    unloadHelperInfo,
} from 'app/store/redux/slices/helper.slice';
import jobQueue, {
    clearJobQueue,
    setJobQueue,
} from 'app/store/redux/slices/jobQueue.slice';
import pluginState, {
    setPluginBusy,
} from 'app/store/redux/slices/pluginState.slice';
import preferences, {
    addNotification,
    clearNotifications,
    holdShortcuts,
    readAllNotifications,
    removeNotification,
    setIpList,
    setNotifications,
    setShortcutsList,
    unholdShortcuts,
    updateAccessibility,
} from 'app/store/redux/slices/preferences.slice';
import shortcuts, {
    updateShuttleStatus,
} from 'app/store/redux/slices/shortcuts.slice';
import visualizer, {
    setCurrentVisualizer,
    updateJobOverrides,
} from 'app/store/redux/slices/visualizer.slice';

// ─── Mocks ───────────────────────────────────────────────────────────
// preferences reads saved settings when it loads
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: jest.fn((_key: string, fallback: unknown) => fallback),
        set: jest.fn(),
    },
}));
const mockSettings = require('app/store').default;
// keys read when the preferences slice loaded (before any test runs)
const keysReadAtLoad = mockSettings.get.mock.calls.map((c: any[]) => c[0]);

jest.mock('app/lib/gcamMetadata', () => ({
    parseGcamMetadata: jest.fn(() => ({ tool: 'from-metadata' })),
}));
const { parseGcamMetadata: mockParseGcam } = require('app/lib/gcamMetadata');

// Starting value of a slice
const start = (reducer: (s: any, a: any) => any) =>
    reducer(undefined, { type: '@@init' });

beforeEach(() => {
    jest.clearAllMocks();
});

//----------------------------------//
// ─── connection ──────────────────//
//----------------------------------//

describe('connection slice', () => {
    it('starts disconnected with no ports', () => {
        expect(start(connection)).toEqual({
            isConnected: false,
            isScanning: false,
            port: null,
            baudrate: '',
            ports: [],
            unrecognizedPorts: [],
            networkPorts: [],
            err: '',
        });
    });

    it('openConnection saves the port and baud rate', () => {
        const state = connection(
            start(connection),
            openConnection({
                port: 'COM3',
                baudrate: '115200',
                isConnected: true,
            }),
        );

        expect(state.port).toBe('COM3');
        expect(state.baudrate).toBe('115200');
        expect(state.isConnected).toBe(true);
    });

    it('openConnection stays connected if it already was', () => {
        const connected = { ...start(connection), isConnected: true };

        const state = connection(
            connected,
            openConnection({
                port: 'COM4',
                baudrate: '250000',
                isConnected: false,
            }),
        );

        expect(state.isConnected).toBe(true);
        expect(state.port).toBe('COM4');
    });

    it('setConnectionState changes only the connected flag', () => {
        const state = connection(
            start(connection),
            setConnectionState({ isConnected: true }),
        );
        expect(state.isConnected).toBe(true);
        expect(state.port).toBeNull();
    });

    it('closeConnection clears the port but keeps the baud rate', () => {
        const open = connection(
            start(connection),
            openConnection({
                port: 'COM3',
                baudrate: '115200',
                isConnected: true,
            }),
        );

        const state = connection(open, closeConnection());

        expect(state.port).toBeNull();
        expect(state.isConnected).toBe(false);
        expect(state.baudrate).toBe('115200');
    });

    it('listPorts saves all three port lists', () => {
        const usb = [{ port: 'COM3' }];
        const unknown = [{ port: 'COM9' }];
        const network = [{ port: '192.168.1.5' }];

        const state = connection(
            start(connection),
            listPorts({
                ports: usb,
                unrecognizedPorts: unknown,
                networkPorts: network,
            } as any),
        );

        expect(state.ports).toEqual(usb);
        expect(state.unrecognizedPorts).toEqual(unknown);
        expect(state.networkPorts).toEqual(network);
    });

    it('scanNetwork sets the scanning flag', () => {
        const state = connection(
            start(connection),
            scanNetwork({ isScanning: true }),
        );
        expect(state.isScanning).toBe(true);
    });
});

//----------------------------------//
// ─── console ─────────────────────//
//----------------------------------//

describe('console slice', () => {
    it('starts with no history', () => {
        expect(start(consoleSlice)).toEqual({ inputHistory: [] });
    });

    it('addToInputHistory adds to the end', () => {
        let state = consoleSlice(start(consoleSlice), addToInputHistory('$X'));
        state = consoleSlice(state, addToInputHistory('G28'));

        expect(state.inputHistory).toEqual(['$X', 'G28']);
    });

    it('keeps only the last 300 commands when adding', () => {
        const full = {
            inputHistory: Array.from({ length: 300 }, (_, i) => `cmd ${i}`),
        };

        const state = consoleSlice(full, addToInputHistory('new'));

        expect(state.inputHistory).toHaveLength(300);
        expect(state.inputHistory[0]).toBe('cmd 1');
        expect(state.inputHistory[299]).toBe('new');
    });

    it('setInputHistory replaces the list, keeping the last 300', () => {
        const long = Array.from({ length: 350 }, (_, i) => `cmd ${i}`);

        const state = consoleSlice(start(consoleSlice), setInputHistory(long));

        expect(state.inputHistory).toHaveLength(300);
        expect(state.inputHistory[0]).toBe('cmd 50');
    });
});

//----------------------------------//
// ─── shortcuts / gSenderInfo ─────//
//----------------------------------//

describe('shortcuts slice', () => {
    it('starts not finished and saves the shuttle status', () => {
        expect(start(shortcuts)).toEqual({ isFinished: false });

        const state = shortcuts(
            start(shortcuts),
            updateShuttleStatus({ isFinished: true }),
        );
        expect(state.isFinished).toBe(true);
    });

    // NOTE for Kevin: this slice is named 'gSenderInfo' (copied from the
    // gSenderInfo slice), so its action type starts with "gSenderInfo/".
    it('uses the name "gSenderInfo" in its action type (copy-paste)', () => {
        expect(updateShuttleStatus({ isFinished: true }).type).toBe(
            'gSenderInfo/updateShuttleStatus',
        );
    });
});

describe('gSenderInfo slice', () => {
    it('starts with no update', () => {
        expect(start(gSenderInfo)).toEqual({
            releaseNotes: { version: '', releaseNotes: '', releaseDate: '' },
            hasUpdate: false,
        });
    });

    it('updateReleaseNotes saves the notes and flags an update', () => {
        const notes = {
            version: '1.5.0',
            releaseNotes: 'New things',
            releaseDate: '2026-12-01',
        };

        const state = gSenderInfo(
            start(gSenderInfo),
            updateReleaseNotes(notes),
        );

        expect(state.hasUpdate).toBe(true);
        expect(state.releaseNotes).toEqual(notes);
    });
});

//----------------------------------//
// ─── visualizer ──────────────────//
//----------------------------------//

describe('visualizer slice', () => {
    it('starts on the main visualizer with overrides off', () => {
        expect(start(visualizer)).toEqual({
            activeVisualizer: 'VISUALIZER_PRIMARY',
            jobOverrides: { isChecked: false, toggleStatus: 'jobStatus' },
        });
    });

    it('setCurrentVisualizer changes the visualizer', () => {
        const state = visualizer(
            start(visualizer),
            setCurrentVisualizer('VISUALIZER_SECONDARY'),
        );
        expect(state.activeVisualizer).toBe('VISUALIZER_SECONDARY');
    });

    it('updateJobOverrides replaces the overrides', () => {
        const overrides = { isChecked: true, toggleStatus: 'overrides' };

        const state = visualizer(
            start(visualizer),
            updateJobOverrides(overrides as any),
        );

        expect(state.jobOverrides).toEqual(overrides);
    });
});

//----------------------------------//
// ─── pluginState ─────────────────//
//----------------------------------//

describe('pluginState slice', () => {
    it('starts not busy', () => {
        expect(start(pluginState)).toEqual({ busy: false, label: null });
    });

    it('marks busy with a label', () => {
        const state = pluginState(
            start(pluginState),
            setPluginBusy({ busy: true, label: 'Screw Spot' }),
        );
        expect(state).toEqual({ busy: true, label: 'Screw Spot' });
    });

    it('marks busy with no label', () => {
        const state = pluginState(
            start(pluginState),
            setPluginBusy({ busy: true }),
        );
        expect(state).toEqual({ busy: true, label: null });
    });

    it('clears the label when no longer busy', () => {
        const busy = { busy: true, label: 'Screw Spot' };

        const state = pluginState(
            busy,
            setPluginBusy({ busy: false, label: 'ignored' }),
        );

        expect(state).toEqual({ busy: false, label: null });
    });
});

//----------------------------------//
// ─── jobQueue ────────────────────//
//----------------------------------//

describe('jobQueue slice', () => {
    const entries = [
        { name: 'a.nc', startLine: 0 },
        { name: 'b.nc', startLine: 120 },
    ] as any;

    it('starts empty and inactive', () => {
        expect(start(jobQueue)).toEqual({
            active: false,
            fileName: '',
            entries: [],
        });
    });

    it('setJobQueue turns it on with the file and entries', () => {
        const state = jobQueue(
            start(jobQueue),
            setJobQueue({ fileName: 'queue.nc', entries }),
        );

        expect(state).toEqual({ active: true, fileName: 'queue.nc', entries });
    });

    it('clearJobQueue goes back to empty', () => {
        const full = jobQueue(
            start(jobQueue),
            setJobQueue({ fileName: 'queue.nc', entries }),
        );

        expect(jobQueue(full, clearJobQueue())).toEqual(start(jobQueue));
    });
});

//----------------------------------//
// ─── helper ──────────────────────//
//----------------------------------//

describe('helper slice', () => {
    it('starts with both panels off and minimized', () => {
        expect(start(helper)).toEqual({
            wizardActive: false,
            infoHelperActive: false,
            wizardMinimized: true,
            infoHelperMinimized: true,
            title: 'Helper',
            metadata: {},
        });
    });

    it('enableWizard opens the wizard', () => {
        const state = helper(start(helper), enableWizard());

        expect(state.wizardActive).toBe(true);
        expect(state.wizardMinimized).toBe(false);
        expect(state.infoHelperActive).toBe(false);
    });

    it('disableWizard closes and minimizes it', () => {
        const open = helper(start(helper), enableWizard());

        const state = helper(open, disableWizard());

        expect(state.wizardActive).toBe(false);
        expect(state.wizardMinimized).toBe(true);
    });

    it('enableInfoHelper opens the info helper', () => {
        const state = helper(start(helper), enableInfoHelper());

        expect(state.infoHelperActive).toBe(true);
        expect(state.infoHelperMinimized).toBe(false);
        expect(state.wizardActive).toBe(false);
    });

    it('disableInfoHelper closes and minimizes it', () => {
        const open = helper(start(helper), enableInfoHelper());

        const state = helper(open, disableInfoHelper());

        expect(state.infoHelperActive).toBe(false);
        expect(state.infoHelperMinimized).toBe(true);
    });

    it('toggleWizardVisibility flips minimized', () => {
        let state = helper(start(helper), toggleWizardVisibility());
        expect(state.wizardMinimized).toBe(false);

        state = helper(state, toggleWizardVisibility());
        expect(state.wizardMinimized).toBe(true);
    });

    it('toggleInfoHelperVisibility flips minimized', () => {
        let state = helper(start(helper), toggleInfoHelperVisibility());
        expect(state.infoHelperMinimized).toBe(false);

        state = helper(state, toggleInfoHelperVisibility());
        expect(state.infoHelperMinimized).toBe(true);
    });

    it('unloadHelperInfo resets everything', () => {
        let state = helper(start(helper), enableWizard());
        state = helper(state, enableInfoHelper());

        expect(helper(state, unloadHelperInfo())).toEqual(start(helper));
    });
});

//----------------------------------//
// ─── preferences ─────────────────//
//----------------------------------//

describe('preferences slice', () => {
    const note = (id: string, status = 'Unread') =>
        ({ id, status, message: `note ${id}` }) as any;

    it('starts with saved shortcuts and default accessibility', () => {
        const state = start(preferences);

        expect(state.shortcuts).toEqual({ list: {}, shouldHold: false });
        expect(state.ipList).toEqual([]);
        expect(state.notifications).toEqual([]);
        expect(state.accessibility.statusAnnouncements).toBe(true);
        expect(state.accessibility.jobProgressIncrement).toBe(10);
        expect(state.accessibility.audioCues.enabled).toBe(false);
    });

    it('reads shortcuts and accessibility from saved settings', () => {
        expect(keysReadAtLoad).toEqual(
            expect.arrayContaining(['commandKeys', 'workspace.accessibility']),
        );
    });

    it('setShortcutsList replaces the shortcut list', () => {
        const list = { jog: { keys: 'up' } } as any;
        const state = preferences(start(preferences), setShortcutsList(list));
        expect(state.shortcuts.list).toEqual(list);
    });

    it('holdShortcuts / unholdShortcuts pause and resume shortcuts', () => {
        let state = preferences(start(preferences), holdShortcuts());
        expect(state.shortcuts.shouldHold).toBe(true);

        state = preferences(state, unholdShortcuts());
        expect(state.shortcuts.shouldHold).toBe(false);
    });

    it('setIpList saves the network addresses', () => {
        const ips = [{ address: '192.168.1.5' }] as any;
        const state = preferences(start(preferences), setIpList(ips));
        expect(state.ipList).toEqual(ips);
    });

    describe('notifications', () => {
        it('addNotification adds to the end', () => {
            let state = preferences(
                start(preferences),
                addNotification(note('1')),
            );
            state = preferences(state, addNotification(note('2')));

            expect(state.notifications.map((n: any) => n.id)).toEqual([
                '1',
                '2',
            ]);
        });

        it('removeNotification removes by id', () => {
            const state = preferences(
                {
                    ...start(preferences),
                    notifications: [note('1'), note('2')],
                },
                removeNotification('1'),
            );
            expect(state.notifications.map((n: any) => n.id)).toEqual(['2']);
        });

        it('readAllNotifications marks every one as Read', () => {
            const state = preferences(
                {
                    ...start(preferences),
                    notifications: [note('1'), note('2')],
                },
                readAllNotifications(),
            );
            expect(state.notifications.map((n: any) => n.status)).toEqual([
                'Read',
                'Read',
            ]);
        });

        it('clearNotifications empties the list', () => {
            const state = preferences(
                { ...start(preferences), notifications: [note('1')] },
                clearNotifications(),
            );
            expect(state.notifications).toEqual([]);
        });

        it('setNotifications replaces the list', () => {
            const state = preferences(
                start(preferences),
                setNotifications([note('9')]),
            );
            expect(state.notifications.map((n: any) => n.id)).toEqual(['9']);
        });
    });

    it('updateAccessibility merges the change and saves it', () => {
        const state = preferences(
            start(preferences),
            updateAccessibility({ focusRings: true }),
        );

        expect(state.accessibility.focusRings).toBe(true);
        expect(state.accessibility.statusAnnouncements).toBe(true);
        expect(mockSettings.set).toHaveBeenCalledWith(
            'workspace.accessibility',
            expect.objectContaining({ focusRings: true }),
        );
    });
});

//----------------------------------//
// ─── fileInfo ────────────────────//
//----------------------------------//

describe('fileInfo slice', () => {
    it('starts with no file', () => {
        const state = start(fileInfo);

        expect(state.fileLoaded).toBe(false);
        expect(state.fileProcessing).toBe(false);
        expect(state.name).toBeNull();
        expect(state.fileModal).toBe('mm');
        expect(state.bbox.max).toEqual({ x: 0, y: 0, z: 0, a: 0 });
        expect(state.gcamMetadata).toBeNull();
    });

    it('updateFileInfo saves the details and marks the file loaded', () => {
        const processing = { ...start(fileInfo), fileProcessing: true };

        const state = fileInfo(
            processing,
            updateFileInfo({ total: 1200, estimatedTime: 300 }),
        );

        expect(state.total).toBe(1200);
        expect(state.estimatedTime).toBe(300);
        expect(state.fileLoaded).toBe(true);
        expect(state.fileProcessing).toBe(false);
    });

    it('updateFileInfo fills in missing parts of the bounding box', () => {
        const min = { x: -5, y: -5, z: -2, a: 0 };

        const state = fileInfo(
            start(fileInfo),
            updateFileInfo({ bbox: { min } as any }),
        );

        expect(state.bbox.min).toEqual(min);
        expect(state.bbox.max).toEqual({ x: 0, y: 0, z: 0, a: 0 });
        expect(state.bbox.delta).toEqual({ x: 0, y: 0, z: 0, a: 0 });
    });

    it('updateFileInfo keeps the old box when no box is given', () => {
        const box = {
            min: { x: 1, y: 1, z: 1, a: 0 },
            max: { x: 2, y: 2, z: 2, a: 0 },
            delta: { x: 1, y: 1, z: 1, a: 0 },
        };
        const withBox = { ...start(fileInfo), bbox: box };

        const state = fileInfo(withBox, updateFileInfo({ total: 5 }));

        expect(state.bbox).toEqual(box);
    });

    it('updateFileContent saves the text and reads its metadata', () => {
        const state = fileInfo(
            start(fileInfo),
            updateFileContent({ content: 'G0 X0', name: 'part.nc', size: 5 }),
        );

        expect(state.fileLoaded).toBe(true);
        expect(state.content).toBe('G0 X0');
        expect(state.name).toBe('part.nc');
        expect(state.size).toBe(5);
        expect(mockParseGcam).toHaveBeenCalledWith('G0 X0');
        expect(state.gcamMetadata).toEqual({ tool: 'from-metadata' });
    });

    it('updateFileProcessing sets the processing flag', () => {
        const state = fileInfo(
            start(fileInfo),
            updateFileProcessing({ fileProcessing: true }),
        );
        expect(state.fileProcessing).toBe(true);
    });

    it('updateFileRenderState sets the render state', () => {
        const state = fileInfo(
            start(fileInfo),
            updateFileRenderState({ renderState: 'RENDER_RENDERED' }),
        );
        expect(state.renderState).toBe('RENDER_RENDERED');
    });

    it('unloadFileInfo goes back to no file', () => {
        const loaded = fileInfo(
            start(fileInfo),
            updateFileContent({ content: 'G0', name: 'a.nc', size: 2 }),
        );

        expect(fileInfo(loaded, unloadFileInfo())).toEqual(start(fileInfo));
    });
});
