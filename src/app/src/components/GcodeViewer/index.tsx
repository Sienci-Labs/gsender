import Button from 'app/components/Button';
import { i18n, useAppTranslation } from 'app/i18n';
import { copyToClipboard } from 'app/lib/copyToClipboard';
import { toast } from 'app/lib/toaster';
import throttle from 'lodash/throttle';
import uniqueId from 'lodash/uniqueId';
import type React from 'react';
import Line from './Line';

interface GcodeViewerProps {
    gcode: string;
    className?: string;
}

const GcodeViewer: React.FC<GcodeViewerProps> = ({ gcode, className = '' }) => {
    const { t } = useAppTranslation();
    const handleCopy = throttle(
        async () => {
            const { success } = await copyToClipboard(gcode);

            if (!success) {
                toast.error(i18n.t('notifications:gcode.copyFailed'), {
                    position: 'bottom-right',
                });
                return;
            }

            toast.info(i18n.t('notifications:gcode.copiedToClipboard'), {
                position: 'bottom-right',
            });
        },
        2000,
        { trailing: false },
    );

    if (!gcode) {
        return null;
    }

    return (
        <div className={`flex flex-col ${className}`.trim()}>
            <div className="overflow-auto">
                {gcode.split('\n').map((line: string, i: number) => (
                    <Line
                        key={`${uniqueId()}-${line}`}
                        number={i + 1}
                        text={line}
                    />
                ))}
            </div>
            <Button className="mt-4" onClick={handleCopy}>
                <i className="fas fa-copy mr-2" />{' '}
                {t('common:actions.copyToClipboard')}
            </Button>
        </div>
    );
};

export default GcodeViewer;
