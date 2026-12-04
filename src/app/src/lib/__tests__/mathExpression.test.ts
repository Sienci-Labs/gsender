import {
    evaluateMathExpression,
    isMathExpression,
    resolveNumericInput,
} from 'app/lib/mathExpression';

describe('evaluateMathExpression', () => {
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
    ])('%s -> %s', (input, expected) => {
        expect(evaluateMathExpression(input)).toBe(expected);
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
    ])('%s is invalid', (input) => {
        expect(evaluateMathExpression(input)).toBeNull();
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

describe('resolveNumericInput', () => {
    it('handles numbers, numeric strings and formulas', () => {
        expect(resolveNumericInput(3)).toBe(3);
        expect(resolveNumericInput('3.5')).toBe(3.5);
        expect(resolveNumericInput('=1+2')).toBe(3);
        expect(resolveNumericInput('')).toBeNull();
        expect(resolveNumericInput('abc')).toBeNull();
        expect(resolveNumericInput('=1+')).toBeNull();
    });
});
