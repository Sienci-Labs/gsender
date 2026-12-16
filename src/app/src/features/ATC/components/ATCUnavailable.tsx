import { ATCUnavailablePayload } from 'app/features/ATC/definitions';
import { tr } from 'app/i18n';

export function ATCUnavailable({
    payload,
}: {
    payload: ATCUnavailablePayload;
}) {
    const { title, message, additionalInfo } = payload;

    return (
        <div
            className={
                'flex w-full h-full items-center justify-center gap-3 flex-col px-10 text-center'
            }
        >
            <div>
                <p className="text-gray-500 text-sm">{tr('ATC Unavailable')}</p>
                <h1 className="text-xl font-bold dark:text-white">{title}</h1>
            </div>
            <p className="dark:text-white">{message}</p>

            {additionalInfo && (
                <p className="text-gray-500 text-sm">{additionalInfo}</p>
            )}
        </div>
    );
}
