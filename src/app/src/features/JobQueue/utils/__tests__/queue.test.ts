/**
 * @jest-environment node
 */
import JSZip from 'jszip';
import {
    cleanQueuedGcode,
    createQueueFile,
    extractBitInfo,
    JOB_QUEUE_MARKER,
    parseQueueMarker,
    readQueueSources,
    stitchQueue,
} from '../queue';

// gCAM grblHAL output for one toolpath
const GCAM_GRBLHAL = `(gCAM GRBL output)
(job-1-Pocket 3 shapes)
G21
G90
G17
(Pocket - Pocket 3 shapes)
G0 Z5
T2 M6 (1/4in Flat End Mill - 6.35mm)
M3 S18000

G0 X0 Y0
G1 Z-1 F300
G1 X10 F1000
M5
M30
`;

// gCAM Grbl output drops the tool change line entirely
const GCAM_GRBL = `(gCAM GRBL output)
(job-2-Profile 1 shape)
G21
G90
(Profile - Profile 1 shape)
M3 S18000
G1 X5 Y5 F1000
M30
`;

const senderLines = (gcode: string) =>
    gcode.split(/\r\n|\r|\n/).filter((line) => line.trim().length > 0);

describe('extractBitInfo', () => {
    it('does not mistake a metadata project name for an operation', () => {
        const gcode = `(gcam-meta v=1 units=mm)
(gcam-meta.job id=a name="Sign - front")
(gCAM GRBL output)
G21
(Profile - Outline)
G1 X1
`;
        expect(extractBitInfo(gcode)).toEqual({
            toolNumber: null,
            bitLabel: 'Profile - Outline',
        });
        expect(createQueueFile('a.nc', gcode).metadata?.job?.id).toBe('a');
    });

    it('reads the tool number and label from the T M6 line', () => {
        expect(extractBitInfo(GCAM_GRBLHAL)).toEqual({
            toolNumber: 2,
            bitLabel: '1/4in Flat End Mill - 6.35mm',
        });
    });

    it('falls back to the operation comment when there is no tool line', () => {
        expect(extractBitInfo(GCAM_GRBL)).toEqual({
            toolNumber: null,
            bitLabel: 'Profile - Profile 1 shape',
        });
    });

    it('handles compact and semicolon-comment tool changes', () => {
        expect(extractBitInfo('G21\nT3M6 ; 60deg V-bit\n')).toEqual({
            toolNumber: 3,
            bitLabel: '60deg V-bit',
        });
        expect(extractBitInfo('M06 T04\n')).toEqual({
            toolNumber: 4,
            bitLabel: '',
        });
    });

    it('ignores M6 inside comments', () => {
        expect(extractBitInfo('(use M6 here)\nG0 X0\n')).toEqual({
            toolNumber: null,
            bitLabel: '',
        });
    });
});

describe('cleanQueuedGcode', () => {
    it('comments out tool changes and program ends, drops blanks and % lines', () => {
        const out = cleanQueuedGcode(`%\n${GCAM_GRBLHAL}%\n`);

        expect(out).not.toContain('%');
        expect(out.every((line) => line.trim().length > 0)).toBe(true);
        expect(out.some((line) => /^T2 M6/.test(line))).toBe(false);
        expect(out).toContain(
            '(Job queue removed tool change: T2 M6 1/4in Flat End Mill - 6.35mm)',
        );
        expect(out).not.toContain('M30');
        const end = out.indexOf('(Job queue removed program end: M30)');
        expect(out.slice(end + 1)).toEqual(['M5', 'M9']);
    });

    it('does not touch M20-style or M3 lines', () => {
        expect(cleanQueuedGcode('M3 S1000\nM21\nM62 P1\n')).toEqual([
            'M3 S1000',
            'M21',
            'M62 P1',
        ]);
    });
});

