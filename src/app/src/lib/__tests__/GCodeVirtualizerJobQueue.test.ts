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
