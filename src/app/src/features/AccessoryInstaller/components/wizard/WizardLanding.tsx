import { ArrowLeft, ArrowRight, HelpCircle } from 'lucide-react';
import { SubWizard, ValidationResult } from '../../types/wizard';
import { ValidationBanner } from 'app/features/AccessoryInstaller/components/wizard/ValidationBanner.tsx';
import DefaultImage from '../../Wizards/atc/assets/placeholder_1.png';
import { tr } from 'app/i18n';

interface WizardLandingProps {
    title: string;
    image?: string;
    subWizards: SubWizard[];
    onSelectSubWizard: (subWizard: SubWizard) => void;
    onBack?: () => void;
    validations?: (() => ValidationResult)[];
    helpUrl?: string;
}

export function WizardLanding({
    title,
    image,
    subWizards,
    onSelectSubWizard,
    onBack,
    validations,
    helpUrl,
}: WizardLandingProps) {
    const activeSubWizard = subWizards.find(
        (sw) => sw.id === subWizards[0]?.id,
    );

    const hasValidationFailures = () => {
        if (!validations || validations.length === 0) return false;

        for (const validation of validations) {
            const result = validation();
            if (!result.success) {
                return true;
            }
        }
        return false;
    };

    const validationsFailed = hasValidationFailures();
    const [primarySubWizard, ...secondarySubWizards] = subWizards;

    const renderSubWizardButton = (
        subWizard: SubWizard,
        isActive: boolean,
        isDisabled: boolean,
    ) => (
        <button
            key={subWizard.id}
            onClick={() => !isDisabled && onSelectSubWizard(subWizard)}
            disabled={isDisabled}
            className={`
                flex items-center justify-between px-6 py-4 rounded-lg text-left
                transition-all duration-200 font-medium text-lg
                ${
                    isDisabled
                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        : isActive
                          ? 'bg-gray-900 text-white hover:bg-gray-800'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }
            `}
        >
            <span>{tr(subWizard.title)}</span>
            <ArrowRight size={20} />
        </button>
    );

    return (
        <div className="h-full min-h-0 bg-gray-50 dark:bg-slate-800 flex overflow-hidden portrait:flex-col-reverse portrait:w-full">
            <div className="w-3/5 portrait:w-full portrait:h-3/5 p-12 flex flex-col overflow-y-auto">
                {onBack && (
                    <button
                        onClick={onBack}
                        className="flex items-center gap-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 mb-8 self-start"
                    >
                        <ArrowLeft size={20} />
                        {tr('Back to Wizards')}
                    </button>
                )}

                <div className="flex-1">
                    <h1 className="text-5xl font-bold text-gray-900 dark:text-white mb-4">
                        {title}
                    </h1>
                    {activeSubWizard?.estimatedTime && (
                        <p className="text-gray-700 dark:text-gray-400 mb-1">
                            <span className="font-semibold">
                                {tr('Estimated time:')}
                            </span>{' '}
                            {tr(activeSubWizard.estimatedTime)}
                        </p>
                    )}
                    {activeSubWizard?.configVersion && (
                        <p className="text-gray-700 dark:text-gray-400 mb-8">
                            
                            {tr("Configuration File Version:")}{' '}
                            {activeSubWizard.configVersion}
                        </p>
                    )}
                    <ValidationBanner validations={validations} />
                    <div className="flex flex-col gap-3 mt-12 max-w-md">
                        {primarySubWizard &&
                            renderSubWizardButton(
                                primarySubWizard,
                                true,
                                validationsFailed,
                            )}
                        {secondarySubWizards.length > 0 && (
                            <>
                                <div
                                    className="my-4 pt-4 pb-4"
                                    aria-hidden="true"
                                >
                                    <hr className="h-px border-0 bg-gradient-to-r from-transparent via-gray-300 to-transparent dark:via-slate-600" />
                                </div>
                                {secondarySubWizards.map((subWizard) =>
                                    renderSubWizardButton(
                                        subWizard,
                                        false,
                                        validationsFailed,
                                    ),
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>

            <div className="w-2/5 portrait:w-full portrait:h-2/5 bg-gray-200 dark:bg-dark p-12 flex flex-col justify-between overflow-y-auto">
                <div className="flex items-center justify-center flex-1">
                    <img
                        alt={tr('Wizard image')}
                        src={image ?? DefaultImage}
                        className="rounded-2xl"
                    />
                </div>

                <div className="border-2 border-blue-400 rounded-lg p-6 bg-white dark:bg-slate-800">
                    <div className="flex items-start gap-3">
                        <HelpCircle
                            className="text-blue-500 flex-shrink-0"
                            size={24}
                        />
                        <div>
                            <h3 className="font-semibold text-lg text-gray-900 dark:text-white mb-1">
                                {tr('Need Help?')}
                            </h3>
                            <p className="text-gray-600 dark:text-gray-400">
                                
                                {tr("Follow along in our")}{' '}
                                <a
                                    href={
                                        helpUrl ??
                                        'https://resources.sienci.com/'
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-500 font-bold"
                                >
                                    {tr('online resources')}
                                </a>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
