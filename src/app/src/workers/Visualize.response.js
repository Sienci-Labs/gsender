import {
    LIGHTWEIGHT_OPTIONS,
    RENDER_RENDERED,
    VISUALIZER_SECONDARY,
} from 'app/constants';
import {
    getOutOfRangeTools,
    getRackConfig,
} from 'app/features/ATC/utils/ATCFunctions.ts';
import { setLastWorkerGeometry } from 'app/features/Visualizer/lastWorkerGeometry';
import { i18n } from 'app/i18n';
import controller from 'app/lib/controller';
import { toast } from 'app/lib/toaster';
import store from 'app/store';
import { store as reduxStore } from 'app/store/redux';
import _get from 'lodash/get';
import isNumber from 'lodash/isNumber';
import pubsub from 'pubsub-js';
import {
    updateFileInfo,
    updateFileProcessing,
    updateFileRenderState,
} from '../store/redux/slices/fileInfo.slice';

const VIS_PROFILE_LAST_KEY = '__vizProfile';
const VIS_PROFILE_RUNS_KEY = '__vizRuns';
const VIS_PROFILE_MAX_RUNS = 50;

const storeVisualizerProfile = (profile) => {
    const root =
        typeof window !== 'undefined'
            ? window
            : typeof globalThis !== 'undefined'
              ? globalThis
              : null;
    if (!root) {
        return;
    }

    const snapshot = {
        ts: new Date().toISOString(),
        ...profile,
    };

    root[VIS_PROFILE_LAST_KEY] = snapshot;

    const runs = Array.isArray(root[VIS_PROFILE_RUNS_KEY])
        ? root[VIS_PROFILE_RUNS_KEY]
        : [];
    runs.push(snapshot);
    if (runs.length > VIS_PROFILE_MAX_RUNS) {
        runs.shift();
    }
    root[VIS_PROFILE_RUNS_KEY] = runs;
};

const VISUALIZE_MESSAGE_TYPE = {
    PROGRESS: 'progress',
    GEOMETRY_READY: 'geometryReady',
    METADATA_READY: 'metadataReady',
};

let activeVisualizeJobId = 0;

export const setActiveVisualizeJobId = (jobId) => {
    const next = Number(jobId);
    if (Number.isFinite(next) && next > 0) {
        activeVisualizeJobId = next;
    }
};

const isStaleJobMessage = (jobId) => {
    const incoming = Number(jobId);
    if (!Number.isFinite(incoming) || incoming <= 0) {
        return false;
    }
    if (!Number.isFinite(activeVisualizeJobId) || activeVisualizeJobId <= 0) {
        return false;
    }
    return incoming !== activeVisualizeJobId;
};

const logProfile = (profile) => {
    if (!profile) {
        return;
    }
    const { durationsMs, bytes, counts, heap, vm } = profile;
    const profileSnapshot = {
        durationsMs,
        bytes,
        counts,
        heap,
        vm,
    };
    storeVisualizerProfile(profileSnapshot);
    console.groupCollapsed('[Visualizer Profile] Parse + Memory Summary');
    if (durationsMs) {
        console.table(durationsMs);
    }
    if (bytes) {
        console.table(bytes);
    }
    if (counts) {
        console.table(counts);
    }
    if (vm) {
        console.table(vm);
    }
    const transferBytes = bytes?.transfer_total_bytes ?? 0;
    const heapPeak = heap?.peak ?? null;
    console.info(
        `[Visualizer Profile] transfer=${transferBytes} bytes, peakHeap=${heapPeak}, heapSupported=${heap?.supported}`,
    );
    console.info(
        '[Visualizer Profile] copy(window.__vizProfile) for latest, copy(window.__vizRuns) for history',
    );
    console.groupEnd();
};

// Seed the [xmin]..[zmax] macro/outline variables from the parsed file's
// bbox. The viewer overwrites these with its own once it renders, but when it
// doesn't (lightweight mode, or the geometry arrives while a secondary preview
// is active) they'd otherwise stay at 0.
const setContextBBox = (bbox) => {
    if (!bbox?.min || !bbox?.max) {
        return;
    }
    controller.context = {
        ...controller.context,
        xmin: bbox.min.x ?? 0,
        xmax: bbox.max.x ?? 0,
        ymin: bbox.min.y ?? 0,
        ymax: bbox.max.y ?? 0,
        zmin: bbox.min.z ?? 0,
        zmax: bbox.max.z ?? 0,
    };
};

