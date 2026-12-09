jest.mock('app/lib/controller', () => ({
    port: 'COM-TEST',
    command: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    // A couple of relayed event names, plus one from each excluded category —
    // enough for the "controller events" describe block below without pulling
    // in the real ~70-entry dispatch table.
    listeners: {
        'job:start': [],
        'job:stop': [],
        'serialport:read': [],
        'plugin:parser:match': [],
    },
}));
jest.mock('app/lib/fileupload', () => ({
    uploadGcodeFileToServer: jest.fn(async () => ({})),
}));
// Delegates to the real ImmutableStore rather than to a flat key/value fake:
// its set() deep-merges, so a write that removes a key behaves very differently
// from a plain assignment. A simplified fake would let such a write pass here
// while silently failing in the app.
jest.mock('app/store', () => {
    const ImmutableStore = require('app/lib/immutable-store').default;
    const store = new ImmutableStore({ workspace: { units: 'mm' } });
    return {
        get: jest.fn((key: string | string[], fallback: unknown) =>
            store.get(key, fallback),
        ),
        set: jest.fn((key: string | string[], value: unknown) =>
            store.set(key, value),
        ),
        replace: jest.fn((key: string | string[], value: unknown) =>
            store.replace(key, value),
        ),
        on: jest.fn(),
    };
});
jest.mock('app/store/redux', () => ({
    getState: jest.fn(() => ({ controller: {}, connection: {} })),
    subscribe: jest.fn(),
}));
jest.mock('app/constants', () => ({ VISUALIZER_PRIMARY: 'primary' }));
jest.mock('is-electron', () => ({
    __esModule: true,
    default: jest.fn(() => true),
}));

jest.mock('app/components/ConfirmationDialog/ConfirmationDialogLib', () => ({
    Confirm: jest.fn(),
}));
jest.mock('../../hooks/pluginStore', () => ({
    getSnapshot: jest.fn(() => ({
        plugins: [{ id: 'com.sienci.test-plugin', name: 'Test Plugin' }],
    })),
}));

import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
import controller from 'app/lib/controller';
import isElectron from 'is-electron';
import { toRuntimeCapabilities } from '../capabilities';
import {
    registerPluginWindow,
    unregisterPluginWindow,
} from '../plugin-permissions';
import {
    handlePluginBridgeMessage,
    handlePluginBridgeSubscription,
    releaseRuntimeParsersForSource,
} from '../pluginBridge';
import { registerPluginNavigator } from '../pluginNavigation';
import {
    initialPanelSize,
    overlayPanelRegistry,
    resolvePanelSize,
    toPanelBounds,
    type OverlayPanelHandle,
} from '../overlayPanelRegistry';

const CHANNEL = 'gsender:plugin-bridge';

const makeEvent = (
    source: object | null,
    request: { id: string; type: string; payload?: Record<string, unknown> },
) =>
    ({
        data: { channel: CHANNEL, request },
        source,
        origin: 'http://localhost',
    }) as unknown as MessageEvent;

