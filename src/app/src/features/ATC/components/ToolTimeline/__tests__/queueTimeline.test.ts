import { buildQueueArray, findActiveIndex } from '../index';

const entries = [
    {
        name: '01-A.gcode',
        toolNumber: 2,
        bitLabel: '1/4in',
        startLine: 1,
        endLine: 10,
    },
    {
        name: '02-B.gcode',
        toolNumber: null,
        bitLabel: '',
        startLine: 11,
        endLine: 20,
    },
    {
        name: '03-C.gcode',
        toolNumber: 1,
        bitLabel: 'V-bit',
        startLine: 21,
        endLine: 30,
    },
];

describe('job queue timeline', () => {
    it('builds one row per file with file name labels', () => {
        const rows = buildQueueArray(entries, '#123456');
        expect(rows.map((row) => row.label)).toEqual([
            '01-A.gcode',
            '02-B.gcode',
            '03-C.gcode',
        ]);
        expect(rows[0]).toMatchObject({
            index: 1,
            color: '#123456',
            comment: '1/4in',
            startLine: 1,
            endLine: 10,
        });
        expect(rows[1].comment).toBeUndefined();
        expect(rows[1].color).not.toBe('#123456');
    });

    it('finds the active row from lines received, including jumps', () => {
        const rows = buildQueueArray(entries, '#123456');
        expect(findActiveIndex(rows, 0)).toBe(0);
        expect(findActiveIndex(rows, 10)).toBe(0);
        expect(findActiveIndex(rows, 11)).toBe(1);
        expect(findActiveIndex(rows, 25)).toBe(2);
        expect(findActiveIndex(rows, 999)).toBe(2);
        expect(findActiveIndex([], 5)).toBe(0);
    });
});
