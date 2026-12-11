import { Switch } from 'app/components/shadcn/Switch';
import Button from 'app/components/Button';
import { homeMachine } from 'app/features/DRO/utils/DRO.ts';
import cn from 'classnames';
import Tooltip from 'app/components/Tooltip';
import { tr } from 'app/i18n';

interface HomingSwitchProps {
    onChange: () => void;
    homingValue: boolean;
    disabled: boolean;
    singleAxisHoming: boolean;
}

export function HomingSwitch({
    onChange,
    homingValue,
    disabled,
    singleAxisHoming,
}: HomingSwitchProps) {
    return (
        <>
            <Tooltip content={tr('Toggle single axis homing')} side="bottom">
                <div className="flex items-center">
                    <Switch
                        onChange={onChange}
                        checked={homingValue}
                        disabled={disabled}
                        className={cn({ hidden: !singleAxisHoming })}
                        aria-label={tr('Toggle single axis homing')}
                    />
                </div>
            </Tooltip>

            <Tooltip content={tr('Run homing')} side="bottom">
                <Button
                    variant="primary"
                    onClick={homeMachine}
                    disabled={disabled}
                    size="responsive"
                >
                    {tr('Home')}
                </Button>
            </Tooltip>
        </>
    );
}
