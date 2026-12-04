import { usePostHog } from '@posthog/react';
import type { Axis } from 'app/features/DRO/utils/DRO.ts';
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

export interface WCSInputProps {
    value: string;
    disabled?: boolean;
    movementHandler?: (t: string | number, s: Axis) => void;
    axis: Axis;
}

// text-xl, shrinking as far as this to keep a long formula inside the cell
const MAX_FONT_PX = 20;
const MIN_FONT_PX = 9;

/**
 * Work position field. Plain numbers set the offset on Enter. Typing "="
 * or an operator (+ - * / ^ ( )) switches to formula mode, shown as
 * "= 165.59 + 10" like a spreadsheet: the text turns bold
 * orange. Enter evaluates it; Escape or blur cancels. Text that is too long
 * for the cell shrinks to fit rather than overflowing.
 */
export function WCSInput({
    value = '0.00',
    disabled = false,
    movementHandler,
    axis,
}: WCSInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const setCaret = usePendingCaret(inputRef);
    const posthog = usePostHog();
    const [isFocused, setIsFocused] = useState(false);
    const [text, setText] = useState(String(value ?? ''));
    const [invalid, setInvalid] = useState(false);
    const mathMode = isMathExpression(text);

    // Follow the machine position while the field isn't being edited
    useEffect(() => {
        if (!isFocused) {
            setText(String(value ?? ''));
        }
    }, [value, isFocused]);

    const reset = () => {
        setInvalid(false);
        setText(String(value ?? ''));
    };

    const commit = () => {
        const inputValue = mathMode
            ? evaluateMathExpression(text)
            : text.trim() === ''
              ? null
              : Number(text);

        if (inputValue === null || Number.isNaN(inputValue)) {
            if (mathMode) {
                // Leave the formula in place so it can be corrected
                setInvalid(true);
            } else {
                reset();
            }
            return;
        }

        movementHandler(inputValue, axis);
        posthog?.capture('manual_wcs_offset_updated', {
            axis,
            value: inputValue,
            formula: mathMode,
        });
        // Show the evaluated result until the new position arrives
        setInvalid(false);
        setText(String(inputValue));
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
                title={
                    invalid
                        ? 'Invalid formula'
                        : 'Type = or an operator to enter a formula, e.g. = 50 + 100'
                }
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
                        : 'text-center text-blue-600 dark:text-blue-400 focus:bg-white',
                )}
                data-testid={`wcs-input-${axis}`}
            />
        </div>
    );
}