const handleGeometryReady = (data) => {
    const info = data.info || {};
    const parsedDataPreview = data.parsedData || {
        info,
        invalidLines: info.invalidLines || [],
        invalidLineCount: info.invalidLineCount ?? 0,
    };

    pubsub.publish('file:toolchanges', {
        toolEvents: _get(parsedDataPreview, 'info.spindleToolEvents', {}),
        total: _get(parsedDataPreview, 'info.total', 0),
    });

    const atcSettings = _get(reduxStore.getState(), 'controller.settings', {});
    const atcAvailable = _get(atcSettings, 'info.NEWOPT.ATC', '0') === '1';
    const { toolTableSize, hasToolTable } = getRackConfig(atcSettings);
    const toolSet = _get(parsedDataPreview, 'info.toolSet', []);
    // If ATC isn't available, the user is on some other tool-change avenue
    // and can't use the Tool Timeline's remap button anyway - skip the check.
    const outOfRangeTools = atcAvailable
        ? getOutOfRangeTools(toolSet, toolTableSize, hasToolTable)
        : [];

    if (outOfRangeTools.length > 0) {
        const list = outOfRangeTools.map((n) => `T${n}`).join(', ');
        toast.warning(
            i18n.t('notifications:atc.toolsOutOfRange', {
                count: outOfRangeTools.length,
                list,
                size: toolTableSize,
            }),
        );
    }

    const estimatePayload = {
        ...info,
        fileProcessing: false,
    };

    if (data.visualizer !== VISUALIZER_SECONDARY) {
        reduxStore.dispatch(updateFileInfo(estimatePayload));
        setContextBBox(info.bbox);
    }

    reduxStore.dispatch(updateFileProcessing({ fileProcessing: false }));

    const fileLoadPayload = {
        ...data,
        parsedData: parsedDataPreview,
    };

    // Park the geometry so UI opened after load (e.g. the step-through modal)
    // can render the same buffers without re-parsing the file. Only the main
    // file's geometry: a surfacing/rotary preview must not replace it.
    if (data.visualizer !== VISUALIZER_SECONDARY) {
        setLastWorkerGeometry(fileLoadPayload);
    }
    pubsub.publish('file:load', fileLoadPayload);
    pubsub.publish('placeholder:invalidLines', {
        lines: parsedDataPreview.invalidLines || [],
        count: parsedDataPreview.invalidLineCount ?? 0,
    });

    // The geometry has been handed to the viewer, which clears the loading
    // overlay. (This used to dispatch a bare RENDER_RENDERING, which the reducer
    // read as `undefined` — that accident was what hid the overlay.)
    reduxStore.dispatch(
        updateFileRenderState({ renderState: RENDER_RENDERED }),
    );
};

const handleMetadataReady = async (data) => {
    logProfile(data.profile);

    const parsedData = data.parsedData || {};
    // One time (seconds) and LINE_KIND per Sender line, as typed arrays from the worker.
    const estimateData = {
        lineTime: parsedData.lineTime || new Float32Array(0),
        lineKind: parsedData.lineKind || new Uint8Array(0),
        estimatedTime: _get(parsedData, 'info.estimatedTime', 0),
        jobId: data.jobId,
    };

    pubsub.publish('estimateData:ready', estimateData);

    pubsub.publish('visualizeWorker:terminate');
};

export const visualizeResponse = async ({ data }) => {
    if (isNumber(data)) {
        pubsub.publish('toolpath:progress', data);
        return;
    }

    if (!data || typeof data !== 'object') {
        return;
    }

    if (isStaleJobMessage(data.jobId)) {
        return;
    }

    if (data.type === VISUALIZE_MESSAGE_TYPE.PROGRESS) {
        if (isNumber(data.progress)) {
            pubsub.publish('toolpath:progress', data.progress);
        }
        return;
    }

    if (data.type === VISUALIZE_MESSAGE_TYPE.GEOMETRY_READY) {
        handleGeometryReady(data);
        return;
    }

    if (data.type === VISUALIZE_MESSAGE_TYPE.METADATA_READY) {
        await handleMetadataReady(data);
        return;
    }

    // Backward compatibility with single-message worker responses.
    handleGeometryReady(data);
    await handleMetadataReady(data);
};

export const shouldVisualize = () => {
    const liteMode = store.get('widgets.visualizer.liteMode', false);
    const isDisabled = liteMode
        ? store.get(
              'widgets.visualizer.liteOption',
              LIGHTWEIGHT_OPTIONS.LIGHT,
          ) === LIGHTWEIGHT_OPTIONS.EVERYTHING
        : store.get('widgets.visualizer.disabled');
    return !isDisabled;
};
