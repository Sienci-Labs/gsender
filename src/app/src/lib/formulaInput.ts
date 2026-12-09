import {
    isMathExpression,
    MATH_PREFIX,
    MAX_REPORTABLE_VALUE,
} from 'app/lib/mathExpression';
import { type AxisRange, outOfRangeMessage } from 'app/lib/valueRange';

// Formulas are shown as "= 50 + 100", with a space after the "=".
export const FORMULA_START = `${MATH_PREFIX} `;

// Characters that only make sense in a formula, not in a plain number
const OPERATOR_CHARS = /[+\-*/^()x×÷]/i;
const BINARY_OPERATORS = '+-*/^xX×÷';
// A number, or one still being typed: "", "-", ".", "-.5", "12."
const PARTIAL_NUMBER = /^\s*[-+]?\d*\.?\d*\s*$/;

type Piece = 'num' | 'op' | 'unary' | 'open' | 'close' | 'other';

// Lays out a formula as "= 50 + 100": one space after the "=", single
// spaces around binary operators, none inside parentheses or after a sign
// ("= 50 * -2", "= (10 - 4) / 2"). Numbers are kept as typed, so a value
// still being entered ("12.") isn't changed. Extra "=" signs are dropped.
export function formatFormula(input: string): string {
    const body = input.trimStart().replace(/^=/, '');
    let out = '';
    let prev: Piece | null = null;
    // whether a space came since the previous piece
    let gap = false;

    for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch === MATH_PREFIX) {
            // drop extra "=" without splitting what's around it: "16=5" -> "165"
            continue;
        }
        if (/\s/.test(ch)) {
            gap = true;
            continue;
        }
        const hadGap = gap;
        gap = false;
        if (/[0-9.]/.test(ch)) {
            const startsNumber = prev !== 'num' || hadGap;
            // keep values that follow each other apart: "50 100", "(2) 3"
            if (
                startsNumber &&
                (prev === 'num' || prev === 'close' || prev === 'other') &&
                !out.endsWith(' ')
            ) {
                out += ' ';
            }
            out += ch;
            prev = 'num';
            continue;
        }
        if (BINARY_OPERATORS.includes(ch)) {
            const isSign =
                (ch === '-' || ch === '+') &&
                (prev === null ||
                    prev === 'op' ||
                    prev === 'unary' ||
                    prev === 'open');
            if (isSign) {
                out += ch;
                prev = 'unary';
            } else {
                out = `${out.trimEnd()} ${ch} `;
                prev = 'op';
            }
            continue;
        }
        if (ch === '(') {
            if (prev === 'num' || prev === 'close') {
                out += ' ';
            }
            out += ch;
            prev = 'open';
            continue;
        }
        if (ch === ')') {
            out = `${out.trimEnd()}${ch}`;
            prev = 'close';
            continue;
        }
        out += ch;
        prev = 'other';
    }

    return `${FORMULA_START}${out.trimStart()}`;
}

function isSignificant(ch: string) {
    return !/\s/.test(ch) && ch !== MATH_PREFIX;
}

// Where the caret goes in the formatted text: after the same number of
// typed characters (ignoring spaces and "="), and past the space that
// follows an operator so the next character lands after it.
function mapCaret(raw: string, caret: number | null, formatted: string) {
    if (caret === null) {
        return formatted.length;
    }
    let count = 0;
    for (let i = 0; i < Math.min(caret, raw.length); i++) {
        if (isSignificant(raw[i])) {
            count++;
        }
    }
    let pos = FORMULA_START.length;
    let seen = 0;
    while (pos < formatted.length && seen < count) {
        if (isSignificant(formatted[pos])) {
            seen++;
        }
        pos++;
    }
    if (
        formatted[pos] === ' ' &&
        BINARY_OPERATORS.includes(formatted[pos - 1] ?? '')
    ) {
        pos++;
    }
    return Math.min(pos, formatted.length);
}

// Decides whether an edit should switch a numeric field into formula mode
// or tidy a formula, and returns the text and caret position to use:
//   - "=" typed over the whole value replaces it, like any text field: "= "
//   - "=" typed anywhere else starts a formula: "165.59=" -> "= 165.59"
//   - an operator typed into a number starts one: "165.59+" -> "= 165.59 + "
//   - formulas get spaces around operators: "= 50+100" -> "= 50 + 100"
// A leading sign ("-5") stays a plain number, and deletions inside a
// formula are left alone so Backspace can remove spaces. Works from the
// change itself, so it covers typing, paste and on-screen keyboards alike.
// Returns null to keep the edit as it is.
export function toFormulaInput(
    next: string,
    previous: string,
    caret: number | null,
): { text: string; caret: number } | null {
    const wasFormula = isMathExpression(previous);

    if (wasFormula && isMathExpression(next)) {
        if (next.length < previous.length) {
            return null;
        }
    } else if (
        !next.includes(MATH_PREFIX) &&
        (PARTIAL_NUMBER.test(next) || !OPERATOR_CHARS.test(next))
    ) {
        return null;
    }

    const text = formatFormula(next);
    if (text === next) {
        return null;
    }
    return { text, caret: mapCaret(next, caret, text) };
}

// Why a numeric field's entry can't be used: a malformed formula, a value
// too large for the controller to report back, or one outside the range
// the field allows.
export type FieldError = 'formula' | 'range' | 'bounds';

// The tooltip for a numeric field that accepts formulas.
export function fieldTitle(
    error: FieldError | null,
    range: AxisRange | null | undefined,
    decimals: number,
): string {
    if (error === 'range') {
        return `Too large: the controller can't report values beyond ±${MAX_REPORTABLE_VALUE}`;
    }
    if (error === 'bounds' && range) {
        return outOfRangeMessage(range, decimals);
    }
    if (error) {
        return 'Invalid formula';
    }
    return 'Type = or an operator to enter a formula, e.g. = 50 + 100';
}

// Steps a plain number by delta, keeping the decimals it was typed with
// ("12.30" + 1 -> "13.30"), like the arrow keys on a number input. Returns
// null for anything else, such as a formula or a blank field.
export function nudgeNumber(text: string, delta: number): string | null {
    const trimmed = text.trim();
    const n = Number(trimmed);
    if (trimmed === '' || isMathExpression(trimmed) || !Number.isFinite(n)) {
        return null;
    }
    const decimals = (trimmed.split('.')[1] ?? '').length;
    const next = (n + delta).toFixed(decimals);
    return Number(next) === 0 ? (0).toFixed(decimals) : next;
}