describe('plugin bridge request gate', () => {
    const source = {} as MessageEventSource;

    afterEach(() => {
        unregisterPluginWindow(source);
    });

    it('allows a request type the plugin was granted', async () => {
        registerPluginWindow(
            source,
            // Exactly what a manifest read off disk produces: JSON arrays.
            toRuntimeCapabilities(
                JSON.parse(
                    '{"requestTypes":["workspace:get:state"],"topics":[]}',
                ),
            ),
            'com.sienci.test-plugin',
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: '1', type: 'workspace:get:state' }),
        );

        expect(response).toEqual({
            id: '1',
            ok: true,
            result: { units: 'mm' },
        });
    });

    it('denies a request type the plugin was NOT granted', async () => {
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['workspace:get:state'] }),
            'com.sienci.test-plugin',
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: '2', type: 'machine:command' }),
        );

        expect(response).toMatchObject({ id: '2', ok: false });
        expect(response?.error).toMatch(/not authorized/i);
    });

    it('denies an unregistered source outright', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent({} as MessageEventSource, {
                id: '3',
                type: 'workspace:get:state',
            }),
        );

        expect(response).toMatchObject({ id: '3', ok: false });
        expect(response?.error).toMatch(/not authorized/i);
    });

    it('passes a granted viewer:* request through to the real handler (no primary visualizer mounted in this test env)', async () => {
        registerPluginWindow(
            source,
            toRuntimeCapabilities({
                requestTypes: ['viewer:screen-to-world'],
                topics: [],
            }),
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: '4', type: 'viewer:screen-to-world' }),
        );

        // The gate let it through — this is a domain error from the handler
        // (no primary GcodeViewer registered), not an authorization error.
        expect(response).toMatchObject({ id: '4', ok: false });
        expect(response?.error).not.toMatch(/not authorized/i);
        expect(response?.error).toMatch(/visualizer is not available/i);
    });

    it.each([
        'viewer:camera:set',
        'viewer:pick:arm',
        'viewer:overlay:set',
        'machine:busy:set',
        'app:navigate',
        'file:save',
    ] as const)("denies '%s' when not granted", async (type) => {
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['workspace:get:state'] }),
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: type, type }),
        );

        expect(response).toMatchObject({ id: type, ok: false });
        expect(response?.error).toMatch(/not authorized/i);
    });
});

