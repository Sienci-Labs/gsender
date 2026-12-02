import {
    stitchQueue,
    createQueueFile,
} from 'app/features/JobQueue/utils/queue';
import GCodeVirtualizer from 'app/lib/GCodeVirtualizer';

// Each queued file must draw in its own colour: the virtualizer reports a
// tool change and switches the modal tool at every job queue marker.
describe('GCodeVirtualizer job queue markers', () => {
    it('switches tool at each queued file, ignoring tool changes inside files', () => {
        const { gcode } = stitchQueue([
            createQueueFile(
                '01-A.gcode',
                'T2 M6 (flat)\nG0 X0 Y0\nG1 X10 F500\n',
            ),
            createQueueFile('02-B.gcode', 'T2 M6 (flat)\nG1 X20 F500\n'),
        ]);
        const toolsPerLine: unknown[] = [];
        const vm = new GCodeVirtualizer({
            addLine: (modal) => toolsPerLine.push(modal.tool),
            addCurve: () => {},
            addArcCurve: () => {},
            collate: true,
        });
        gcode.split('\n').forEach((line) => vm.virtualize(line));
        const stats = vm.generateFileStats();

        expect(stats.toolchanges).toHaveLength(2);
        expect(new Set(toolsPerLine).size).toBe(2);
    });
});

describe('GCodeVirtualizer job queue markers with bare T words', () => {
    const toolsFor = (files: [string, string][]) => {
        const { gcode } = stitchQueue(
            files.map(([name, body]) => createQueueFile(name, body)),
        );
        const toolsPerLine: unknown[] = [];
        const vm = new GCodeVirtualizer({
            addLine: (modal) => toolsPerLine.push(modal.tool),
            addCurve: () => {},
            addArcCurve: () => {},
            collate: true,
        });
        gcode.split('\n').forEach((line) => vm.virtualize(line));
        return { toolsPerLine, stats: vm.generateFileStats() };
    };

    // Vectric posts start with `T1` and no M6; the stitcher leaves that line
    // in, so it must not override the marker's tool.
    it('keeps a distinct tool per file when files start with a bare T1', () => {
        const { toolsPerLine, stats } = toolsFor([
            ['A.gcode', 'T1\nG20\nG0 X0 Y0\nG1 X10 F500\n'],
            ['B.gcode', 'T1\nG20\nG0 X0 Y0\nG1 X20 F500\n'],
        ]);
        expect(stats.toolchanges).toHaveLength(2);
        expect(new Set(toolsPerLine).size).toBe(2);
    });

    it('keeps a distinct tool per file when bare T and T M6 files are mixed', () => {
        const { toolsPerLine } = toolsFor([
            ['A.gcode', 'T1\nG0 X0 Y0\nG1 X10 F500\n'],
            ['B.gcode', 'T2 M6\nG0 X0 Y0\nG1 X20 F500\n'],
            ['C.gcode', 'G0 X0 Y0 T3\nG1 X30 F500\n'],
        ]);
        expect(new Set(toolsPerLine).size).toBe(3);
    });
});
