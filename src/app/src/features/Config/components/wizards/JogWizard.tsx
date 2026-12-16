import controller from 'app/lib/controller.ts';
import Button from 'app/components/Button';
import { tr } from 'app/i18n';

interface JogWizardProps {
    axis: string;
    disabled: boolean;
}

export function JogWizard({
    axis,
    disabled = false,
}: JogWizardProps): JSX.Element {
    const jogPlus = () => {
        controller.command('gcode', `$J=G21G91${axis}10F1000`);
    };
    const jogMinus = () => {
        controller.command('gcode', `$J=G21G91${axis}-10F1000`);
    };
    return (
        <div className="flex flex-row gap-4 items-center">
            <Button variant="primary" disabled={disabled} onClick={jogMinus}>
                {tr('Jog')} {axis}-
            </Button>
            <Button variant="primary" disabled={disabled} onClick={jogPlus}>
                {tr('Jog')} {axis}+
            </Button>
        </div>
    );
}