describe('plugin storage isolation', () => {
    const sourceA = {} as MessageEventSource;
    const sourceB = {} as MessageEventSource;

    const STORAGE_CAPABILITIES = toRuntimeCapabilities({
        requestTypes: [
            'storage:get',
            'storage:set',
            'storage:delete',
            'storage:get:all',
            'storage:set:all',
            'storage:clear',
        ],
    });

    afterEach(() => {
        unregisterPluginWindow(sourceA);
        unregisterPluginWindow(sourceB);
    });

    it("round-trips a value under the calling plugin's own namespace", async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-a',
        );

        const setResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set',
                payload: { key: 'foo', value: 123 },
            }),
        );
        expect(setResponse).toMatchObject({ id: '1', ok: true });

        const getResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '2',
                type: 'storage:get',
                payload: { key: 'foo' },
            }),
        );
        expect(getResponse).toEqual({ id: '2', ok: true, result: 123 });
    });

    it("does not leak one plugin's storage to another plugin", async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-a',
        );
        registerPluginWindow(
            sourceB,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-b',
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set',
                payload: { key: 'shared-key', value: 'plugin-a-value' },
            }),
        );

        const responseFromB = await handlePluginBridgeMessage(
            makeEvent(sourceB, {
                id: '2',
                type: 'storage:get',
                payload: { key: 'shared-key', defaultValue: 'default' },
            }),
        );

        expect(responseFromB).toEqual({ id: '2', ok: true, result: 'default' });
    });

    it('returns the provided default value for a missing key', async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-a',
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:get',
                payload: { key: 'missing', defaultValue: 'fallback' },
            }),
        );

        expect(response).toEqual({ id: '1', ok: true, result: 'fallback' });
    });

    it('removes the key from storage on delete', async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-delete',
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set',
                payload: { key: 'foo', value: 123 },
            }),
        );
        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '2',
                type: 'storage:set',
                payload: { key: 'bar', value: 'x' },
            }),
        );

        const deleteResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '3',
                type: 'storage:delete',
                payload: { key: 'foo' },
            }),
        );
        expect(deleteResponse).toMatchObject({ id: '3', ok: true });

        const getResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '4',
                type: 'storage:get',
                payload: { key: 'foo', defaultValue: 'gone' },
            }),
        );
        expect(getResponse).toEqual({ id: '4', ok: true, result: 'gone' });

        const getAllResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, { id: '5', type: 'storage:get:all' }),
        );
        expect(getAllResponse).toEqual({
            id: '5',
            ok: true,
            result: { bar: 'x' },
        });
    });

    it('replaces the whole namespace on setAll rather than merging', async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-set-all',
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set:all',
                payload: { value: { a: 1, b: 2 } },
            }),
        );
        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '2',
                type: 'storage:set:all',
                payload: { value: { c: 3 } },
            }),
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(sourceA, { id: '3', type: 'storage:get:all' }),
        );
        expect(response).toEqual({ id: '3', ok: true, result: { c: 3 } });
    });

    it('empties the namespace on clear', async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-clear',
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set',
                payload: { key: 'foo', value: 123 },
            }),
        );

        const clearResponse = await handlePluginBridgeMessage(
            makeEvent(sourceA, { id: '2', type: 'storage:clear' }),
        );
        expect(clearResponse).toMatchObject({ id: '2', ok: true });

        const response = await handlePluginBridgeMessage(
            makeEvent(sourceA, { id: '3', type: 'storage:get:all' }),
        );
        expect(response).toEqual({ id: '3', ok: true, result: {} });
    });

    it("clears only the calling plugin's namespace", async () => {
        registerPluginWindow(
            sourceA,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-clear-a',
        );
        registerPluginWindow(
            sourceB,
            STORAGE_CAPABILITIES,
            'com.sienci.plugin-clear-b',
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:set',
                payload: { key: 'kept', value: 'a-value' },
            }),
        );
        await handlePluginBridgeMessage(
            makeEvent(sourceB, {
                id: '2',
                type: 'storage:set',
                payload: { key: 'kept', value: 'b-value' },
            }),
        );

        await handlePluginBridgeMessage(
            makeEvent(sourceA, { id: '3', type: 'storage:clear' }),
        );

        const responseFromB = await handlePluginBridgeMessage(
            makeEvent(sourceB, { id: '4', type: 'storage:get:all' }),
        );
        expect(responseFromB).toEqual({
            id: '4',
            ok: true,
            result: { kept: 'b-value' },
        });
    });

    it('denies storage requests without the storage permission', async () => {
        registerPluginWindow(
            sourceA,
            toRuntimeCapabilities({ requestTypes: ['workspace:get:state'] }),
            'com.sienci.plugin-a',
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(sourceA, {
                id: '1',
                type: 'storage:get',
                payload: { key: 'foo' },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(response?.error).toMatch(/not authorized/i);
    });
});

describe('plugin parsers', () => {
    const source = {} as MessageEventSource;
    const other = {} as MessageEventSource;

    const grant = (
        win: MessageEventSource,
        pluginId: string,
        requestTypes: string[],
        topics: string[] = [],
    ) =>
        registerPluginWindow(
            win,
            toRuntimeCapabilities({ requestTypes, topics }),
            pluginId,
        );

    beforeEach(() => {
        jest.clearAllMocks();
        controller.registerPluginParsers = jest.fn(async () => ({
            registered: ['probe'],
            errors: [],
        }));
        controller.unregisterPluginParsers = jest.fn(async () => ({
            ok: true,
        }));
        controller.pluginQuery = jest.fn(async () => ({
            lines: ['ok'],
            ok: true,
        }));
    });

    afterEach(() => {
        unregisterPluginWindow(source);
        unregisterPluginWindow(other);
    });

    it('denies parser registration without machine:parser:register', async () => {
        grant(source, 'com.sienci.a', ['workspace:get:state']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec: { id: 'probe', match: { source: '^ok$' } } },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(response?.error).toMatch(/not authorized/i);
        expect(controller.registerPluginParsers).not.toHaveBeenCalled();
    });

    it('forwards a granted registration to the controller with an owner id', async () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec: { id: 'probe', match: { source: '^ok$' } } },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: true });
        const [ownerId, pluginId, specs] = (
            controller.registerPluginParsers as jest.Mock
        ).mock.calls[0];
        // Owner id is per-mount, so a remount cannot inherit the previous
        // mount's server-side parsers.
        expect(ownerId).toMatch(/^com\.sienci\.a#\d+$/);
        expect(pluginId).toBe('com.sienci.a');
        expect(specs).toEqual([{ id: 'probe', match: { source: '^ok$' } }]);
    });

    it('rejects a registration with no spec id', async () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec: { match: { source: '^ok$' } } },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(controller.registerPluginParsers).not.toHaveBeenCalled();
    });

    it('denies a registration from an unregistered source', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent({} as MessageEventSource, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec: { id: 'probe', match: { source: '^ok$' } } },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(controller.registerPluginParsers).not.toHaveBeenCalled();
    });

    it('denies machine:query without the query permission', async () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:query',
                payload: { cmd: '$$' },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(controller.pluginQuery).not.toHaveBeenCalled();
    });

    it('forwards a granted query to the controller', async () => {
        grant(source, 'com.sienci.a', ['machine:query']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:query',
                payload: { cmd: '$$', opts: { until: 'ok' } },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: true });
        expect(controller.pluginQuery).toHaveBeenCalledWith('$$', {
            until: 'ok',
        });
    });

    it('rejects a query with no command', async () => {
        grant(source, 'com.sienci.a', ['machine:query']);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: '1', type: 'machine:query', payload: {} }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(controller.pluginQuery).not.toHaveBeenCalled();
    });

    it("releases a source's runtime parsers when its iframe unmounts", async () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);
        await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec: { id: 'probe', match: { source: '^ok$' } } },
            }),
        );

        releaseRuntimeParsersForSource(source);

        expect(controller.unregisterPluginParsers).toHaveBeenCalledWith(
            expect.stringMatching(/^com\.sienci\.a#\d+$/),
        );
    });

    it('does not unregister anything for a source that registered none', () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);

        releaseRuntimeParsersForSource(source);

        expect(controller.unregisterPluginParsers).not.toHaveBeenCalled();
    });

    it('gives each mount of the same plugin a distinct owner id', async () => {
        grant(source, 'com.sienci.a', ['machine:parser:register']);
        grant(other, 'com.sienci.a', ['machine:parser:register']);

        const spec = { id: 'probe', match: { source: '^ok$' } };
        await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:parser:register',
                payload: { spec },
            }),
        );
        await handlePluginBridgeMessage(
            makeEvent(other, {
                id: '2',
                type: 'machine:parser:register',
                payload: { spec },
            }),
        );

        const owners = (
            controller.registerPluginParsers as jest.Mock
        ).mock.calls.map(([ownerId]) => ownerId);
        expect(owners[0]).not.toBe(owners[1]);
    });
});

