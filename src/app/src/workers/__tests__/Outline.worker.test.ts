// concaveman is ESM-only under jest; none of these cases reach the hull.
jest.mock('concaveman', () => jest.fn(() => []));

// Outline.worker assigns self.onmessage on import and replies via postMessage.
const posted: Array<{ outlineGcode: string[] }> = [];

const runWorker = (data: Record<string, unknown>): string[] => {
    posted.length = 0;
    (self as any).onmessage({ data });
    return posted[0].outlineGcode;
};

const bbox = {
    min: { x: 1.5, y: 2, z: -3 },
    max: { x: 101.5, y: 52, z: 0 },
};

const moveLines = (gcode: string[]) =>
    gcode.filter((line) => /^X\S+ Y\S+$/.test(line) && line !== 'X[X0] Y[Y0]');

beforeAll(async () => {
    (globalThis as any).postMessage = (msg: { outlineGcode: string[] }) =>
        posted.push(msg);
    await import('../Outline.worker');
});

describe('Outline.worker', () => {
    it('outlines the bbox literally when there is no toolpath', () => {
        const gcode = runWorker({
            parsedData: [],
            mode: 'Square',
            bbox,
            zTravel: 5,
        });
        expect(moveLines(gcode)).toEqual([
            'X[1.5] Y[2]',
            'X[1.5] Y[52]',
            'X[101.5] Y[52]',
            'X[101.5] Y[2]',
            'X[1.5] Y[2]',
        ]);
    });

    it('treats empty position chunks as no toolpath', () => {
        const gcode = runWorker({
            parsedData: [new Float32Array(0)],
            mode: 'Square',
            bbox,
            zTravel: 5,
        });
        expect(moveLines(gcode)[0]).toBe('X[1.5] Y[2]');
    });

    it('falls back to context variables without a bbox instead of throwing', () => {
        const gcode = runWorker({
            parsedData: [],
            mode: 'Square',
            zTravel: 5,
        });
        expect(moveLines(gcode)[0]).toBe('X[xmin] Y[ymin]');
    });

    it('falls back to a square instead of hulling an empty toolpath', () => {
        const gcode = runWorker({
            parsedData: [new Float32Array(0)],
            mode: 'Detailed',
            bbox,
            zTravel: 5,
        });
        expect(moveLines(gcode)).toHaveLength(5);
        expect(moveLines(gcode)[2]).toBe('X[101.5] Y[52]');
    });

    it('keeps using context variables for Square when a toolpath exists', () => {
        const gcode = runWorker({
            parsedData: [new Float32Array([0, 0, 0, 10, 10, 0, 10, 0, 0])],
            mode: 'Square',
            bbox,
            zTravel: 5,
        });
        expect(moveLines(gcode)[0]).toBe('X[xmin] Y[ymin]');
    });
});
