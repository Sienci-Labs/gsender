import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { useTranslation } from 'app/i18n/useTranslation';
import { tr } from 'app/i18n';

const Info = () => {
    const { t } = useTranslation();
    const { toolSet, movementSet, spindleSet, estimatedTime, fileModal } =
        useTypedSelector((state) => state.file);
    const { units } = useWorkspaceState();

    const toolSetFormatted = toolSet.map((tool) => tool.replace('T', ''));
    const movementSetFormatted = movementSet
        .map((spindle) => Number(spindle.replace('F', '')))
        .sort();
    const spindleSetFormatted = spindleSet.map((spindle) =>
        Number(spindle.replace('S', '')),
    );

    // Convert feedrate values based on fileModal and preferred units
    const convertFeedrate = (feedrate: number): number => {
        const isFileInInches = fileModal?.includes('G20');
        const isFileInMm = fileModal?.includes('G21');
        const userPrefersInches = units === 'in';
        const userPrefersMm = units === 'mm';

        if (isFileInInches && userPrefersMm) {
            return feedrate * 25.4;
        }

        if (isFileInMm && userPrefersInches) {
            return feedrate / 25.4;
        }

        return feedrate;
    };

    const formatNumber = (num: number): string => {
        if (Number.isInteger(num)) {
            return num.toString();
        }
        return num.toFixed(2).replace(/\.?0+$/, '');
    };

    const convertedFeedrates = movementSetFormatted.map(convertFeedrate);
    const feedrateMin = Math.min(...convertedFeedrates);
    const feedrateMax = Math.max(...convertedFeedrates);
    const spindleMin = Math.min(...spindleSetFormatted);
    const spindleMax = Math.max(...spindleSetFormatted);

    const formatEstimatedTime = (seconds: number): string => {
        if (seconds < 60) {
            return `${Math.ceil(seconds)}s`;
        }

        if (seconds < 3600) {
            const minutes = Math.floor(seconds / 60);
            const remainingSeconds = seconds % 60;
            return `${minutes}m ${Math.ceil(remainingSeconds)}s`;
        }

        const hours = Math.floor(seconds / 3600);
        const remainingMinutes = Math.floor((seconds % 3600) / 60);
        return `${hours}h ${remainingMinutes}m`;
    };

    const formattedEstimatedTime = formatEstimatedTime(estimatedTime);

    const formattedFeedrate =
        feedrateMin === feedrateMax
            ? `${formatNumber(feedrateMin)} ${units === 'mm' ? 'mm/min' : 'in/min'}`
            : `${formatNumber(feedrateMin)}-${formatNumber(feedrateMax)} ${units === 'mm' ? 'mm/min' : 'in/min'}`;

    return (
        <div className="text-gray-900 dark:text-gray-300">
            <div className="flex gap-1">
                <span className="font-bold">{tr('Estimated Time')}</span>
                <span>{formattedEstimatedTime}</span>
            </div>

            <div className="flex gap-1">
                <span className="font-bold">{t('Feed')}</span>
                <span>{formattedFeedrate}</span>
            </div>

            <div className="flex gap-1">
                <span className="font-bold">{tr('Speed')}</span>
                <span>
                    {spindleSetFormatted.length === 0
                        ? tr('None')
                        : `${spindleMin}-${spindleMax} RPM`}
                </span>
            </div>

            <div className="flex gap-1">
                <span className="font-bold">{tr('Tools')}</span>
                <span>
                    {toolSetFormatted.length === 0
                        ? tr('None')
                        : `${toolSetFormatted.length} (${toolSetFormatted.toString()})`}
                </span>
            </div>
        </div>
    );
};

export default Info;