describe('machine:command', () => {
    const source = {} as MessageEventSource;

    beforeEach(() => {
        jest.clearAllMocks();
        controller.pluginCommand = jest.fn(async () => ({ ok: true }));
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['machine:command'] }),
            'com.sienci.a',
        );
    });

    afterEach(() => {
        unregisterPluginWindow(source);
    });

    it('forwards a granted command to the controller', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:command',
                payload: { cmd: 'gcode', args: ['$$'] },
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: true });
        expect(controller.pluginCommand).toHaveBeenCalledWith('gcode', ['$$']);
    });

    it('never routes through controller.command', async () => {
        // Regression guard. controller.command() settles by passing a callback
        // through the controller's args, where the `gcode` handler destructures
        // it as `context` and hands a function to feeder.feed() — so the promise
        // hangs and the feeder gets a bad context. Keep this off that path.
        await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:command',
                payload: { cmd: 'gcode', args: ['$$'] },
            }),
        );

        expect(controller.command).not.toHaveBeenCalled();
    });

    it('defaults args to an empty array', async () => {
        await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:command',
                payload: { cmd: 'homing' },
            }),
        );

        expect(controller.pluginCommand).toHaveBeenCalledWith('homing', []);
    });

    it('rejects an empty command without touching the controller', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: '1',
                type: 'machine:command',
                payload: {},
            }),
        );

        expect(response).toMatchObject({ id: '1', ok: false });
        expect(controller.pluginCommand).not.toHaveBeenCalled();
    });
});

