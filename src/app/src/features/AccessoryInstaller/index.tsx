import { tr } from 'app/i18n';
import { useParams } from 'react-router';
import { WizardsManager } from 'app/features/AccessoryInstaller/components/wizard';
import { useAllWizards } from 'app/features/AccessoryInstaller/Wizards';

export function AccessoryInstaller() {
    const wizards = useAllWizards();
    const { wizardId, subWizardId } = useParams<{
        wizardId?: string;
        subWizardId?: string;
    }>();
    return (
        <div className="fixed-content-area h-full max-h-full w-full overflow-hidden">
            <WizardsManager
                wizards={wizards}
                initialWizardId={wizardId}
                initialSubWizardId={subWizardId}
                hubTitle={tr('Accessory Installation')}
                hubDescription={tr(
                    'Select a wizard to configure and install your CNC accessories. Each wizard will guide you through the setup process step by step.',
                )}
            />
        </div>
    );
}
