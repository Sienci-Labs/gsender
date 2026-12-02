import { createFastLineScanScratch, scanLineFast } from '../GCodeParser';

const isInvalid = (line: string): boolean =>
    scanLineFast(line, createFastLineScanScratch()).hasInvalidTokens;

describe('scanLineFast invalid-line detection', () => {
    it('accepts a G83 peck drilling cycle with a Q word', () => {
        expect(
            isInvalid('G98 G83 X86.113 Y-86.113 Z6.55 R24.05 Q0.794 F400'),
        ).toBe(false);
    });

    it('accepts the letters grblHAL parses on every build', () => {
        expect(isInvalid('G73 X1 Y1 Z-2 R1 q0.5 F300')).toBe(false);
        expect(isInvalid('G76 P1.5 Z-10 I-0.5 J0.2 K1 Q29.5 H2 E1 L2')).toBe(
            false,
        );
        expect(isInvalid('G1 X10 D2')).toBe(false);
    });

    it.each(['G1 B10', 'G1 C90', 'G1 U5', 'G1 V5', 'G1 W5', 'O100'])(
        'still flags build-dependent word %s',
        (line) => {
            expect(isInvalid(line)).toBe(true);
        },
    );

    it('flags malformed tokens', () => {
        expect(isInvalid('G1 X')).toBe(true);
        expect(isInvalid('G1 X10 &')).toBe(true);
    });

    it('ignores letters inside comments', () => {
        expect(isInvalid('G0 X1 (W is fine here) ; and B here')).toBe(false);
    });
});
