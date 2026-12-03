import manualToolChange from 'app/wizards/manualToolchange';
import semiautoToolChange from 'app/wizards/semiautoToolchange';
import {
    adaptForJobQueue,
    getQueueComment,
    getQueueToolLabel,
} from 'app/wizards/jobQueueChange';

const info = {
    entry: {
        name: '02-Profile.gcode',
        bitLabel: '1/4in Flat End Mill',
        toolNumber: 2,
    },
    index: 2,
    total: 3,
};

const allLines = (instructions) =>
    instructions.steps.flatMap((step) =>
        step.substeps.flatMap((substep) =>
            (substep.actions ?? []).flatMap(
                (action) => action.gcodeLines ?? [],
            ),
        ),
    );

describe('adaptForJobQueue', () => {
    it.each([
        ['manual', manualToolChange()],
        ['semiauto', semiautoToolChange(2)],
    ])('replaces the %s resume step with XY check + start file', (_, base) => {
        const adapted = adaptForJobQueue(base, info);

        // base steps minus resume, plus XY check and start
        expect(adapted.steps).toHaveLength(base.steps.length + 1);
        const lines = allLines(adapted);
        // No return to where the previous file stopped
        expect(lines.some((line) => line.includes('XPOS'))).toBe(false);
        expect(lines).toContain('G90 G0 X0 Y0');
        expect(lines).toContain('G10 L20 P0 X0 Y0');

        // Last action of the last step resumes the program
        const last = adapted.steps[adapted.steps.length - 1];
        const lastSubstep = last.substeps[last.substeps.length - 1];
        const lastAction = lastSubstep.actions[lastSubstep.actions.length - 1];
        expect(lastAction.gcodeLines[lastAction.gcodeLines.length - 1]).toBe(
            '%toolchange_complete',
        );
        // Keeps the base setup (saved globals) and probing
        expect(adapted.onStart).toBe(base.onStart);
        expect(lines.some((line) => line.startsWith('G38.2'))).toBe(true);
    });

    it('labels the banner by tool number, or by file when there is none', () => {
        expect(getQueueToolLabel(info)).toBe('T2');
        expect(
            getQueueToolLabel({
                ...info,
                entry: { ...info.entry, toolNumber: null },
            }),
        ).toContain('2');
        expect(getQueueComment(info)).toBe(
            '02-Profile.gcode\n1/4in Flat End Mill',
        );
    });
});
