// See the note in GrblHalAxsProbe.test.js for why this uses require().
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const Connection = require('../Connection').default;
const { SILENT_AFTER, RESET_LISTEN } = require('../FirmwareDetector');
const { GRBL: GRBL_TYPE } = require('../../controllers/Grbl/constants');
const { GRBLHAL: GRBLHAL_TYPE } = require('../../controllers/Grblhal/constants');

const GIVE_UP = SILENT_AFTER + RESET_LISTEN + 1000;
const IDLE_FW = '<Idle|MPos:0.000,0.000,0.000|FS:0,0|FW:grblHAL>';

// Stand in for SerialConnection: Connection constructs one internally, so patch
// the instance rather than mocking the module.
const stubSerial = (connection, { open = true } = {}) => {
    const serial = {
        isOpen: open,
        writes: [],
        write(data) {
            this.writes.push(data);
        },
        writeImmediate(data) {
            this.writes.push(data);
        },
        close() {
            this.isOpen = false;
        },
        on() {},
        open(callback) {
            callback(null);
        },
        setWriteFilter() {},
        addPortListeners() {}
    };
    connection.connection = serial;
    return serial;
};

const makeConnection = (options = {}) => {
    const engine = { io: null };
    const acks = [];
    const connection = new Connection(
        engine,
        '/dev/fake',
        { baudrate: 115200, defaultFirmware: GRBL_TYPE, ...options },
        (err = null) => acks.push(err)
    );
    const serial = stubSerial(connection);
    const found = [];
    connection.on('firmwareFound', (type) => found.push(type));
    const closes = [];
    connection.on('serialport:close', (payload) => closes.push(payload));
    return { connection, serial, found, acks, closes };
};

const data = (connection, line) => connection.connectionEventListener.data(`${line}\r\n`);
const isDollarI = (w) => typeof w === 'string' && w.trim() === '$I';

