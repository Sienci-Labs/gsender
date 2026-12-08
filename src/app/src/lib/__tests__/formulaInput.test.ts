import {
    formatFormula,
    nudgeNumber,
    toFormulaInput,
} from 'app/lib/formulaInput';

describe('formatFormula', () => {
    it.each([
        ['=50+100', '= 50 + 100'],
        ['=  50   +100', '= 50 + 100'],
        ['=50+', '= 50 + '],
        ['=50*-2', '= 50 * -2'],
        ['=-5+3', '= -5 + 3'],
        ['=(10-4)/2', '= (10 - 4) / 2'],
        ['=( 10 - 4 )', '= (10 - 4)'],
        ['=2^3', '= 2 ^ 3'],
        ['=25.4x2', '= 25.4 x 2'],
        ['=12.', '= 12.'],
        ['=50 100', '= 50 100'],
        ['=50+=100', '= 50 + 100'],
        ['=', '= '],
    ])('%s -> "%s"', (input, expected) => {
        expect(formatFormula(input)).toBe(expected);
    });
});

describe('toFormulaInput', () => {
    it.each([
        // [next, previous, caret, expected text, expected caret]
        // "=" over a selected value replaces it
        ['=', '165.59', 1, '= ', 2],
        ['=', '', 1, '= ', 2],
        ['=50+100', '', 7, '= 50 + 100', 10],
        ['165.59+', '165.59', 7, '= 165.59 + ', 11],
        ['(165.59', '165.59', 1, '= (165.59', 3],
        ['2x', '2', 2, '= 2 x ', 6],
        // "=" anywhere starts a formula
        ['165.59=', '165.59', 7, '= 165.59', 8],
        ['16=5.59', '165.59', 3, '= 165.59', 4],
        // spacing as a formula is typed
        ['= 50+', '= 50', 5, '= 50 + ', 7],
        ['= 50 + 100*', '= 50 + 100', 11, '= 50 + 100 * ', 13],
        // operator typed in the middle keeps the caret after it
        ['= 50+ 100', '= 50 100', 5, '= 50 + 100', 7],
    ])('"%s" (was "%s") -> "%s"', (next, previous, caret, text, newCaret) => {
        expect(toFormulaInput(next, previous, caret)).toEqual({
            text,
            caret: newCaret,
        });
    });

    it.each([
        ['-', '165.59'],
        ['-5', ''],
        ['+5', ''],
        ['12.', '12'],
        ['.5', ''],
        ['', '165.59'],
        // already formatted
        ['= 50 + 1', '= 50 + '],
        // deleting inside a formula is left alone, so Backspace works
        ['= 50 +', '= 50 + '],
        ['= 50', '= 50 '],
    ])('"%s" (was "%s") stays as typed', (next, previous) => {
        expect(toFormulaInput(next, previous, next.length)).toBeNull();
    });
});

describe('nudgeNumber', () => {
    it.each([
        ['12.30', 1, '13.30'],
        ['12.30', -1, '11.30'],
        ['5', 1, '6'],
        ['0.50', -1, '-0.50'],
        ['-1.00', 1, '0.00'],
    ])('%s %+d -> %s', (text, delta, expected) => {
        expect(nudgeNumber(text, delta)).toBe(expected);
    });

    it.each(['', '= 50 + 1', 'abc'])('leaves "%s" alone', (text) => {
        expect(nudgeNumber(text, 1)).toBeNull();
    });
});
