import { usePostHog } from '@posthog/react';
import type { Axis } from 'app/features/DRO/utils/DRO.ts';
import { type AxisRange, formatFixed, isInRange } from 'app/lib/valueRange';
import { useFitFontSize } from 'app/hooks/useFitFontSize';
import { usePendingCaret } from 'app/hooks/usePendingCaret';
import { useWheelNudge } from 'app/hooks/useWheelNudge';
import { evaluateEntry, isMathExpression } from 'app/lib/mathExpression';
import {
    type FieldError,
    fieldTitle,
    nudgeNumber,
    toFormulaInput,
} from 'app/lib/formulaInput';
import cx from 'classnames';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

export interface WCSInputProps {
    value: string;
    disabled?: boolean;
    movementHandler?: (t: string | number, s: Axis) => void;
    axis: Axis;
    // Values this field accepts, in the units shown: work positions that
    // keep work zero on the machine. No limit when null or missing.
    range?: AxisRange | null;
}

// text-xl, shrinking as far as this to keep a long formula inside the cell
const MAX_FONT_PX = 20;
const MIN_FONT_PX = 9;

// How many decimals the DRO shows, from the displayed value: "12.30" -> 2
function decimalsOf(shown: string): number {
    return (String(shown ?? '').split('.')[1] ?? '').length;
}

// Work position field. Plain numbers set the offset on Enter. Typing "="
// or an operator (+ - * / ^ ( )) switches to formula mode, shown as
// "= 165.59 + 10" like a spreadsheet: the text turns bold
// orange. Enter evaluates it and sends the result rounded to the
// decimals shown; Escape or clicking away cancels without sending. Text that is too long
// for the cell shrinks to fit rather than overflowing.
export function WCSInput({
    value = '0.00',
    disabled = false,
    movementHandler,
    axis,
    range,
}: WCSInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const setCaret = usePendingCaret(inputRef);
    const posthog = usePostHog();
    const [isFocused, setIsFocused] = useState(false);
    const [text, setText] = useState(String(value ?? ''));
    // Why the current text can't be sent, if it can't
    const [error, setError] = useState<FieldError | null>(null);
    const invalid = error !== null;
    const mathMode = isMathExpression(text);

    // Follow the machine position while the field isn't being edited
    useEffect(() => {
        if (!isFocused) {
            setText(String(value ?? ''));
        }
    }, [value, isFocused]);

    const reset = () => {
        setError(null);
        setText(String(value ?? ''));
    };

    const commit = () => {
        const result = evaluateEntry(text);
        if (result === null) {
            reset();
            return;
        }
        if (result.error) {
            // Leave it in place, in red, so it can be corrected
            setError(result.error);
            return;
        }

        // Round to the decimals the DRO shows before sending, so what's sent
        // is exactly what's shown
        const shown = formatFixed(result.value, decimalsOf(value));
        const inputValue = Number(shown);
        if (range && !isInRange(inputValue, range)) {
            // Would put work zero off the machine: leave it in red
            setError('bounds');
            return;
        }
        movementHandler(inputValue, axis);
        posthog?.capture('manual_wcs_offset_updated', {
            axis,
            value: inputValue,
            formula: mathMode,
        });
        // Show the evaluated result until the new position arrives
        setError(null);
        setText(shown);
    };

    const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setError(null);
        // "=" or an operator switches to a formula, e.g. 165.59+ -> "= 165.59 + "
        const formula = toFormulaInput(
            e.target.value,
            text,
            e.target.selectionStart,
        );
        if (formula !== null) {
            setText(formula.text);
            setCaret(formula.caret);
            return;
        }
        setText(e.target.value);
    };

    // Arrow keys and the mouse wheel step a plain number by 1, like the
    // number input this replaced. Nothing is sent until Enter.
    const nudge = (direction: 1 | -1): boolean => {
        const next = nudgeNumber(text, direction);
        if (next === null) {
            return false;
        }
        setError(null);
        setText(next);
        return true;
    };
    useWheelNudge(inputRef, nudge);

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            commit();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            if (nudge(e.key === 'ArrowUp' ? 1 : -1)) {
                e.preventDefault();
            }
        } else if (e.key === 'Escape') {
            inputRef.current?.blur();
        }
    };

    const onBlur = () => {
        setIsFocused(false);
        reset();
    };

    const fontSize = useFitFontSize(inputRef, text, MAX_FONT_PX, MIN_FONT_PX);

    return (
        <div className="relative flex items-center h-7 w-[9ch] text-xl">
            <input
                ref={inputRef}
                type="text"
                inputMode={mathMode ? 'text' : 'decimal'}
                value={text}
                disabled={disabled}
                onFocus={() => setIsFocused(true)}
                onBlur={onBlur}
                onChange={onChange}
                onKeyDown={onKeyDown}
                aria-invalid={invalid || undefined}
                title={fieldTitle(error, range, decimalsOf(value))}
                style={{ fontSize: `${fontSize}px` }}
                className={cx(
                    'w-full h-full p-0 m-0 border-none outline-none font-mono font-bold bg-gray-100 dark:bg-surface-raised',
                    mathMode
                        ? cx(
                              'text-left',
                              invalid
                                  ? 'text-red-500'
                                  : 'text-orange-400 dark:text-orange-300',
                          )
                        : cx(
                              'text-center focus:bg-white',
                              invalid
                                  ? 'text-red-500'
                                  : 'text-blue-600 dark:text-blue-400',
                          ),
                )}
                data-testid={`wcs-input-${axis}`}
            />
        </div>
    );
}