describe('stitchQueue', () => {
    const files = [
        createQueueFile('01-Pocket 3 shapes.gcode', GCAM_GRBLHAL),
        createQueueFile('02-Profile 1 shape.gcode', GCAM_GRBL),
    ];

    it('puts a marker before every file and ends with a single M30', () => {
        const { gcode } = stitchQueue(files);
        const lines = senderLines(gcode);

        expect(lines[0]).toBe(
            `${JOB_QUEUE_MARKER} 1 ;Job 1/2: 01-Pocket 3 shapes.gcode | 1/4in Flat End Mill - 6.35mm`,
        );
        expect(
            lines.filter((line) => line.startsWith(JOB_QUEUE_MARKER)),
        ).toHaveLength(2);
        expect(lines.filter((line) => line === 'M30')).toEqual(['M30']);
        expect(lines[lines.length - 1]).toBe('M30');
    });

    it('records sender line ranges that cover the program without gaps', () => {
        const { gcode, manifest } = stitchQueue(files);
        const lines = senderLines(gcode);

        expect(manifest.map((entry) => entry.name)).toEqual([
            '01-Pocket 3 shapes.gcode',
            '02-Profile 1 shape.gcode',
        ]);
        expect(manifest[0].startLine).toBe(1);
        expect(manifest[1].startLine).toBe(manifest[0].endLine + 1);
        expect(manifest[1].endLine).toBe(lines.length);
        for (const entry of manifest) {
            expect(
                lines[entry.startLine - 1].startsWith(JOB_QUEUE_MARKER),
            ).toBe(true);
        }
        expect(manifest[1]).toMatchObject({ toolNumber: null });
    });

    it('produces markers the parser reads back', () => {
        const { gcode } = stitchQueue(files);
        const marker = senderLines(gcode)[0];
        expect(parseQueueMarker(marker)).toEqual({
            index: 1,
            comment:
                'Job 1/2: 01-Pocket 3 shapes.gcode | 1/4in Flat End Mill - 6.35mm',
        });
        expect(parseQueueMarker('%wait')).toBeNull();
    });

    it('strips parentheses from names in the marker comment', () => {
        const { gcode } = stitchQueue([
            createQueueFile('01-Pocket (3 shapes).gcode', 'G0 X0\n'),
        ]);
        expect(senderLines(gcode)[0]).toBe(
            `${JOB_QUEUE_MARKER} 1 ;Job 1/1: 01-Pocket 3 shapes.gcode`,
        );
    });

    it('returns an empty program for an empty queue', () => {
        expect(stitchQueue([]).manifest).toEqual([]);
    });

    it('stitches files larger than the engine argument limit', () => {
        const big = 'G1 X1\n'.repeat(300000);
        const { manifest } = stitchQueue([
            createQueueFile('a.nc', big),
            createQueueFile('b.nc', big),
        ]);
        expect(manifest[0]).toMatchObject({ startLine: 1, endLine: 300001 });
        expect(manifest[1]).toMatchObject({
            startLine: 300002,
            endLine: 600003,
        });
    });
});

describe('readQueueSources', () => {
    it('expands zips in name order and skips non g-code entries', async () => {
        const zip = new JSZip();
        zip.file('10-Last.gcode', 'G0 X10\n');
        zip.file('02-Second.gcode', 'G0 X2\n');
        zip.file('01-First.nc', 'T1 M6 (Flat)\nG0 X1\n');
        zip.file('readme.txt', 'hello');
        zip.file('__MACOSX/._01-First.nc', 'junk');
        const bytes = await zip.generateAsync({ type: 'uint8array' });

        const result = await readQueueSources([
            new File([bytes], 'gcam-toolpaths-job.zip'),
            new File(['G0 X99\n'], 'extra.gcode'),
            new File(['nope'], 'notes.txt'),
        ]);

        expect(result.map((file) => file.name)).toEqual([
            '01-First.nc',
            '02-Second.gcode',
            '10-Last.gcode',
            'extra.gcode',
        ]);
        expect(result[0]).toMatchObject({ toolNumber: 1, bitLabel: 'Flat' });
    });

    it('decodes legacy single-byte files', async () => {
        const bytes = new Uint8Array([0x28, 0xb0, 0x29, 0x0a]); // "(°)\n" in latin1
        const [file] = await readQueueSources([new File([bytes], 'a.nc')]);
        expect(file.gcode).toBe('(°)\n');
    });
});
