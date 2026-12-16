import { tr } from 'app/i18n';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from 'app/components/shadcn/Select.tsx';

export interface SelectSettingInputProps {
    options: string[] | number[];
    labels?: (string | number)[];
    index: number;
    subIndex?: number;
    value: string | number;
    onChange: (v: any) => void;
    disabled: () => boolean;
}

export function SelectSettingInput({
    options = [],
    labels,
    value = '',
    onChange,
    disabled = () => false,
}: SelectSettingInputProps): React.ReactNode {
    const isDisabled = disabled();
    return (
        <Select
            onValueChange={onChange}
            disabled={isDisabled}
            value={`${value}`}
        >
            <SelectTrigger className="bg-white bg-opacity-100 dark:border-gray-500 ring-1 ring-gray-300 rounded-md">
                <SelectValue placeholder={tr(String(value))}>
                    {tr(String(labels?.[options.indexOf(value)] ?? value))}
                </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-white bg-opacity-100 dark:border-gray-500 ring-1 ring-gray-300 rounded-md">
                {options.map((o, i) => (
                    <SelectItem key={`${o}`} value={`${o}`}>
                        {tr(String(labels?.[i] ?? o))}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
