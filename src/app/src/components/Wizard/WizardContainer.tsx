/** biome-ignore-all lint/a11y/useButtonType: <> */
/** biome-ignore-all lint/suspicious/noExplicitAny: <> */
/** biome-ignore-all lint/correctness/useExhaustiveDependencies: <> */
/** biome-ignore-all lint/a11y/noSvgWithoutTitle: <> */
import { translateKey, useAppTranslation } from 'app/i18n';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Button from '../Button';
import { useDefaultContext } from './DefaultContext';
import ProgressBar from './ProgressBar';
import { SecondaryContentPanel } from './SecondaryContentPanel';
import type { SubWizard } from './types/wizard';

interface Props {
    subWizard: SubWizard;
    onWizardExit: () => void;
}

export function WizardContainer({ subWizard, onWizardExit }: Props) {
    const { t } = useAppTranslation();
    const [currentStepIndex, setCurrentStepIndex] = useState(0);
    const [completedSteps, setCompletedSteps] = useState<Set<number>>(
        new Set(),
    );
    // biome-ignore lint/suspicious/noExplicitAny: <>
    const [stepData, setStepData] = useState<Record<string, any>>({});
    const [showCompletion, setShowCompletion] = useState(false);

    const currentStep = subWizard.steps[currentStepIndex];
    const StepContextProvider = currentStep.contextProvider || Fragment;
    const subWizardContext = subWizard.context || useDefaultContext;
    const { reset, onPrevious, onNext, getItemParams } = subWizardContext();
    const fillPrimaryContent = currentStep.fillPrimaryContent === true;
    const isFirstStep = currentStepIndex === 0;
    const isLastStep = currentStepIndex === subWizard.steps.length - 1;
    const isCurrentStepComplete = completedSteps.has(currentStepIndex);
    const isSingleStep = subWizard.steps.length === 1;

    // The Figma capture (tools/figma-layout) shows each step and the
    // completion page through `figmaShowStep` on the wizard's element,
    // without the machine work that unlocks Next. It moves as Next and
    // Previous do, telling the wizard's context (which may keep its own step,
    // as Squaring does) one step at a time. A step it opens isn't skipped
    // for being already done.
    const figmaPreview = useRef(false);
    const figmaNav = useRef({ onNext, reset, stepIndex: currentStepIndex });
    figmaNav.current = { onNext, reset, stepIndex: currentStepIndex };
    const figmaSteps = useCallback(
        (el: HTMLDivElement | null) => {
            if (!el) return;
            (el as any).figmaShowStep = (index: number) => {
                figmaPreview.current = true;
                const last = subWizard.steps.length - 1;
                const target = Math.min(index, last);
                const nav = figmaNav.current;
                if (target < nav.stepIndex) {
                    nav.reset?.();
                    for (let i = 0; i < target; i++) nav.onNext?.();
                } else {
                    for (let i = nav.stepIndex; i < target; i++) nav.onNext?.();
                }
                setShowCompletion(index > last);
                setCurrentStepIndex(target);
            };
        },
        [subWizard.steps.length],
    );
    const figmaStepTitles = JSON.stringify([
        ...subWizard.steps.map((s) => translateKey(s.title)),
        ...(subWizard.completionPage ? [t('common:wizard.complete')] : []),
    ]);

    useEffect(() => {
        if (figmaPreview.current) return;
        if (!currentStep.autoComplete?.()) return;

        const newCompletedSteps = new Set(completedSteps).add(currentStepIndex);
        setCompletedSteps(newCompletedSteps);
        if (currentStepIndex < subWizard.steps.length - 1) {
            setCurrentStepIndex((prev) => prev + 1);
        } else if (
            newCompletedSteps.size === subWizard.steps.length &&
            subWizard.completionPage
        ) {
            setShowCompletion(true);
        }
    }, [currentStepIndex]);

    const handleNext = () => {
        if (!isLastStep && isCurrentStepComplete) {
            setCurrentStepIndex(currentStepIndex + 1);
            onNext?.();
        } else if (
            isLastStep &&
            isCurrentStepComplete &&
            subWizard.completionPage
        ) {
            setShowCompletion(true);
        }
    };

    const handlePrevious = () => {
        if (!isFirstStep) {
            let prevIndex = currentStepIndex - 1;
            while (
                prevIndex > 0 &&
                subWizard.steps[prevIndex].autoComplete?.()
            ) {
                prevIndex--;
            }
            setCurrentStepIndex(prevIndex);
            onPrevious?.();
        }
    };

    const handleStepComplete = () => {
        const newCompletedSteps = new Set(completedSteps).add(currentStepIndex);
        setCompletedSteps(newCompletedSteps);
    };

    const handleStepUncomplete = () => {
        setCompletedSteps((prev) => {
            const newSet = new Set(prev);
            newSet.delete(currentStepIndex);
            return newSet;
        });
        setShowCompletion(false);
    };

    // biome-ignore lint/suspicious/noExplicitAny: <it really is any>
    const handleDataChange = (data: Record<string, any>) => {
        setStepData((prev) => ({
            ...prev,
            [currentStep.id]: data,
        }));
    };

    const onExit = () => {
        setCurrentStepIndex(0);
        setCompletedSteps(new Set());
        setStepData({});
        setShowCompletion(false);
        onWizardExit();
        reset?.();
    };

    const resetWizard = () => {
        setCurrentStepIndex(0);
        setCompletedSteps(new Set());
        setStepData({});
        setShowCompletion(false);
        reset?.();
    };

    const StepComponent = currentStep.component;
    const CompletionComponent = subWizard.completionPage;

    return (
        <div
            className="fixed-content-area min-h-0 bg-gray-50 dark:bg-surface-base flex flex-col"
            ref={figmaSteps}
            data-figma-steps={figmaStepTitles}
        >
            {isSingleStep ? (
                <div className="bg-white dark:bg-surface-raised border-b border-gray-200 px-4 py-2 flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-700 dark:text-content-secondary">
                        {translateKey(currentStep.title)}
                    </span>
                    <Button
                        onClick={onExit}
                        testId="wizard-exit"
                        variant="nothing"
                        className="flex items-center gap-2 text-gray-600 dark:text-content-muted hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                    >
                        <svg
                            className="w-5 h-5"
                            fill="none"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        {t('common:wizard.exit')}
                    </Button>
                </div>
            ) : (
                <ProgressBar
                    currentStep={currentStepIndex + 1}
                    totalSteps={subWizard.steps.length}
                    onExit={onExit}
                    isCompleted={showCompletion}
                />
            )}

            <StepContextProvider>
                <div
                    className={
                        subWizard.secondaryContentLeft
                            ? 'flex flex-row-reverse flex-1 overflow-hidden portrait:flex-col'
                            : 'flex flex-1 overflow-hidden portrait:flex-col-reverse'
                    }
                >
                    <div
                        className={`portrait:w-full portrait:text-xl portrait:h-3/5 p-12 portrait:p-6 ${
                            fillPrimaryContent
                                ? 'flex flex-col min-h-0 overflow-hidden'
                                : 'overflow-y-auto'
                        } ${showCompletion && CompletionComponent ? 'w-full' : 'w-3/5'}`}
                    >
                        {showCompletion && CompletionComponent ? (
                            <CompletionComponent />
                        ) : (
                            <>
                                {!isSingleStep && (
                                    <h1 className="text-4xl font-bold text-gray-900 dark:text-content-primary mb-2">
                                        {translateKey(currentStep.title)}
                                    </h1>
                                )}

                                {subWizard.configVersion &&
                                    !subWizard.hideVersionPrintout && (
                                        <p className="text-gray-600 dark:text-content-muted mb-8">
                                            {t(
                                                'common:wizard.configFileVersion',
                                                {
                                                    version:
                                                        subWizard.configVersion,
                                                },
                                            )}
                                        </p>
                                    )}

                                <div
                                    className={`${fillPrimaryContent ? 'mt-0' : 'mt-8'} ${
                                        fillPrimaryContent
                                            ? 'flex-1 min-h-0 overflow-hidden'
                                            : ''
                                    }`}
                                >
                                    <StepComponent
                                        onComplete={handleStepComplete}
                                        onUncomplete={handleStepUncomplete}
                                        data={stepData[currentStep.id]}
                                        onDataChange={handleDataChange}
                                    />
                                </div>
                            </>
                        )}
                    </div>

                    {showCompletion && CompletionComponent ? null : (
                        <div className="w-2/5 portrait:h-2/5 portrait:w-full bg-gray-200 dark:bg-surface-raised px-12 py-4 portrait:p-4 flex flex-col overflow-hidden">
                            <SecondaryContentPanel
                                content={
                                    showCompletion
                                        ? []
                                        : currentStep.secondaryContent || []
                                }
                                getItemParams={getItemParams}
                            />
                        </div>
                    )}
                </div>
            </StepContextProvider>

            {!isSingleStep && (
                <div className="bg-white dark:bg-surface-raised border-t border-gray-200 dark:border-outline px-8 py-4 flex items-center justify-between">
                    {showCompletion ? (
                        <div className="flex w-full flex-row justify-between">
                            <Button
                                onClick={onExit}
                                testId="wizard-ending-exit"
                                variant="nothing"
                                className="flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-colors bg-gray-900 text-white hover:bg-gray-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                            >
                                {t('common:wizard.exitWizard')}
                            </Button>
                            <Button
                                onClick={resetWizard}
                                testId="wizard-reset"
                                variant="nothing"
                                className="flex h-full items-center gap-2 px-6 py-3 rounded-lg font-medium transition-colors text-gray-900 dark:text-content-secondary dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-slate-700"
                            >
                                {t('common:wizard.restartWizard')}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <Button
                                onClick={handlePrevious}
                                disabled={isFirstStep}
                                testId="wizard-previous"
                                variant="nothing"
                                className={`
                flex h-full items-center gap-2 px-6 py-3 rounded-lg font-medium transition-colors
                ${
                    isFirstStep
                        ? 'text-gray-400 cursor-not-allowed'
                        : 'text-gray-700 dark:text-content-secondary dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-slate-700'
                }
              `}
                            >
                                <ChevronLeft size={20} />
                                {t('common:wizard.previous')}
                            </Button>

                            <Button
                                onClick={handleNext}
                                disabled={!isCurrentStepComplete}
                                testId="wizard-previous"
                                variant="nothing"
                                className={`
                flex h-full items-center gap-2 px-6 py-3 rounded-lg font-medium transition-colors
                ${
                    !isCurrentStepComplete
                        ? 'bg-gray-300 text-gray-600 cursor-not-allowed'
                        : 'bg-gray-900 text-white hover:text-white hover:bg-gray-500 dark:bg-blue-600 dark:hover:bg-blue-700'
                }
              `}
                            >
                                {t('common:wizard.next')}
                                <ChevronRight size={20} />
                            </Button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
