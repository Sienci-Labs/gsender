import Select from 'react-select';
import cx from 'classnames';

import Tooltip from 'app/components/Tooltip';

import { Spindle } from '../definitions';
import { tr } from 'app/i18n';

type FormattedSpindle = {
    label: string;
    value: string | number;
};

type Props = {
    spindles: Spindle[];
    onChange: (selectedOption: FormattedSpindle | null) => void;
    onMenuOpen: () => void;
    spindle: Spindle | null;
    disabled: boolean;
};

const formatSpindles = (spindles: Spindle[] = []): FormattedSpindle[] => {
    return spindles.map((spindle) => ({
        label: `${spindle.label} (${spindle.capabilities})`,
        value: spindle.id,
    }));
};

const SpindleSelector = ({
    spindles,
    onChange,
    onMenuOpen,
    spindle,
    disabled,
}: Props) => {
    const spindleFormatted = { label: spindle.label, value: spindle.id };
    const formattedSpindles = formatSpindles(spindles);

    return (
        <Tooltip content={tr('Select a spindle')}>
            <div
                className={cx('flex gap-1 justify-center w-full items-center', {
                    'cursor-not-allowed': disabled,
                })}
            >
                <Select<FormattedSpindle>
                    options={formattedSpindles}
                    placeholder={tr('Default Spindle')}
                    value={spindleFormatted}
                    onChange={onChange}
                    onMenuOpen={onMenuOpen}
                    className="w-full z-10"
                    menuPlacement="top"
                    isDisabled={disabled}
                    aria-label={tr('Select spindle')}
                />
            </div>
        </Tooltip>
    );
};

export default SpindleSelector;
