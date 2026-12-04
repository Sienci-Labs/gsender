import { isMathExpression, MATH_PREFIX } from 'app/lib/mathExpression';

/** Formulas are shown as "= 50 + 100", with a space after the "=". */
export const FORMULA_START = `${MATH_PREFIX} `;

// Characters that only make sense in a formula, not in a plain number
const OPERATOR_CHARS = /[+\-*/^()x×÷]/i;
const BINARY_OPERATORS = '+-*/^xX×÷';
// A number, or one still being typed: "", "-", ".", "-.5", "12."
const PARTIAL_NUMBER = /^\s*[-+]?\d*\.?\d*\s*$/;

type Piece = 'num' | 'op' | 'unary' | 'open' | 'close' | 'other';

/**
 * Lays out a formula as "= 50 + 100": one space after the "=", single
 * spaces around binary operators, none inside parentheses or after a sign
 * ("= 50 * -2", "= (10 - 4) / 2"). Numbers are kept as typed, so a value
 * still being entered ("12.") isn't changed. Extra "=" signs are dropped.
 */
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

/**
 * Where the caret goes in the formatted text: after the same number of
 * typed characters (ignoring spaces and "="), and past the space that
 * follows an operator so the next character lands after it.
 */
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

/**
 * Decides whether an edit should switch a numeric field into formula mode
 * or tidy a formula, and returns the text and caret position to use:
 *   - "=" typed over the whole value keeps it: 165.59 -> "= 165.59"
 *   - "=" typed anywhere starts a formula: "165.59=" -> "= 165.59"
 *   - an operator typed into a number starts one: "165.59+" -> "= 165.59 + "
 *   - formulas get spaces around operators: "= 50+100" -> "= 50 + 100"
 * A leading sign ("-5") stays a plain number, and deletions inside a
 * formula are left alone so Backspace can remove spaces. Works from the
 * change itself, so it covers typing, paste and on-screen keyboards alike.
 * Returns null to keep the edit as it is.
 */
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
    } else if (!wasFormula && next.trim() === MATH_PREFIX) {
        const text = `${FORMULA_START}${previous.trim()}`;
        return { text, caret: text.length };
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
