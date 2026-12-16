// Read-only machine snapshot published to the Electron main process and served
// to gCAM at GET /gcam/v1/machine (see electron-app/GcamHandoff.js). gCAM uses
// it to pre-fill its machine setup, so keep this to plain data: lengths and
// rates stay in mm regardless of the display units.
//
// Pure: callers pass in the redux state and the relevant store preferences.

import get from 'lodash/get';

export const GCAM_MACHINE_INFO_PROTOCOL = 1;

type Axis = { x: number; y: number; z: number; a?: number };

export interface GcamMachineInfo {
    protocol: number;
    profile: {
        id: number | string | null;
        company: string;
        name: string;
        type: string;
        version: string;
        mm: { width: number; depth: number; height: number } | null;
    } | null;
    connected: boolean;
    firmware: { type: string; version: string } | null;
    eeprom: {
        travelMm: Axis;
        maxRateMmMin: Axis;
        accelMmS2: Axis;
        stepsPerMm: Axis;
        spindleRpm: { min: number | null; max: number | null };
        laserMode: boolean;
        laserPwm2: {
            max: number;
            min: number;
            offsetMm: { x: number | null; y: number | null };
        } | null;
        homing: {
            enabled: boolean;
            dirMask: number | null;
            zeroOnHome: boolean;
        };
        softLimits: boolean;
        junctionDeviation: number | null;
    } | null;
    axes: string;
    spindle: { mode: string };
    rotary: { enabled: boolean };
    atc: {
        present: boolean;
        /** Rack pockets from the ATCI macros (`_tc_slots`, reported as ATCI|rack_size). */
        rackSize?: number;
        /** Tools the firmware tracks offsets for; independent of the rack. */
        toolTableSize?: number;
        keepout: {
            enabled: boolean;
            machineMm: { xMin: number; yMin: number; xMax: number; yMax: number };
        } | null;
    } | null;
    units: 'mm' | 'in';
}

export interface GcamMachineInfoPrefs {
    machineProfile?: Record<string, any> | null;
    units?: string;
    spindleMode?: string;
    workspaceMode?: string;
}

type Settings = Record<string, string | number | undefined>;

const num = (value: unknown): number | null => {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};

const has = (settings: Settings, key: string) => num(settings[key]) !== null;

// $1x0..$1x3 style per-axis groups; A is included only when reported.
const axisGroup = (settings: Settings, base: number, withA: boolean): Axis => {
    const group: Axis = {
        x: num(settings[`$${base}`]) ?? 0,
        y: num(settings[`$${base + 1}`]) ?? 0,
        z: num(settings[`$${base + 2}`]) ?? 0,
    };
    if (withA && has(settings, `$${base + 3}`)) {
        group.a = num(settings[`$${base + 3}`]) as number;
    }
    return group;
};

const firmwareVersion = (version: unknown): string => {
    if (!version) {
        return '';
    }
    if (typeof version === 'string') {
        return version;
    }
    return String(get(version, 'semver') || get(version, 'version') || '');
};

const buildProfile = (profile: Record<string, any> | null | undefined) => {
    if (!profile) {
        return null;
    }
    const mm = profile.mm;
    return {
        id: profile.id ?? null,
        company: String(profile.company ?? ''),
        name: String(profile.name ?? ''),
        type: String(profile.type ?? ''),
        version: String(profile.version ?? ''),
        mm: mm
            ? {
                  width: Number(mm.width) || 0,
                  depth: Number(mm.depth) || 0,
                  height: Number(mm.height) || 0,
              }
            : null,
    };
};

const buildEeprom = (
    settings: Settings,
    controllerType: string,
    homingFlag: boolean,
    withA: boolean,
): GcamMachineInfo['eeprom'] => {
    // No travel means the settings report hasn't arrived yet.
    if (!has(settings, '$130')) {
        return null;
    }
    const $22 = num(settings.$22) ?? 0;
    const isHal = controllerType === 'grblHAL';
    const hasPwm2 = has(settings, '$730') || has(settings, '$731');
    return {
        travelMm: axisGroup(settings, 130, withA),
        maxRateMmMin: axisGroup(settings, 110, withA),
        accelMmS2: axisGroup(settings, 120, withA),
        stepsPerMm: axisGroup(settings, 100, withA),
        spindleRpm: { min: num(settings.$31), max: num(settings.$30) },
        laserMode: num(settings.$32) === 1,
        laserPwm2: hasPwm2
            ? {
                  max: num(settings.$730) ?? 255,
                  min: num(settings.$731) ?? 0,
                  offsetMm: {
                      x: num(settings.$770) ?? num(settings.$741),
                      y: num(settings.$771) ?? num(settings.$742),
                  },
              }
            : null,
        homing: {
            // eslint-disable-next-line no-bitwise
            enabled: ($22 & 1) === 1,
            dirMask: num(settings.$23),
            // Same rule as isZeroOnHome in features/DRO/utils/RapidPosition.
            // eslint-disable-next-line no-bitwise
            zeroOnHome: isHal ? ($22 & 8) !== 0 : homingFlag,
        },
        softLimits: num(settings.$20) === 1,
        junctionDeviation: num(settings.$11),
    };
};

