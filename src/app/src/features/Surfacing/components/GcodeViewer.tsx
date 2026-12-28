import { Button } from 'app/components/Button';
import { i18n, useAppTranslation } from 'app/i18n';
import { copyToClipboard } from 'app/lib/copyToClipboard';
import { toast } from 'app/lib/toaster';
import { Copy } from 'lucide-react';
import React from 'react';

interface GcodeViewerProps {
    gcode: string;
}

export const GcodeViewer = ({ gcode }: GcodeViewerProps) => {
    const { t } = useAppTranslation();
    const gcodeLines = gcode.split('\n');

    const handleCopy = async () => {
        const { success } = await copyToClipboard(gcode);

        if (!success) {
            toast.error(i18n.t('notifications:gcode.copyFailed'), {
                position: 'bottom-right',
            });
            return;
        }

        toast.info(i18n.t('notifications:gcode.copied'), {
            position: 'bottom-right',
        });
    };

    return (
        <div className="w-full h-full flex flex-col">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold">
                    {t('tools:surfacing.gcodeViewer.title')}
                </h3>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopy}
                    className="flex items-center gap-2 border border-gray-500"
                    icon={<Copy className="h-4 w-4" />}
                    text={t('tools:surfacing.gcodeViewer.copy')}
                />
            </div>

            <div className="relative w-full h-full">
                <div className="rounded-md absolute top-0 left-0 right-0 bottom-0 overflow-auto">
                    <pre className="font-mono text-sm">
                        {gcodeLines.map((line, index) => (
                            <div
                                key={Math.random().toString()}
                                className={`py-1 px-2 rounded-sm ${
                                    index % 2 === 0
                                        ? 'bg-gray-200 dark:bg-surface-raised'
                                        : ''
                                }`}
                            >
                                <span className="text-muted-foreground mr-4">
                                    {index + 1}
                                </span>
                                {line}
                            </div>
                        ))}
                    </pre>
                </div>
            </div>
        </div>
    );
};

export default GcodeViewer;
