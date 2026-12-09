import manualToolChange from 'app/wizards/manualToolchange';
import semiautoToolChange from 'app/wizards/semiautoToolchange';
import {
    adaptForJobQueue,
    getQueueComment,
    getQueueToolLabel,
<<<<<<< HEAD
=======
    getQueueToolString,
>>>>>>> 02f0d514aa4bcff95f8708ee75307bdd326dad62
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
<<<<<<< HEAD
=======

    it('gives the XY check and start actions their own button labels', () => {
        const adapted = adaptForJobQueue(manualToolChange(), info);
        const queueSteps = adapted.steps.slice(-2);
        const actions = queueSteps.flatMap((step) =>
            step.substeps.flatMap((substep) => substep.actions ?? []),
        );
        expect(actions).toHaveLength(5);
        for (const action of actions) {
            expect(action.buttonLabel).toBeTruthy();
        }
    });
});

describe('job queue tool text', () => {
    it('names the bit by tool number, then bit label, then file', () => {
        expect(getQueueToolString(info)).toBe('T2');
        const noTool = { ...info, entry: { ...info.entry, toolNumber: null } };
        expect(getQueueToolString(noTool)).toBe('1/4in Flat End Mill');
        const bare = { ...noTool, entry: { ...noTool.entry, bitLabel: '' } };
        expect(getQueueToolString(bare)).toContain('02-Profile.gcode');
    });

    const renderText = (description) =>
        JSON.stringify(
            typeof description === 'function' ? description() : description,
        );

    it.each([
        ['manual', manualToolChange({ toolString: 'T7' })],
        ['semiauto', semiautoToolChange(2, { toolString: 'T7' })],
    ])(
        '%s bit change text uses the override, not the modal tool',
        (_, base) => {
            const bannerSubsteps = base.steps.flatMap((step) =>
                step.substeps.filter((substep) => substep.toolBanner),
            );
            expect(bannerSubsteps.length).toBeGreaterThan(0);
            for (const substep of bannerSubsteps) {
                const text = renderText(substep.description);
                expect(text).toContain('T7');
                expect(text).not.toContain('T0');
            }
        },
    );
});

describe('reference only (first file, bit installed)', () => {
    it.each([
        ['manual', manualToolChange({ referenceOnly: true }), 'G10 L20 P0 Z0'],
        [
            'semiauto',
            semiautoToolChange(1, { referenceOnly: true }),
            '%global.toolchange.TOOL_OFFSET=posz',
        ],
    ])(
        '%s skips the bit change but still takes a Z reference',
        (_, base, ref) => {
            const adapted = adaptForJobQueue(
                base,
                { ...info, index: 1 },
                {
                    referenceOnly: true,
                },
            );
            const substeps = adapted.steps.flatMap((step) => step.substeps);
            expect(substeps.some((substep) => substep.toolBanner)).toBe(false);

            const lines = allLines(adapted);
            expect(lines).toContain(ref);
            expect(lines.some((line) => line.startsWith('G38.2'))).toBe(true);
            expect(lines).toContain('G90 G0 X0 Y0');
            expect(lines[lines.length - 1]).toBe('%toolchange_complete');
            expect(adapted.intro.description).not.toBe(
                adaptForJobQueue(base, { ...info, index: 1 }).intro.description,
            );
        },
    );

    it('semiauto reference only does not re-probe a changed bit', () => {
        const lines = allLines(semiautoToolChange(1, { referenceOnly: true }));
        expect(lines).not.toContain(
            'G10 L20 P0 Z[global.toolchange.TOOL_OFFSET]',
        );
    });
>>>>>>> 02f0d514aa4bcff95f8708ee75307bdd326dad62
});

describe('use existing zero (first file, bit installed, XYZ zero set)', () => {
    const first = { ...info, index: 1 };

    it('Standard Re-zero goes straight to starting the file', () => {
        const base = manualToolChange({ referenceOnly: true });
        const adapted = adaptForJobQueue(base, first, {
            referenceOnly: true,
            useExistingZero: true,
            skipBaseSteps: true,
        });

        expect(adapted.steps).toHaveLength(1);
        const lines = allLines(adapted);
        // No probing, zeroing or moves
        expect(lines.some((line) => line.startsWith('G38.2'))).toBe(false);
        expect(lines.some((line) => line.startsWith('G10'))).toBe(false);
        expect(lines).not.toContain('G90 G0 X0 Y0');
        expect(lines[lines.length - 1]).toBe('%toolchange_complete');
        // onStart still saves the modals the start step restores
        expect(adapted.onStart).toBe(base.onStart);
    });

    it('tool length modes still record the bit length but skip the XY check', () => {
        const base = semiautoToolChange(1, { referenceOnly: true });
        const adapted = adaptForJobQueue(base, first, {
            referenceOnly: true,
            useExistingZero: true,
        });

        const lines = allLines(adapted);
        expect(lines).toContain('%global.toolchange.TOOL_OFFSET=posz');
        // Recording the length doesn't touch the work zero
        expect(lines.some((line) => line.startsWith('G10'))).toBe(false);
        expect(lines).not.toContain('G90 G0 X0 Y0');
        expect(lines[lines.length - 1]).toBe('%toolchange_complete');
    });

    it('skipBaseSteps does nothing without useExistingZero', () => {
        const base = manualToolChange();
        expect(
            adaptForJobQueue(base, info, { skipBaseSteps: true }).steps,
        ).toHaveLength(adaptForJobQueue(base, info).steps.length);
    });
});
