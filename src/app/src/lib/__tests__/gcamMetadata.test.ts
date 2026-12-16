/**
 * @jest-environment node
 */
import {
    compareQueueMetadata,
    type GcamMetadata,
    isGcamMetadataComment,
    isQueueOutOfOrder,
    parseGcamMetadata,
    restoreQueueOrder,
} from '../gcamMetadata';

// Header as gCAM 0.23 writes it ahead of a front-left, top-zeroed job
const HEADER = `(gcam-meta v=1 generator="gCAM 0.23.0" units=mm)
(gcam-meta.job id=setup-1 name="Coaster - set" seq=2/5)
(gcam-meta.stock x=0 y=0 z=-18 w=300 d=200 t=18 material=sheet-goods)
(gcam-meta.origin xy=front-left z=stock-top)
`;

const BODY = `(gCAM GRBL output)
(job)
G21
G90
G0 Z5
M30
`;

describe('parseGcamMetadata', () => {
    it('reads job, stock and origin records', () => {
        expect(parseGcamMetadata(HEADER + BODY)).toEqual({
            version: 1,
            generator: 'gCAM 0.23.0',
            job: {
                id: 'setup-1',
                name: 'Coaster - set',
                seq: { index: 2, count: 5 },
            },
            stock: {
                min: { x: 0, y: 0, z: -18 },
                max: { x: 300, y: 200, z: 0 },
                material: 'sheet-goods',
            },
            origin: { xy: 'front-left', z: 'stock-top' },
        });
    });

    it('reads a header placed after the gCAM banner comments', () => {
        const gcode = `(gCAM GRBL output)\n(Sign.dxf)\n${HEADER}G21\n`;
        expect(parseGcamMetadata(gcode)?.job?.id).toBe('setup-1');
    });

    it('returns null for files without a header', () => {
        expect(parseGcamMetadata(BODY)).toBeNull();
        expect(parseGcamMetadata('')).toBeNull();
    });

    it('ignores records after the first motion command', () => {
        expect(parseGcamMetadata(`G0 X0\n${HEADER}`)).toBeNull();
    });

    it('reads the first file of a stitched job queue', () => {
        const stitched = `%job_queue_change\r\n${HEADER.replace(/\n/g, '\r\n')}${BODY}`;
        expect(parseGcamMetadata(stitched)?.stock?.max.x).toBe(300);
    });

    it('skips newer format versions, unknown records and bad values', () => {
        expect(parseGcamMetadata(HEADER.replace('v=1', 'v=2'))).toBeNull();
        const parsed = parseGcamMetadata(
            `(gcam-meta v=1 future=yes)
(gcam-meta.fixture clamps=4)
(gcam-meta.stock x=0 y=0 z=-18 w=0 d=200 t=18)
(gcam-meta.job seq=6/5)
`,
        );
        expect(parsed).toEqual({ version: 1, job: {} });
    });

    it('requires the versioned header before typed records', () => {
        expect(
            parseGcamMetadata('(gcam-meta.stock x=0 y=0 z=-1 w=1 d=1 t=1)\n'),
        ).toBeNull();
    });
});

describe('isGcamMetadataComment', () => {
    it('matches metadata records only', () => {
        expect(isGcamMetadataComment('gcam-meta.job name="A - B"')).toBe(true);
        expect(isGcamMetadataComment('gcam-meta v=1')).toBe(true);
        expect(isGcamMetadataComment('Profile - gcam-meta')).toBe(false);
    });
});

describe('compareQueueMetadata', () => {
    const meta = parseGcamMetadata(HEADER);
    const other = parseGcamMetadata(HEADER.replace('setup-1', 'setup-2'));
    const thicker = parseGcamMetadata(
        HEADER.replace('z=-18', 'z=-19').replace('t=18', 't=19'),
    );

    it('accepts files from one job, and ignores files from other CAM', () => {
        expect(compareQueueMetadata([meta, meta, null])).toEqual({
            differentJobs: false,
            differentStock: false,
        });
    });

    it('flags different jobs and different stock', () => {
        expect(compareQueueMetadata([meta, other]).differentJobs).toBe(true);
        expect(compareQueueMetadata([meta, thicker])).toEqual({
            differentJobs: false,
            differentStock: true,
        });
    });
});

describe('queue run order', () => {
    const file = (job: string, index: number): GcamMetadata => ({
        version: 1,
        job: { id: job, seq: { index, count: 3 } },
    });
    const a1 = file('a', 1);
    const a2 = file('a', 2);
    const a3 = file('a', 3);
    const b1 = file('b', 1);
    const b2 = file('b', 2);

    it('accepts files in their exported order, with gaps and other files', () => {
        expect(isQueueOutOfOrder([a1, null, a3])).toBe(false);
        expect(isQueueOutOfOrder([a1, b2, a2, null])).toBe(false);
        expect(isQueueOutOfOrder([a1, a1])).toBe(false);
    });

    it('notices files moved out of their exported order', () => {
        expect(isQueueOutOfOrder([a2, a1])).toBe(true);
        expect(isQueueOutOfOrder([b2, a1, b1])).toBe(true);
    });

    it('restores each job within its own slots, leaving other files in place', () => {
        const entries = [a3, null, b2, a1, b1, a2];
        const restored = restoreQueueOrder(entries, (m) => m);
        expect(restored).toEqual([a1, null, b1, a2, b2, a3]);
        expect(isQueueOutOfOrder(restored)).toBe(false);
        expect(entries[0]).toBe(a3);
    });
});
