import React from 'react';
import { X } from 'lucide-react';
import { useWizardAPI } from 'app/features/Helper/context';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
import { tr } from 'app/i18n';

const CancelButton = () => {
    const { cancelToolchange } = useWizardAPI();

    const handleCancel = () => {
        Confirm({
            title: tr('Cancel Toolchange Wizard'),
            content:
                tr('Are you sure you want to cancel the toolchange wizard? All steps will be lost.'),
            confirmLabel: tr('Yes'),
            onConfirm: () => {
                cancelToolchange();
            },
        });
    };

    return (
        <button
            type="button"
            onClick={handleCancel}
            aria-label={tr('Cancel wizard')}
            className="flex items-center justify-center w-7 h-7 rounded border border-gray-300 dark:border-[#3a3a48] bg-transparent text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-white/10 transition-colors"
        >
            <X size={12} />
        </button>
    );
};

export default CancelButton;
