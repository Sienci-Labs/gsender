import Markdown from 'react-markdown';
import { ReactMarkdownProps } from 'react-markdown/lib/ast-to-react';
import { FaExternalLinkAlt } from 'react-icons/fa';

import { version } from 'app-root/package.json';

import useGetReleaseNotes from './utils/useGetReleaseNotes';
import { Button } from 'app/components/Button';
import { cn } from 'app/lib/utils';
import { RootState } from 'app/store/redux';
import { useSelector } from 'react-redux';
import { UpdateGSender } from 'app/features/Stats/components/UpdateGSender.tsx';
import { tr, getLanguage } from 'app/i18n';
import { translateReleaseNote } from 'app/i18n/releaseNotes';

const DATE_LOCALES: Record<string, string> = {
    en: 'en-US',
    'en-CA': 'en-CA',
    'zh-CN': 'zh-CN',
    'fr-CA': 'fr-CA',
};

function formatReleaseDate(input: string): string {
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return input;
    const locale = DATE_LOCALES[getLanguage()] ?? 'en-US';
    try {
        return date.toLocaleDateString(locale, {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
        });
    } catch {
        return input;
    }
}

const About = () => {
    const { releaseNotes, status, fetchReleaseNotes } = useGetReleaseNotes();

    const updateReleaseNotes = useSelector(
        (state: RootState) => state.gSenderInfo.releaseNotes,
    );
    const hasUpdate = useSelector(
        (state: RootState) => state.gSenderInfo.hasUpdate,
    );

    const team = [
        { name: 'Kevin G.', title: tr('Lead Dev') },
        { name: 'Walid K.', title: tr('Dev Manager') },
        { name: 'Sophia B.', title: tr('Dev') },
        { name: 'Shilpa G', title: tr('QA') },
        { name: 'Stephen C.', title: tr('Docs') },
        { name: 'Kelly Z.', title: tr('Icon Design') },
        { name: 'Brady B.', title: tr('UX/UI Dev') },
    ];

    const gSenderLogo = new URL(
        '../../../images/icon-square.png',
        import.meta.url,
    );
    const canadaFlag = new URL(
        '../../../images/canada-flag-icon.png',
        import.meta.url,
    );

    const renderReleaseNotes = () => {
        if (status === 'loading') {
            return (
                <div className="flex items-center justify-center h-full">
                    <div className="animate-spin rounded-full h-8 w-8 border-4 border-gray-300 border-t-blue-500" />
                </div>
            );
        }

        if (status === 'error') {
            return (
                <div className="flex flex-col gap-2 items-center justify-center h-full">
                    <p>
                        {tr(
                            tr('There was a problem loading the release notes. Please try again.'),
                        )}
                    </p>
                    <p>
                        {tr(
                            tr('If this issue persists, please checkout the release notes on'),
                        )}{' '}
                        <a
                            href="https://github.com/Sienci-Labs/gsender/releases"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-500 underline"
                        >
                            {tr('GitHub.')}
                        </a>
                    </p>
                    <Button onClick={fetchReleaseNotes} variant="outline">
                        {tr('Retry')}
                    </Button>
                </div>
            );
        }

        if (releaseNotes.length === 0) {
            return (
                <div className="flex flex-col items-center justify-center h-full gap-2">
                    <p>{tr('No release notes found')}</p>

                    <Button onClick={fetchReleaseNotes} variant="outline">
                        {tr('Retry')}
                    </Button>
                </div>
            );
        }

        if (hasUpdate) {
            return <UpdateGSender />;
        }

        return releaseNotes.map((release, index) => {
            return (
                <Markdown
                    key={release.date}
                    components={{
                        h3: (props: ReactMarkdownProps) => (
                            <h3
                                className={cn(
                                    'text-xl font-bold underline dark:text-white break-words',
                                    {
                                        'mt-8': index !== 0,
                                    },
                                )}
                            >
                                {props.children}
                            </h3>
                        ),
                        ul: (props: ReactMarkdownProps) => (
                            <ul className="ml-4 list-disc [&>li]:mt-2 dark:text-white">
                                {props.children}
                            </ul>
                        ),
                        li: (props: ReactMarkdownProps) => (
                            <li className="break-words leading-7 dark:text-white">
                                {props.children}
                            </li>
                        ),
                    }}
                >
                    {`### ${release.version} (${formatReleaseDate(release.date)})\n\n${release.notes
                        .map((note) => `- ${translateReleaseNote(note, getLanguage())}`)
                        .join('\n')}`}
                </Markdown>
            );
        });
    };

    return (
        <div className="w-full flex flex-col gap-6 h-full">
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                    <img
                        src={gSenderLogo.href}
                        alt={tr('gSender Logo')}
                        width={125}
                        height={125}
                    />
                    <div className="dark:text-white">
                        <h1 className="text-3xl font-bold">gSender</h1>
                        <p className="text-sm text-gray-500 dark:text-white">
                            {tr('By Sienci Labs')}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-white">
                            {tr('Version')} {version}
                        </p>
                    </div>
                </div>
                <div className="flex flex-col items-end gap-2 text-sm">
                    <p className=" text-gray-500 dark:text-white">
                        {tr('Copyright')} © {new Date().getFullYear()} Sienci Labs Inc.
                    </p>
                    <div className="flex items-center gap-2">
                        <span className="text-sm text-gray-500 dark:text-white">
                            {tr('Made in Canada')}
                        </span>
                        <img src={canadaFlag.href} alt={tr('Canada Flag')} />
                    </div>
                    <p>
                        <a
                            href="https://github.com/Sienci-Labs/gsender/blob/master/LICENSE"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-500 underline"
                        >
                            {tr('GNU GPLv3 License')}
                        </a>
                    </p>
                </div>
            </div>

            <p className="text-md md:text-lg dark:text-white">
                {tr(
                    'gSender is a free and feature-packed CNC control software, designed to be clean and easy to learn while retaining a depth of capabilities for advanced users. Many thousands of people trust gSender to control their grbl and grblHAL-based CNCs every day, and they keep coming back for its ease of use, engaged community, and reliability.',
                )}
            </p>

            <div>
                <h2 className="text-2xl text-blue-500 mb-2">{tr('gSender Team')}</h2>
                <div className="text-md md:text-lg dark:text-white">
                    {team.map((member, index) => (
                        <span key={member.name}>
                            <strong>{member.name}</strong> ({tr(member.title)})
                            {index < team.length - 1 ? ', ' : ''}
                        </span>
                    ))}
                </div>
            </div>
            {hasUpdate && <UpdateGSender notes={updateReleaseNotes} />}
            {!hasUpdate && (
                <div className="h-full flex flex-col gap-2">
                    <div className="flex gap-2 items-center justify-between">
                        <h2 className="text-2xl text-blue-500">
                            {tr('Release Notes')}
                        </h2>

                        <a
                            className="text-sm text-blue-500 underline"
                            href="https://github.com/Sienci-Labs/gsender"
                            target="_blank"
                            rel="noreferrer"
                        >
                            <div className="flex items-center gap-1">
                                <span>{tr('See all latest updates made')}</span>
                                <FaExternalLinkAlt />
                            </div>
                        </a>
                    </div>

                    <div className="relative h-full">
                        <div className="absolute top-0 left-0 w-full h-full overflow-y-auto overflow-x-hidden border border-gray-300 rounded-md p-4">
                            {renderReleaseNotes()}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default About;
