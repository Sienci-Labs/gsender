/**
 * Small, safe arithmetic evaluator for numeric input fields.
 *
 * Like a spreadsheet, a value starting with "=" is treated as a formula:
 *   "=50 + 100"      -> 150
 *   "=(10 - 4) / 2"  -> 3
 *   "=2^3 * -1"      -> -8
 *
 * Supports + - * / ^ (power), parentheses, unary +/- and decimals.
 * Never uses eval/Function, so arbitrary code can't be run from an input.
 */

export const MATH_PREFIX = '=';

export function isMathExpression(value: unknown): boolean {
    return typeof value === 'string' && value.trimStart().startsWith('=');
}

/** The expression without its leading "=". */
export function stripMathPrefix(value: string): string {
    return value.trimStart().replace(/^=/, '');
}

type Token =
    | { type: 'num'; value: number }
    | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
    | { type: 'paren'; value: '(' | ')' };

function tokenize(input: string): Token[] | null {
    const tokens: Token[] = [];
    let i = 0;
    while (i < input.length) {
        const ch = input[i];
        if (/\s/.test(ch)) {
            i++;
            continue;
        }
        if (/[0-9.]/.test(ch)) {
            let j = i;
            while (j < input.length && /[0-9.]/.test(input[j])) {
                j++;
            }
            const text = input.slice(i, j);
            // reject things like "1.2.3" or a bare "."
            if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) {
                return null;
            }
            tokens.push({ type: 'num', value: Number(text) });
            i = j;
            continue;
        }
        if (ch === 'x' || ch === 'X' || ch === '×') {
            tokens.push({ type: 'op', value: '*' });
            i++;
            continue;
        }
        if (ch === '÷') {
            tokens.push({ type: 'op', value: '/' });
            i++;
            continue;
        }
        if ('+-*/^'.includes(ch)) {
            tokens.push({
                type: 'op',
                value: ch as '+' | '-' | '*' | '/' | '^',
            });
            i++;
            continue;
        }
        if (ch === '(' || ch === ')') {
            tokens.push({ type: 'paren', value: ch });
            i++;
            continue;
        }
        return null;
    }
    return tokens;
}

/**
 * Recursive descent parser:
 *   expr   := term (('+' | '-') term)*
 *   term   := unary (('*' | '/') unary)*
 *   unary  := ('+' | '-') unary | power
 *   power  := atom ('^' unary)?
 *   atom   := number | '(' expr ')'
 */
function parse(tokens: Token[]): number | null {
    let pos = 0;
    const peek = () => tokens[pos];
    const isOp = (t: Token | undefined, ...ops: string[]) =>
        t?.type === 'op' && ops.includes(t.value);

    function expr(): number {
        let left = term();
        while (isOp(peek(), '+', '-')) {
            const op = tokens[pos++].value;
            const right = term();
            left = op === '+' ? left + right : left - right;
        }
        return left;
    }

    function term(): number {
        let left = unary();
        while (isOp(peek(), '*', '/')) {
            const op = tokens[pos++].value;
            const right = unary();
            left = op === '*' ? left * right : left / right;
        }
        return left;
    }

    function unary(): number {
        if (isOp(peek(), '+', '-')) {
            const op = tokens[pos++].value;
            const v = unary();
            return op === '-' ? -v : v;
        }
        return power();
    }

    function power(): number {
        const base = atom();
        if (isOp(peek(), '^')) {
            pos++;
            return base ** unary();
        }
        return base;
    }

    function atom(): number {
        const t = tokens[pos++];
        if (!t) {
            throw new Error('Unexpected end of expression');
        }
        if (t.type === 'num') {
            return t.value;
        }
        if (t.type === 'paren' && t.value === '(') {
            const v = expr();
            const close = tokens[pos++];
            if (!close || close.type !== 'paren' || close.value !== ')') {
                throw new Error('Missing closing parenthesis');
            }
            return v;
        }
        throw new Error('Unexpected token');
    }

    try {
        const result = expr();
        if (pos !== tokens.length) {
            return null;
        }
        return result;
    } catch {
        return null;
    }
}

/** Results are kept to this many decimal places, e.g. =10/3 -> 3.333 */
export const MATH_DECIMALS = 3;

/**
 * Rounds to MATH_DECIMALS places, which also clears floating point noise
 * such as 0.1 + 0.2 = 0.30000000000000004.
 */
function tidy(n: number): number {
    const factor = 10 ** MATH_DECIMALS;
    // toPrecision first so values like 1.0005 aren't nudged down by float error
    const rounded =
        Math.round(Number.parseFloat((n * factor).toPrecision(12))) / factor;
    // avoid -0
    return rounded === 0 ? 0 : rounded;
}

/**
 * Evaluates an arithmetic expression (with or without a leading "=").
 * The result is rounded to MATH_DECIMALS (3) decimal places.
 * Returns null when the expression is empty, malformed, or not finite
 * (e.g. division by zero).
 */
export function evaluateMathExpression(input: string): number | null {
    const body = stripMathPrefix(String(input ?? ''));
    if (body.trim() === '') {
        return null;
    }
    const tokens = tokenize(body);
    if (!tokens || tokens.length === 0) {
        return null;
    }
    const result = parse(tokens);
    if (result === null || !Number.isFinite(result)) {
        return null;
    }
    return tidy(result);
}

/**
 * Converts a field value into a number: formulas starting with "=" are
 * evaluated, anything else goes through Number(). Returns null if invalid.
 */
export function resolveNumericInput(value: string | number): number | null {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (isMathExpression(value)) {
        return evaluateMathExpression(value);
    }
    if (String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}