describe('controller events', () => {
    const CONTROLLER_CAPABILITIES = toRuntimeCapabilities({
        requestTypes: [],
        topics: ['controller'],
    });

    const makeSubscribeEvent = (
        source: MessageEventSource,
        subscribe: { id: string; topic: string },
    ) =>
        ({
            data: { channel: CHANNEL, subscribe },
            source,
            origin: 'http://localhost',
        }) as unknown as MessageEvent;

    const makeSpySource = () =>
        ({ postMessage: jest.fn() }) as unknown as MessageEventSource & {
            postMessage: jest.Mock;
        };

    // ensureHostListeners() only ever runs once (guarded by a module-level
    // flag), the first time anything subscribes — so the relay listeners are
    // installed by whichever test in this block runs first.
    const relayCallbackFor = (eventName: string) => {
        const call = (controller.addListener as jest.Mock).mock.calls.find(
            ([name]) => name === eventName,
        );
        if (!call) {
            throw new Error(
                `controller.addListener was never called for '${eventName}'`,
            );
        }
        return call[1] as (...args: unknown[]) => void;
    };

    it('relays a granted controller event to every subscriber, as { name, args }', () => {
        const source = makeSpySource();
        registerPluginWindow(source, CONTROLLER_CAPABILITIES, 'com.sienci.a');

        handlePluginBridgeSubscription(
            makeSubscribeEvent(source, { id: 'sub1', topic: 'controller' }),
        );
        source.postMessage.mockClear(); // drop the initial null-snapshot push

        relayCallbackFor('job:start')({ foo: 'bar' });

        expect(source.postMessage).toHaveBeenCalledWith(
            {
                channel: CHANNEL,
                event: {
                    id: 'sub1',
                    topic: 'controller',
                    event: { name: 'job:start', args: [{ foo: 'bar' }] },
                },
            },
            { targetOrigin: 'http://localhost' },
        );

        unregisterPluginWindow(source);
    });

    it('denies subscribing to the controller topic without the topic grant', () => {
        const source = makeSpySource();
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: [], topics: [] }),
            'com.sienci.a',
        );

        handlePluginBridgeSubscription(
            makeSubscribeEvent(source, { id: 'sub2', topic: 'controller' }),
        );

        expect(source.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                channel: CHANNEL,
                err: expect.any(Error),
            }),
            { targetOrigin: 'http://localhost' },
        );

        unregisterPluginWindow(source);
    });

    it('never wires raw firmware traffic events into the relay', () => {
        // Registered above, so the relay installation has already run by now.
        expect(
            (controller.addListener as jest.Mock).mock.calls.some(
                ([name]) => name === 'serialport:read',
            ),
        ).toBe(false);
    });

    it('does not leak plugin:parser:match into the generic controller relay', () => {
        const source = makeSpySource();
        registerPluginWindow(source, CONTROLLER_CAPABILITIES, 'com.sienci.b');

        handlePluginBridgeSubscription(
            makeSubscribeEvent(source, { id: 'sub3', topic: 'controller' }),
        );
        source.postMessage.mockClear();

        // This listener is wired unconditionally for the "parser" topic
        // (pre-existing behaviour) — it must not also reach a subscriber that
        // only subscribed to "controller".
        relayCallbackFor('plugin:parser:match')({
            pluginId: 'com.sienci.other',
            parserId: 'probe',
        });

        expect(source.postMessage).not.toHaveBeenCalled();

        unregisterPluginWindow(source);
    });
});

describe('app:navigate', () => {
    const source = {} as MessageEventSource;

    beforeEach(() => {
        jest.useFakeTimers();
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['app:navigate'] }),
            'com.sienci.test-plugin',
        );
    });

    afterEach(() => {
        unregisterPluginWindow(source);
        jest.useRealTimers();
    });

    it('replies first, then navigates on the next tick', async () => {
        const navigate = jest.fn();
        const off = registerPluginNavigator(navigate);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: 'n1',
                type: 'app:navigate',
                payload: { path: '/', replace: true },
            }),
        );

        expect(response).toEqual({ id: 'n1', ok: true, result: { ok: true } });
        expect(navigate).not.toHaveBeenCalled();
        jest.runAllTimers();
        expect(navigate).toHaveBeenCalledWith('/', { replace: true });
        off();
    });

    it.each([
        '//evil.com',
        '/\\evil.com',
        'http://evil.com',
        'javascript:alert(1)',
        'tools',
        '',
        42,
    ])('rejects path %p', async (path) => {
        const navigate = jest.fn();
        const off = registerPluginNavigator(navigate);

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: 'n2',
                type: 'app:navigate',
                payload: { path },
            }),
        );

        expect(response).toMatchObject({ id: 'n2', ok: false });
        expect(response?.error).toMatch(/in-app path/i);
        jest.runAllTimers();
        expect(navigate).not.toHaveBeenCalled();
        off();
    });

    it('errors when no navigator is registered', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: 'n3',
                type: 'app:navigate',
                payload: { path: '/' },
            }),
        );

        expect(response).toMatchObject({ id: 'n3', ok: false });
        expect(response?.error).toMatch(/not available/i);
    });
});

