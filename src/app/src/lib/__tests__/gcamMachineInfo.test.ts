/**
 * @jest-environment node
 */
import {
    buildGcamMachineInfo,
    startGcamMachineInfoPublisher,
} from '../gcamMachineInfo';

const PROFILE = {
    id: 18,
    company: 'Sienci Labs',
    name: 'LongMill MK3',
    type: '30x30',
    version: 'MK3',
    mm: { width: 792, depth: 845, height: 114 },
};

const HAL_SETTINGS = {
    $11: '0.010',
    $20: '1',
    $22: '9',
    $23: '3',
    $30: '24000',
    $31: '7500',
    $32: '0',
    $100: '200',
    $101: '200',
    $102: '200',
    $103: '19.75',
    $110: '15000',
    $111: '14000',
    $112: '3000',
    $113: '10000',
    $120: '750',
    $121: '700',
    $122: '500',
    $123: '600',
    $130: '1260',
    $131: '1240',
    $132: '170',
    $133: '360',
    $684: '-1240',
    $685: '-40',
    $686: '-940',
    $687: '1',
    $730: '1000',
    $731: '0',
    $741: '-50',
    $742: '30',
};

const connectedState = (overrides: Record<string, any> = {}) => ({
    connection: { isConnected: true },
    controller: {
        type: 'grblHAL',
        homingFlag: false,
        settings: {
            version: { version: '1.1f', semver: '1.1.0+20250101' },
            settings: HAL_SETTINGS,
            info: { NEWOPT: { ATC: '1' } },
            atci: { rack_size: '6' },
            toolTable: Object.fromEntries(
                Array.from({ length: 12 }, (_, i) => [i + 1, { toolNumber: i + 1 }]),
            ),
        },
        state: {
            axes: { count: 4, axes: ['X', 'Y', 'Z', 'A'] },
            status: { keepout: { flags: ['E'] } },
        },
        ...overrides,
    },
});

describe('buildGcamMachineInfo', () => {
    it('reports only the profile while disconnected', () => {
        const info = buildGcamMachineInfo(
            { connection: { isConnected: false }, controller: {} },
            { machineProfile: PROFILE, units: 'in' },
        );
        expect(info).toEqual({
            protocol: 1,
            profile: PROFILE,
            connected: false,
            firmware: null,
            eeprom: null,
            axes: 'XYZ',
            spindle: { mode: 'spindle' },
            rotary: { enabled: false },
            atc: null,
            units: 'in',
        });
    });

    it('reads EEPROM, laser PWM2, homing and keepout from grblHAL', () => {
        const info = buildGcamMachineInfo(connectedState(), {
            machineProfile: PROFILE,
            units: 'mm',
            spindleMode: 'laser',
            workspaceMode: 'ROTARY',
        });
        expect(info.firmware).toEqual({
            type: 'grblHAL',
            version: '1.1.0+20250101',
        });
        expect(info.axes).toBe('XYZA');
        expect(info.eeprom).toEqual({
            travelMm: { x: 1260, y: 1240, z: 170, a: 360 },
            maxRateMmMin: { x: 15000, y: 14000, z: 3000, a: 10000 },
            accelMmS2: { x: 750, y: 700, z: 500, a: 600 },
            stepsPerMm: { x: 200, y: 200, z: 200, a: 19.75 },
            spindleRpm: { min: 7500, max: 24000 },
            laserMode: false,
            laserPwm2: {
                max: 1000,
                min: 0,
                offsetMm: { x: -50, y: 30 },
            },
            homing: { enabled: true, dirMask: 3, zeroOnHome: true },
            softLimits: true,
            junctionDeviation: 0.01,
        });
        expect(info.atc).toEqual({
            present: true,
            rackSize: 6,
            toolTableSize: 12,
            keepout: {
                enabled: true,
                machineMm: { xMin: -1240, yMin: -40, xMax: -940, yMax: 1 },
            },
        });
        expect(info.spindle).toEqual({ mode: 'laser' });
        expect(info.rotary).toEqual({ enabled: true });
    });

    it('omits A, PWM2 and ATC on a 3-axis Grbl board', () => {
        const settings: Record<string, string> = {};
        for (const [key, value] of Object.entries(HAL_SETTINGS)) {
            const n = Number(key.slice(1));
            if (n < 600 && ![103, 113, 123, 133].includes(n)) {
                settings[key] = value;
            }
        }
        const info = buildGcamMachineInfo(
            connectedState({
                type: 'Grbl',
                homingFlag: true,
                settings: { version: '1.1h', settings },
                state: {},
            }),
            { machineProfile: PROFILE },
        );
        expect(info.firmware).toEqual({ type: 'Grbl', version: '1.1h' });
        expect(info.axes).toBe('XYZ');
        expect(info.eeprom?.travelMm).toEqual({ x: 1260, y: 1240, z: 170 });
        expect(info.eeprom?.laserPwm2).toBeNull();
        expect(info.eeprom?.homing.zeroOnHome).toBe(true);
        expect(info.atc).toBeNull();
    });

    it('does not mistake the tool table for the rack', () => {
        const info = buildGcamMachineInfo(
            connectedState({
                settings: {
                    settings: HAL_SETTINGS,
                    info: { NEWOPT: { ATC: '1' } },
                    atci: {},
                    toolTable: { 1: {}, 2: {}, 3: {} },
                },
            }),
            { machineProfile: PROFILE },
        );
        expect(info.atc).toMatchObject({ present: true, toolTableSize: 3 });
        expect(info.atc).not.toHaveProperty('rackSize');
    });

    it('waits for the settings report before exposing EEPROM', () => {
        const info = buildGcamMachineInfo(
            connectedState({ settings: { settings: {} } }),
            { machineProfile: PROFILE },
        );
        expect(info.connected).toBe(true);
        expect(info.eeprom).toBeNull();
    });
});

describe('startGcamMachineInfoPublisher', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('publishes immediately, then only on debounced changes', () => {
        let state: Record<string, any> = {
            connection: { isConnected: false },
            controller: {},
        };
        let reduxListener = () => {};
        const prefs: Record<string, any> = {
            'workspace.machineProfile': PROFILE,
            'workspace.units': 'mm',
        };
        const prefListeners: Record<string, () => void> = {};
        const sent: any[] = [];

        const stop = startGcamMachineInfoPublisher({
            reduxStore: {
                getState: () => state,
                subscribe: (listener) => {
                    reduxListener = listener;
                    return () => {};
                },
            },
            prefsStore: {
                get: (key, fallback) => prefs[key] ?? fallback,
                on: (event, listener) => {
                    prefListeners[event] = listener;
                },
                removeListener: () => {},
            },
            send: (info) => sent.push(info),
        });
        expect(sent).toHaveLength(1);

        // Unrelated redux churn (status reports) sends nothing new.
        reduxListener();
        reduxListener();
        jest.runAllTimers();
        expect(sent).toHaveLength(1);

        state = connectedState();
        reduxListener();
        jest.runAllTimers();
        expect(sent).toHaveLength(2);
        expect(sent[1].connected).toBe(true);

        prefs['workspace.units'] = 'in';
        prefListeners.change();
        jest.runAllTimers();
        expect(sent).toHaveLength(3);
        expect(sent[2].units).toBe('in');

        stop();
    });
});
