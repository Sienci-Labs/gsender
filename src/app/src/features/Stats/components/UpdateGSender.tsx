import ReactParse from 'html-react-parser';
import { useEffect, useState } from 'react';
import { DownloadGSender } from 'app/features/Stats/components/DownloadGSender.tsx';
import { FaExternalLinkAlt } from 'react-icons/fa';
import isElectron from 'is-electron';
import { tr } from 'app/i18n';

export function UpdateGSender({
    notes = {
        version: '1.5.0-EDGE-6',
        releaseDate: '2025-03-11T14:28:46.936Z',
        releaseNotes: '',
    },
}) {
    const [version, setVersion] = useState<string>('');
    const [releaseNotes, setReleaseNotes] = useState('');
    const [releaseDate, setReleaseDate] = useState<string>('');
    const [downloadPercent, setDownloadPercent] = useState<number>(0);

    useEffect(() => {
        if (isElectron()) {
            window.ipcRenderer.on(
                'update_download_progress',
                (t, percentage) => {
                    setDownloadPercent(Number(Number(percentage).toFixed(0)));
                },
            );
        }
    }, []);

    useEffect(() => {
        setVersion(notes.version);
        setReleaseDate(notes.releaseDate);
        setReleaseNotes(notes.releaseNotes);
    }, [notes]);

    return (
        <div className="grid grid-cols-3 grid-rows-1 gap-4 h-full">
            <DownloadGSender
                version={version}
                downloadPercent={downloadPercent}
            />
            <div className="col-span-2 flex flex-col">
                <div className="flex gap-2 items-center justify-between">
                    <h2 className="text-2xl font-bold dark:text-white">
                        
                        {tr("What's new in v")}{version}
                    </h2>
                    <a
                        className="text-sm text-blue-500 underline"
                        href="https://github.com/Sienci-Labs/gsender"
                        target="_blank"
                        rel="noreferrer"
                    >
                        <div className="flex items-center gap-1">
                            <FaExternalLinkAlt />
                            {tr('See all recent releases')}
                        </div>
                    </a>
                </div>
                <div className="relative h-full">
                    <div className="absolute top-0 left-0 w-full h-full overflow-y-auto border border-gray-300 rounded-md p-4 dark:text-white">
                        {ReactParse(releaseNotes)}
                    </div>
                </div>
            </div>
        </div>
    );
}
