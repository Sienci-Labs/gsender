import {
    evaluateEntry,
    evaluateFormula,
    isMathExpression,
} from 'app/lib/mathExpression';

const evaluate = (input: string) => evaluateFormula(input).value ?? null;

describe('evaluateFormula values', () => {
    it.each([
        ['=50 + 100', 150],
        ['=50+100', 150],
        ['= 10 - 4 / 2', 8],
        ['=(10 - 4) / 2', 3],
        ['=2^3', 8],
        ['=2^3^2', 512],
        ['=-2^2', -4],
        ['=-5 + 3', -2],
        ['=--5', 5],
        ['=3 * -2', -6],
        ['=0.1 + 0.2', 0.3],
        ['=.5 * 4', 2],
        ['=25.4 x 2', 50.8],
        ['=10 ÷ 4', 2.5],
        ['42', 42],
        ['=10 / 3', 3.333],
        ['=2 / 3', 0.667],
        ['=-2 / 3', -0.667],
        ['=1.0005', 1.001],
        ['=1.23449', 1.234],
        ['=-0.0001', 0],
        ['=4294967295', 4294967295],
        ['=-4294967295', -4294967295],
    ])('%s -> %s', (input, expected) => {
        expect(evaluate(input)).toBe(expected);
    });

    it.each([
        '=',
        '=   ',
        '=1 +',
        '=(1 + 2',
        '=1 + 2)',
        '=1.2.3',
        '=abc',
        '=1 / 0',
        '=alert(1)',
        '=1 2',
        // beyond what the controller can report back
        '=4294967296',
        '=-4294967296',
        '=1145384810510000',
        '=10^21',
    ])('%s is invalid', (input) => {
        expect(evaluate(input)).toBeNull();
    });
});

describe('evaluateFormula', () => {
    it('tells a bad formula from one that is too large', () => {
        expect(evaluateFormula('=1 +')).toEqual({ error: 'formula' });
        expect(evaluateFormula('=2^40')).toEqual({ error: 'range' });
        expect(evaluateFormula('=2^31')).toEqual({ value: 2147483648 });
    });
});

describe('isMathExpression', () => {
    it('detects a leading equals sign', () => {
        expect(isMathExpression('=1+1')).toBe(true);
        expect(isMathExpression('  =1+1')).toBe(true);
        expect(isMathExpression('1+1')).toBe(false);
        expect(isMathExpression(5)).toBe(false);
    });
});

describe('evaluateEntry', () => {
    it('reads plain numbers and formulas', () => {
        expect(evaluateEntry('3.5')).toEqual({ value: 3.5 });
        expect(evaluateEntry('=1+2')).toEqual({ value: 3 });
        expect(evaluateEntry('=1+')).toEqual({ error: 'formula' });
        expect(evaluateEntry('4294967296')).toEqual({ error: 'range' });
    });

    it('has nothing to commit for blank or non-numeric text', () => {
        expect(evaluateEntry('')).toBeNull();
        expect(evaluateEntry('  ')).toBeNull();
        expect(evaluateEntry('abc')).toBeNull();
    });
});
