import { useSDCard } from 'app/features/SDCard/hooks/useSDCard.ts';
import { useState } from 'react';
import { UploadModal } from 'app/features/SDCard/components/UploadModal.tsx';
import { HardDrive, RefreshCw, Upload } from 'lucide-react';
import {
    mountSDCard,
    refreshSDCardFiles,
} from 'app/features/SDCard/utils/utils.ts';
import Button from 'app/components/Button';
import { tr } from 'app/i18n';

export function ActionButtons() {
    const {
        isMounted,
        isConnected,
        isLoading,
        setIsLoading,
        firmwareType,
        hasFTP,
        hasYM,
    } = useSDCard();
    const [uploadModalOpen, setUploadModalOpen] = useState(false);

    const isGrblHAL = firmwareType === 'grblHAL';
    const hasTransfer = hasFTP || hasYM;
    const disabled = !isConnected || !isGrblHAL || !hasTransfer;
    const uploadDisabled = !isMounted || disabled;
    return (
        <>
            <div className="flex flex-wrap gap-3">
                <Button
                    onClick={refreshSDCardFiles}
                    disabled={disabled}
                    className="flex flex-row items-center gap-2"
                >
                    <RefreshCw
                        className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
                    />
                    <span>{tr('Refresh Files')}</span>
                </Button>

                <Button
                    onClick={() => setUploadModalOpen(true)}
                    disabled={uploadDisabled}
                    className="flex flex-row items-center gap-2"
                >
                    <Upload className="w-4 h-4" />
                    <span>{tr('Upload')}</span>
                </Button>
            </div>

            <UploadModal
                isOpen={uploadModalOpen}
                onClose={() => setUploadModalOpen(false)}
            />
        </>
    );
}