describe('file:save', () => {
    const source = {} as MessageEventSource;
    const payload = {
        content: 'G0 X0',
        options: { defaultFileName: 'job.nc', title: 'Save' },
    };
    const invoke = jest.fn();

    beforeEach(() => {
        invoke.mockReset();
        (window as any).ipcRenderer = { invoke };
        (isElectron as jest.Mock).mockReturnValue(true);
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['file:save'] }),
            'com.sienci.test-plugin',
        );
    });

    afterEach(() => {
        unregisterPluginWindow(source);
        delete (window as any).ipcRenderer;
    });

    it('forwards a granted save to the Electron dialog handler', async () => {
        invoke.mockResolvedValue({ success: true, message: 'Saved' });

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: 'f1', type: 'file:save', payload }),
        );

        expect(invoke).toHaveBeenCalledWith('dialog:saveFile', payload);
        expect(response).toEqual({
            id: 'f1',
            ok: true,
            result: { success: true, message: 'Saved' },
        });
    });

    it('rejects non-string content without opening a dialog', async () => {
        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: 'f2',
                type: 'file:save',
                payload: { content: 42, options: {} },
            }),
        );

        expect(invoke).not.toHaveBeenCalled();
        expect(response).toMatchObject({
            id: 'f2',
            ok: true,
            result: { success: false },
        });
    });

    const mockClick = () =>
        jest
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(() => {});

    // Lets a test choose how the user answers the (mocked) host dialog.
    const answerDialog = (answer: 'confirm' | 'cancel') =>
        (Confirm as jest.Mock).mockImplementation((opts) =>
            answer === 'confirm' ? opts.onConfirm() : opts.onClose(),
        );

    beforeEach(() => {
        (Confirm as jest.Mock).mockReset();
        URL.createObjectURL = jest.fn(() => 'blob:x');
        URL.revokeObjectURL = jest.fn();
    });

    it('asks the user to confirm a browser download before saving', async () => {
        (isElectron as jest.Mock).mockReturnValue(false);
        answerDialog('confirm');
        const click = mockClick();

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: 'f4', type: 'file:save', payload }),
        );

        const opts = (Confirm as jest.Mock).mock.calls[0][0];
        expect(opts.content).toContain('Test Plugin');
        expect(opts.content).toContain('job.nc');
        expect(click).toHaveBeenCalled();
        expect(response).toMatchObject({ ok: true, result: { success: true } });
        click.mockRestore();
    });

    it('does not download when the user cancels the browser prompt', async () => {
        (isElectron as jest.Mock).mockReturnValue(false);
        answerDialog('cancel');
        const click = mockClick();

        const response = await handlePluginBridgeMessage(
            makeEvent(source, { id: 'f5', type: 'file:save', payload }),
        );

        expect(click).not.toHaveBeenCalled();
        expect(response).toMatchObject({
            ok: true,
            result: { success: false, message: 'Save cancelled' },
        });
        click.mockRestore();
    });

    it('rejects a second browser save while a prompt is still open', async () => {
        (isElectron as jest.Mock).mockReturnValue(false);
        let confirmFirst: () => void = () => {};
        (Confirm as jest.Mock).mockImplementationOnce((opts) => {
            confirmFirst = opts.onConfirm;
        });
        const click = mockClick();

        const first = handlePluginBridgeMessage(
            makeEvent(source, { id: 'f6', type: 'file:save', payload }),
        );
        const second = await handlePluginBridgeMessage(
            makeEvent(source, { id: 'f7', type: 'file:save', payload }),
        );

        expect(second).toMatchObject({
            ok: true,
            result: { success: false, message: 'A save is already pending' },
        });
        expect(Confirm).toHaveBeenCalledTimes(1);

        confirmFirst();
        await first;
        click.mockRestore();
    });

    it('never shows the host prompt in Electron (the native dialog is the consent)', async () => {
        invoke.mockResolvedValue({ success: true, message: 'Saved' });

        await handlePluginBridgeMessage(
            makeEvent(source, { id: 'f8', type: 'file:save', payload }),
        );

        expect(Confirm).not.toHaveBeenCalled();
        expect(invoke).toHaveBeenCalledWith('dialog:saveFile', payload);
    });

    it('falls back to a browser download outside Electron, using only the base name', async () => {
        (isElectron as jest.Mock).mockReturnValue(false);
        answerDialog('confirm');
        URL.createObjectURL = jest.fn(() => 'blob:x');
        URL.revokeObjectURL = jest.fn();
        const click = jest
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(() => {});
        const setAttribute = jest.spyOn(
            HTMLAnchorElement.prototype,
            'setAttribute',
        );

        const response = await handlePluginBridgeMessage(
            makeEvent(source, {
                id: 'f3',
                type: 'file:save',
                payload: {
                    content: 'G0',
                    options: { defaultFileName: '../../evil.nc' },
                },
            }),
        );

        expect(invoke).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalled();
        expect(setAttribute).toHaveBeenCalledWith('download', 'evil.nc');
        expect(response).toMatchObject({ ok: true, result: { success: true } });
        click.mockRestore();
        setAttribute.mockRestore();
    });
});

