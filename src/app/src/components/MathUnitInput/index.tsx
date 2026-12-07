import { Label } from 'app/components/Label';
import { IMPERIAL_UNITS } from 'app/constants';
import { type AxisRange, isInRange } from 'app/lib/valueRange';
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

export interface MathUnitInputProps {
    units: string;
    label?: string;
    value: string | number;
    // Called with the committed number (formulas are already evaluated).
    onValueChange: (value: number) => void;
    disabled?: boolean;
    // Told whenever the field becomes valid or invalid
    onValidityChange?: (valid: boolean) => void;
    // Values the field accepts, in its units. No limit when null or missing.
    range?: AxisRange | null;
}

// about 7ch of text-sm; in rem so it doesn't change with the fitted font size
const BASE_WIDTH = '3.5rem';
// text-sm, shrinking as far as this to keep a long formula inside the field
const MAX_FONT_PX = 14;
const MIN_FONT_PX = 8;

// A unit input that accepts plain numbers or spreadsheet-style formulas.
// Typing "=" or an operator (+ - * / ^ ( )) switches to formula mode
// ("= 165.59 + 10", bold orange text), and the
// formula is evaluated on Enter or blur. Escape cancels. Text that is too
// long for the field shrinks to fit rather than overflowing.
export function MathUnitInput({
    units,
    value,
    label,
    disabled,
    onValueChange,
    onValidityChange,
    range,
}: MathUnitInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const setCaret = usePendingCaret(inputRef);
    const [isFocused, setIsFocused] = useState(false);
    const [text, setText] = useState(String(value));
    // Why the current text can't be committed, if it can't
    const [error, setError] = useState<FieldError | null>(null);
    const invalid = error !== null;

    // Follow the value while not editing, but keep a rejected entry on
    // screen (in red) so it can be fixed
    useEffect(() => {
        if (!isFocused && !invalid) {
            setText(String(value));
        }
    }, [value, isFocused, invalid]);

    useEffect(() => {
        onValidityChange?.(!invalid);
    }, [invalid, onValidityChange]);

    const mathMode = !disabled && isMathExpression(text);

    const reset = () => {
        setError(null);
        setText(String(value));
    };

    // Returns true when the field was committed (or nothing changed).
    const commit = (): boolean => {
        const entry = evaluateEntry(text);
        if (entry === null) {
            reset();
            return true;
        }
        // A rejected entry stays in red, and Go! is disabled, until it's fixed
        if (entry.error) {
            setError(entry.error);
            return false;
        }
        const result = entry.value;
        if (range && !isInRange(result, range)) {
            setError('bounds');
            return false;
        }
        setError(null);
        setText(String(result));
        if (String(result) !== String(value)) {
            onValueChange(result);
        }
        return true;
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
            e.stopPropagation();
            reset();
            inputRef.current?.blur();
        }
    };

    const onBlur = () => {
        setIsFocused(false);
        // A rejected entry stays in red; Escape restores the last good value
        commit();
    };

    const displayText = disabled ? '0' : text;
    const fontSize = useFitFontSize(
        inputRef,
        displayText,
        MAX_FONT_PX,
        MIN_FONT_PX,
    );

    return (
        <div
            className={cx(
                'border border-gray-300 rounded flex flex-row items-center flex-1 justify-between pl-2 pr-2 gap-2 dark:border-outline',
                {
                    'opacity-50': disabled,
                },
            )}
        >
            {label && <Label className="flex items-center">{label}</Label>}
            <div
                className={cx(
                    'flex flex-row items-center min-w-0 justify-end',
                    {
                        // formulas use the whole row so they need less shrinking
                        'flex-1': mathMode,
                    },
                )}
            >
                <input
                    ref={inputRef}
                    type="text"
                    inputMode={mathMode ? 'text' : 'decimal'}
                    value={displayText}
                    disabled={disabled}
                    onFocus={() => setIsFocused(true)}
                    onChange={onChange}
                    onKeyDown={onKeyDown}
                    onBlur={onBlur}
                    style={{
                        width: mathMode ? '100%' : BASE_WIDTH,
                        fontSize: `${fontSize}px`,
                    }}
                    aria-label={label || undefined}
                    aria-invalid={invalid || undefined}
                    title={fieldTitle(
                        error,
                        range,
                        units === IMPERIAL_UNITS ? 3 : 2,
                    )}
                    className={cx(
                        // no text-size class: Tailwind is !important here and would override
                        // the fitted font size set in style
                        'min-w-0 max-w-full border-none p-0 outline-none focus:outline-none',
                        mathMode
                            ? 'h-7 my-1.5 rounded font-mono font-bold px-1 text-left bg-gray-100 dark:bg-surface-raised'
                            : 'h-10 text-center bg-transparent',
                        invalid
                            ? 'text-red-500'
                            : mathMode
                              ? 'text-orange-400 dark:text-orange-300'
                              : 'text-robin-500 dark:text-content-primary',
                    )}
                />
                <span className="shrink-0 pl-1 text-xs text-gray-600 dark:text-content-primary">
                    {units}
                </span>
            </div>
        </div>
    );
}

export default MathUnitInput;
