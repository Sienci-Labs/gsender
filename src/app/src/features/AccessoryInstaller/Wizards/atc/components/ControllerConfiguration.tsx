import { StepActionButton } from 'app/features/AccessoryInstaller/components/wizard/StepActionButton.tsx';
import { StepProps } from 'app/features/AccessoryInstaller/types';
import { useState } from 'react';
import controller from 'app/lib/controller.ts';
import store from 'app/store';
import { tr } from 'app/i18n';

export function ControllerConfiguration({
    onComplete,
    onUncomplete,
}: StepProps) {
    const [error, setError] = useState<string>('');
    const [isComplete, setIsComplete] = useState<boolean>(false);

    const applySettings = async () => {
        // Also setup gSender settings :)
        // Enable ATCI tab, enable spindle tab, set TC strategy to ignore
        store.set('workspace.atcEnabled', true);
        store.set('workspace.toolChangeOption', 'Ignore');
        store.set('workspace.spindleFunctions', true);
        store.set('workspace.toolChange.passthrough', true);
        // Use macro for controller settings
        controller.command('gcode', 'G65 P999');
        setTimeout(() => {
            setIsComplete(true);
            onComplete();
        }, 2000);
    };

    return (
        <div className="flex flex-col gap-5 justify-start">
            <p className="dark:text-white">
                
                {tr("The following controller settings are being updated to ensure compatibility with the ATC.")}
            </p>
            <ul
                className="list-disc list-inside text-gray-900 dark:text-white"
                style={{ fontSize: '1.1rem' }}
            >
                <li>{tr('Homing direction')}</li>
                <li>{tr('Tool number persistence')}</li>
                <li>{tr('Input and output pin settings')}</li>
                <li>{tr('Startup g-code')}</li>
            </ul>

            <p className="dark:text-white">
                
                {tr("Select")} <b>{tr("“Apply”")}</b> {tr('to apply these changes.')}
            </p>
            <StepActionButton
                label={'Apply'}
                runningLabel="Applying..."
                onApply={applySettings}
                isComplete={isComplete}
                error={error}
            />
        </div>
    );
}