describe('panel:*', () => {
    const PANEL_TYPES = [
        'panel:get:bounds',
        'panel:set:size',
        'panel:reset:size',
        'panel:maximize',
        'panel:close',
    ];

    const makeSpySource = () =>
        ({ postMessage: jest.fn() }) as unknown as MessageEventSource & {
            postMessage: jest.Mock;
        };

    // A minimal stand-in for the OverlayPanel component: real clamp/bounds
    // helpers over a fixed 800x600 visualizer area.
    const mountFakePanel = (pluginId: string) => {
        const max = { width: 800, height: 600 };
        let size = initialPanelSize(undefined, undefined);
        const close = jest.fn();
        const apply = (next: typeof size) => {
            size = next;
            overlayPanelRegistry.notify(pluginId);
            return toPanelBounds(size, max);
        };
        const handle: OverlayPanelHandle = {
            getBounds: () => toPanelBounds(size, max),
            setSize: (req) => apply(resolvePanelSize(req, size, max)),
            resetSize: () => apply(initialPanelSize(undefined, undefined)),
            maximize: () =>
                apply(
                    resolvePanelSize(
                        { width: max.width, height: 'full' },
                        size,
                        max,
                    ),
                ),
            close,
        };
        overlayPanelRegistry.register(pluginId, handle);
        return {
            close,
            unmount: () => overlayPanelRegistry.unregister(pluginId, handle),
        };
    };

    const sources: MessageEventSource[] = [];
    const grant = (pluginId: string, topics: string[] = []) => {
        const source = makeSpySource();
        sources.push(source);
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: PANEL_TYPES, topics }),
            pluginId,
        );
        return source;
    };

    afterEach(() => {
        sources.splice(0).forEach((s) => unregisterPluginWindow(s));
    });

    const send = (
        source: MessageEventSource,
        type: string,
        payload?: Record<string, unknown>,
    ) => handlePluginBridgeMessage(makeEvent(source, { id: type, type, payload }));

    it('denies panel requests when not granted', async () => {
        const source = makeSpySource();
        sources.push(source);
        registerPluginWindow(
            source,
            toRuntimeCapabilities({ requestTypes: ['workspace:get:state'] }),
            'com.sienci.a',
        );
        const response = await send(source, 'panel:set:size', { width: 400 });
        expect(response?.error).toMatch(/not authorized/i);
    });

    it('reports closed bounds and rejects mutations when no panel is open', async () => {
        const source = grant('com.sienci.a');

        const bounds = await send(source, 'panel:get:bounds');
        expect(bounds).toMatchObject({
            ok: true,
            result: { open: false, width: 0, height: 0 },
        });

        for (const type of PANEL_TYPES.slice(1)) {
            const response = await send(source, type, { width: 400 });
            expect(response).toMatchObject({ ok: false });
            expect(response?.error).toMatch(/panel is not open/i);
        }
    });

    it('clamps setSize to [min, max] and supports full height', async () => {
        const source = grant('com.sienci.a');
        const panel = mountFakePanel('com.sienci.a');

        expect((await send(source, 'panel:get:bounds'))?.result).toEqual({
            open: true,
            width: 320,
            height: 600,
            maxWidth: 800,
            maxHeight: 600,
            minWidth: 200,
            minHeight: 120,
        });

        expect(
            (await send(source, 'panel:set:size', { width: 50, height: 9999 }))
                ?.result,
        ).toMatchObject({ width: 200, height: 600 });

        expect(
            (await send(source, 'panel:set:size', { width: 450.4 }))?.result,
        ).toMatchObject({ width: 450, height: 600 });

        expect(
            (await send(source, 'panel:set:size', { height: 300 }))?.result,
        ).toMatchObject({ width: 450, height: 300 });

        expect(
            (await send(source, 'panel:set:size', { height: 'full' }))?.result,
        ).toMatchObject({ height: 600 });

        expect((await send(source, 'panel:maximize'))?.result).toMatchObject({
            width: 800,
            height: 600,
        });
        expect((await send(source, 'panel:reset:size'))?.result).toMatchObject(
            { width: 320, height: 600 },
        );

        expect(await send(source, 'panel:close')).toMatchObject({ ok: true });
        expect(panel.close).toHaveBeenCalled();

        panel.unmount();
    });

    it.each([
        [{}],
        [{ width: -1 }],
        [{ width: 'wide' }],
        [{ height: Number.NaN }],
        [{ height: 'auto' }],
    ])('rejects an invalid setSize payload %j', async (payload) => {
        const source = grant('com.sienci.a');
        const panel = mountFakePanel('com.sienci.a');

        const response = await send(source, 'panel:set:size', payload);
        expect(response).toMatchObject({ ok: false });

        panel.unmount();
    });

    it("pushes 'panel' topic updates only to the owning plugin", () => {
        const a = grant('com.sienci.a', ['panel']);
        const b = grant('com.sienci.b', ['panel']);
        const subscribe = (source: MessageEventSource, id: string) =>
            handlePluginBridgeSubscription({
                data: { channel: CHANNEL, subscribe: { id, topic: 'panel' } },
                source,
                origin: 'http://localhost',
            } as unknown as MessageEvent);

        subscribe(a, 'subA');
        subscribe(b, 'subB');
        // Initial snapshot: closed for both.
        expect(
            (a as unknown as { postMessage: jest.Mock }).postMessage.mock
                .calls[0][0].update.snapshot,
        ).toMatchObject({ open: false });
        (a as unknown as { postMessage: jest.Mock }).postMessage.mockClear();
        (b as unknown as { postMessage: jest.Mock }).postMessage.mockClear();

        const panel = mountFakePanel('com.sienci.a');

        expect(
            (a as unknown as { postMessage: jest.Mock }).postMessage,
        ).toHaveBeenCalledWith(
            {
                channel: CHANNEL,
                update: {
                    id: 'subA',
                    topic: 'panel',
                    snapshot: expect.objectContaining({
                        open: true,
                        width: 320,
                    }),
                },
            },
            { targetOrigin: 'http://localhost' },
        );
        expect(
            (b as unknown as { postMessage: jest.Mock }).postMessage,
        ).not.toHaveBeenCalled();

        panel.unmount();
        handlePluginBridgeSubscription({
            data: { channel: CHANNEL, unsubscribe: { id: 'subA' } },
        } as unknown as MessageEvent);
        handlePluginBridgeSubscription({
            data: { channel: CHANNEL, unsubscribe: { id: 'subB' } },
        } as unknown as MessageEvent);
    });
});
