import { Label } from 'app/components/Label';
import { useFitFontSize } from 'app/hooks/useFitFontSize';
import { usePendingCaret } from 'app/hooks/usePendingCaret';
import {
    evaluateMathExpression,
    isMathExpression,
} from 'app/lib/mathExpression';
import { toFormulaInput } from 'app/lib/formulaInput';
import cx from 'classnames';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

export interface MathUnitInputProps {
    units: string;
    label?: string;
    value: string | number;
    /** Called with the committed number (formulas are already evaluated). */
    onValueChange: (value: number) => void;
    disabled?: boolean;
}

// about 7ch of text-sm; in rem so it doesn't change with the fitted font size
const BASE_WIDTH = '3.5rem';
// text-sm, shrinking as far as this to keep a long formula inside the field
const MAX_FONT_PX = 14;
const MIN_FONT_PX = 8;

/**
 * A unit input that accepts plain numbers or spreadsheet-style formulas.
 * Typing "=" or an operator (+ - * / ^ ( )) switches to formula mode
 * ("= 165.59 + 10", bold orange text), and the
 * formula is evaluated on Enter or blur. Escape cancels. Text that is too
 * long for the field shrinks to fit rather than overflowing.
 */
export function MathUnitInput({
    units,
    value,
    label,
    disabled,
    onValueChange,
}: MathUnitInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const setCaret = usePendingCaret(inputRef);
    const [isFocused, setIsFocused] = useState(false);
    const [text, setText] = useState(String(value));
    const [invalid, setInvalid] = useState(false);

    useEffect(() => {
        if (!isFocused) {
            setText(String(value));
        }
    }, [value, isFocused]);

    const mathMode = !disabled && isMathExpression(text);

    const reset = () => {
        setInvalid(false);
        setText(String(value));
    };

    // Returns true when the field was committed (or nothing changed).
    const commit = (): boolean => {
        if (mathMode) {
            const result = evaluateMathExpression(text);
            if (result === null) {
                setInvalid(true);
                return false;
            }
            setInvalid(false);
            setText(String(result));
            onValueChange(result);
            return true;
        }
        const trimmed = text.trim();
        const n = Number(trimmed);
        if (trimmed === '' || Number.isNaN(n)) {
            reset();
            return true;
        }
        if (String(n) !== String(value)) {
            onValueChange(n);
        }
        return true;
    };

    const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setInvalid(false);
        // "=" or an operator switches to a formula, e.g. 165.59 -> "= 165.59"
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

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            commit();
        } else if (e.key === 'Escape') {
            e.stopPropagation();
            reset();
            inputRef.current?.blur();
        }
    };

    const onBlur = () => {
        setIsFocused(false);
        if (!commit()) {
            // Invalid formula on blur: fall back to the last good value
            reset();
        }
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
                    title={
                        invalid
                            ? 'Invalid formula'
                            : 'Type = or an operator to enter a formula, e.g. = 50 + 100'
                    }
                    className={cx(
                        // no text-size class: Tailwind is !important here and would override
                        // the fitted font size set in style
                        'min-w-0 max-w-full border-none p-0 outline-none focus:outline-none',
                        mathMode
                            ? 'h-7 my-1.5 rounded font-mono font-bold px-1 text-left bg-gray-100 dark:bg-surface-raised'
                            : 'h-10 text-center bg-transparent text-robin-500 dark:text-content-primary',
                        mathMode &&
                            (invalid
                                ? 'text-red-500'
                                : 'text-orange-400 dark:text-orange-300'),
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