const buildAtc = (
    controllerSettings: Record<string, any>,
    status: Record<string, any>,
): GcamMachineInfo['atc'] => {
    const settings: Settings = get(controllerSettings, 'settings', {});
    const present = get(controllerSettings, 'info.NEWOPT.ATC', '0') === '1';
    const hasKeepout = ['$684', '$685', '$686', '$687'].every((key) =>
        has(settings, key),
    );
    if (!present && !hasKeepout) {
        return null;
    }
    const rackSize = num(get(controllerSettings, 'atci.rack_size'));
    const toolTableSize = Object.keys(
        get(controllerSettings, 'toolTable', {}) || {},
    ).length;
    const flags: string[] = get(status, 'keepout.flags', []) || [];
    return {
        present,
        // Rack size and tool table size are separate settings; never
        // substitute one for the other (see getRackConfig in ATCFunctions).
        ...(rackSize !== null && rackSize >= 0 ? { rackSize } : {}),
        ...(toolTableSize > 0 ? { toolTableSize } : {}),
        keepout: hasKeepout
            ? {
                  enabled: flags.includes('E'),
                  machineMm: {
                      xMin: num(settings.$684) as number,
                      yMin: num(settings.$685) as number,
                      xMax: num(settings.$686) as number,
                      yMax: num(settings.$687) as number,
                  },
              }
            : null,
    };
};

export function buildGcamMachineInfo(
    reduxState: Record<string, any>,
    prefs: GcamMachineInfoPrefs,
): GcamMachineInfo {
    const connected = Boolean(get(reduxState, 'connection.isConnected'));
    const controller = get(reduxState, 'controller', {});
    const controllerType: string = controller.type || '';
    const controllerSettings: Record<string, any> = controller.settings || {};
    const settings: Settings = controllerSettings.settings || {};

    const reportedAxes: string[] = get(controller, 'state.axes.axes', []) || [];
    const axes = reportedAxes.includes('A') ? 'XYZA' : 'XYZ';

    return {
        protocol: GCAM_MACHINE_INFO_PROTOCOL,
        profile: buildProfile(prefs.machineProfile),
        connected,
        firmware:
            connected && controllerType
                ? {
                      type: controllerType,
                      version: firmwareVersion(controllerSettings.version),
                  }
                : null,
        eeprom: connected
            ? buildEeprom(
                  settings,
                  controllerType,
                  Boolean(controller.homingFlag),
                  axes === 'XYZA',
              )
            : null,
        axes,
        spindle: { mode: prefs.spindleMode === 'laser' ? 'laser' : 'spindle' },
        rotary: { enabled: prefs.workspaceMode === 'ROTARY' },
        atc: connected
            ? buildAtc(controllerSettings, get(controller, 'state.status', {}))
            : null,
        units: prefs.units === 'in' ? 'in' : 'mm',
    };
}

type Unsubscribe = () => void;

/**
 * Keep the main process's copy of the snapshot current. Debounced because
 * status reports change redux many times a second; only sends when the
 * serialized snapshot actually differs.
 */
export function startGcamMachineInfoPublisher({
    reduxStore,
    prefsStore,
    send,
    debounceMs = 250,
}: {
    reduxStore: {
        getState: () => Record<string, any>;
        subscribe: (listener: () => void) => Unsubscribe;
    };
    prefsStore: {
        get: (key: string, fallback?: unknown) => any;
        on: (event: string, listener: () => void) => void;
        removeListener: (event: string, listener: () => void) => void;
    };
    send: (info: GcamMachineInfo) => void;
    debounceMs?: number;
}): Unsubscribe {
    let last = '';
    let timer: ReturnType<typeof setTimeout> | null = null;

    const publish = () => {
        timer = null;
        const info = buildGcamMachineInfo(reduxStore.getState(), {
            machineProfile: prefsStore.get('workspace.machineProfile', null),
            units: prefsStore.get('workspace.units', 'mm'),
            spindleMode: prefsStore.get('widgets.spindle.mode', 'spindle'),
            workspaceMode: prefsStore.get('workspace.mode', 'DEFAULT'),
        });
        const serialized = JSON.stringify(info);
        if (serialized !== last) {
            last = serialized;
            send(info);
        }
    };
    const schedule = () => {
        if (!timer) {
            timer = setTimeout(publish, debounceMs);
        }
    };

    publish();
    const unsubscribeRedux = reduxStore.subscribe(schedule);
    prefsStore.on('change', schedule);
    prefsStore.on('dimensions', schedule);

    return () => {
        unsubscribeRedux();
        prefsStore.removeListener('change', schedule);
        prefsStore.removeListener('dimensions', schedule);
        if (timer) {
            clearTimeout(timer);
        }
    };
}