describe('Connection firmware detection', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it('never sends $I to identify the firmware', () => {
        const { connection, serial } = makeConnection();
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(GIVE_UP);

        expect(serial.writes.filter(isDollarI)).toHaveLength(0);
    });

    it('identifies grblHAL from the 0x87 reply and records the detection', () => {
        const { connection, found } = makeConnection();
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(300);
        data(connection, IDLE_FW);

        expect(found).toEqual([GRBLHAL_TYPE]);
        expect(connection.controllerType).toBe(GRBLHAL_TYPE);
        expect(connection.getDetection()).toEqual({ type: GRBLHAL_TYPE, method: '0x87', verified: true });
        expect(connection.detection.lines).toEqual([IDLE_FW]);
    });

    it('identifies plain Grbl from its banner without using the fallback', () => {
        const { connection, found } = makeConnection({ defaultFirmware: GRBLHAL_TYPE });
        connection.startFirmwareDetection();
        data(connection, "Grbl 1.1f ['$' for help]");
        jest.advanceTimersByTime(1000);

        expect(found).toEqual([GRBL_TYPE]);
        expect(connection.getDetection().verified).toBe(true);
    });

    it('falls back exactly once, unverified, when nothing answers', () => {
        const { connection, found } = makeConnection({ defaultFirmware: GRBLHAL_TYPE });
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(GIVE_UP * 3);

        expect(found).toEqual([GRBLHAL_TYPE]);
        expect(connection.getDetection()).toEqual({ type: GRBLHAL_TYPE, method: 'fallback', verified: false });
    });

    it('never emits an undefined firmware type', () => {
        const { connection, found } = makeConnection({ defaultFirmware: undefined });
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(GIVE_UP);

        expect(found).toEqual([GRBL_TYPE]);
    });

    it('stops instead of writing to a port that went away', () => {
        const { connection, serial, found } = makeConnection();
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(400);
        const written = serial.writes.length;

        serial.isOpen = false; // unplugged mid-detection

        expect(() => jest.advanceTimersByTime(GIVE_UP)).not.toThrow();
        expect(serial.writes).toHaveLength(written);
        expect(found).toEqual([]);
        expect(connection.detector).toBeNull();
    });

    it('fails the open, once, and closes when the port goes away mid-detection', () => {
        const { connection, serial, acks, closes } = makeConnection();
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(400);

        serial.isOpen = false; // went away without a 'close' event
        jest.advanceTimersByTime(GIVE_UP);

        expect(acks).toHaveLength(1);
        expect(acks[0]).toBeInstanceOf(Error);
        expect(acks[0].message).toMatch(/closed during firmware detection/);
        expect(closes).toHaveLength(1);
        expect(connection.connection).toBeNull();
    });

    it('acks a close during detection as an error, not a success', () => {
        const { connection, acks } = makeConnection();
        connection.startFirmwareDetection();
        jest.advanceTimersByTime(400);

        connection.connectionEventListener.close(); // port 'close' with no error

        expect(acks).toHaveLength(1);
        expect(acks[0]).toBeInstanceOf(Error);
    });

    it('answers the opener only once', () => {
        const { connection, acks } = makeConnection();
        connection.callback(null);
        connection.close(new Error('later'));

        expect(acks).toEqual([null]);
    });

    it('stops detection on destroy', () => {
        const { connection, serial, found } = makeConnection();
        connection.startFirmwareDetection();

        connection.destroy();

        expect(connection.detector).toBeNull();
        // destroy() nulls the serial connection; a stray tick would throw on it.
        expect(() => jest.advanceTimersByTime(GIVE_UP)).not.toThrow();
        expect(serial.writes).toHaveLength(0);
        expect(found).toEqual([]);
    });

    it('merges options on updateOptions instead of nesting them', () => {
        const { connection } = makeConnection();
        connection.updateOptions({ baudrate: 250000 });

        expect(connection.options.baudrate).toBe(250000);
        expect(connection.options.port).toBe('/dev/fake');
        expect(connection.options.options).toBeUndefined();
    });

    describe('fallback contradiction', () => {
        const fallBackTo = (type) => {
            const made = makeConnection({ defaultFirmware: type });
            const reclassify = [];
            made.connection.on('controllerReclassify', (from) => reclassify.push(from));
            made.connection.startFirmwareDetection();
            jest.advanceTimersByTime(GIVE_UP);
            expect(made.found).toEqual([type]);
            return { ...made, reclassify };
        };

        it('switches a fallback Grbl controller to grblHAL when the board proves otherwise', () => {
            const { connection, found, reclassify } = fallBackTo(GRBL_TYPE);
            data(connection, IDLE_FW);

            expect(reclassify).toEqual([GRBL_TYPE]);
            expect(found).toEqual([GRBL_TYPE, GRBLHAL_TYPE]);
            expect(connection.getDetection()).toMatchObject({ type: GRBLHAL_TYPE, verified: true });
        });

        it('re-detects when a fallback grblHAL controller sees a Grbl banner', () => {
            const { connection, found, reclassify } = fallBackTo(GRBLHAL_TYPE);
            data(connection, "Grbl 1.1h ['$' for help]");

            expect(reclassify).toEqual([GRBLHAL_TYPE]);
            expect(connection.controllerType).toBeNull();
            jest.advanceTimersByTime(1000); // verify window: no |FW: reply

            expect(found).toEqual([GRBLHAL_TYPE, GRBL_TYPE]);
        });

        it('swaps at most once', () => {
            const { connection, found } = fallBackTo(GRBL_TYPE);
            data(connection, '[FIRMWARE:grblHAL]');
            connection.controllerType = GRBL_TYPE; // pretend it flipped back
            data(connection, IDLE_FW);

            expect(found).toEqual([GRBL_TYPE, GRBLHAL_TYPE]);
        });

        it('never second-guesses a verified detection', () => {
            const { connection, found } = makeConnection();
            const reclassify = [];
            connection.on('controllerReclassify', (from) => reclassify.push(from));
            connection.startFirmwareDetection();
            data(connection, "Grbl 1.1f ['$' for help]");
            jest.advanceTimersByTime(1000);
            data(connection, '[FIRMWARE:grblHAL]'); // compat >= 2 disguise, $I+ by the user

            expect(found).toEqual([GRBL_TYPE]);
            expect(reclassify).toEqual([]);
        });
    });
});
