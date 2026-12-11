import { StatCard } from 'app/features/Stats/components/StatCard';
import { Diagnostic } from 'app/features/Stats/components/Diagnostic.tsx';
import { ExternalLink } from 'app/features/Stats/components/ExternalLink.tsx';
import { FaBookBookmark } from 'react-icons/fa6';
import { ImBubbles4 } from 'react-icons/im';
import { FaGithub } from 'react-icons/fa';
import { AlarmPreview } from 'app/features/Stats/components/AlarmPreview.tsx';
import { CardHeader } from 'app/features/Stats/components/CardHeader.tsx';
import { JobPreviewList } from 'app/features/Stats/components/JobPreviewList.tsx';
import { MaintenancePreview } from 'app/features/Stats/components/MaintenancePreview.tsx';
import { Configuration } from 'app/features/Stats/components/Configuration.tsx';
import { JobResultsChart } from 'app/features/Stats/JobResultsChart.tsx';
import { StatTable } from 'app/features/Stats/components/StatTable.tsx';
import { tr } from 'app/i18n';

export function Stats() {
    return (
        <div className="fixed-content-area overflow-y-auto">
            <div className="grid grid-cols-6 grid-rows-6 gap-4 mr-5">
                <div
                    id="mainStats"
                    className="col-span-4 max-xl:col-span-6 row-span-6 pr-8 max-xl:pr-0 mb-2 gap-4 flex flex-col"
                >
                    <h1 className="text-3xl font-bold dark:text-white">
                        {tr('Your Machine')}
                    </h1>
                    <StatCard>
                        <div className="grid grid-cols-2 gap-2">
                            <div className="flex flex-col gap-2">
                                <CardHeader>{tr('Stats')}</CardHeader>
                                <JobResultsChart />
                                <StatTable />
                            </div>
                            <div className="flex flex-col gap-2">
                                <CardHeader
                                    link={'/stats/jobs'}
                                    linkLabel={tr('More')}
                                >
                                    {tr('Recent Jobs')}
                                </CardHeader>
                                <JobPreviewList />
                            </div>
                        </div>
                    </StatCard>
                    <div className="grid grid-cols-2 gap-4">
                        <StatCard>
                            <CardHeader
                                link={'/stats/maintenance'}
                                linkLabel={tr('Manage')}
                            >
                                {tr('Upcoming Maintenance')}
                            </CardHeader>
                            <MaintenancePreview />
                        </StatCard>
                        <StatCard>
                            <CardHeader
                                link={'/configuration'}
                                linkLabel={tr('Change')}
                            >
                                {tr('Configuration')}
                            </CardHeader>
                            <Configuration />
                        </StatCard>
                    </div>
                </div>
                <div
                    id="secondaryStats"
                    className="col-span-2 max-xl:col-span-6 max-xl:flex-row max-xl:grid max-xl:grid-cols-2 row-span-6 col-start-5 pl-8 max-xl:pl-0 flex flex-col gap-4"
                >
                    <div className="flex flex-col gap-4">
                        <h1 className="text-3xl font-bold dark:text-white">
                            {tr('Get Help')}
                        </h1>
                        <StatCard>
                            <Diagnostic />
                        </StatCard>
                        <ExternalLink
                            title={tr('Resources')}
                            link={
                                'https://resources.sienci.com/view/gs-using-gsender/'
                            }
                            icon={<FaBookBookmark />}
                        >
                            {tr('Learn about starting with gSender and how to use specific features')}
                        </ExternalLink>
                        <ExternalLink
                            title={tr('Community')}
                            link={'https://forum.sienci.com/c/gsender/14'}
                            icon={<ImBubbles4 />}
                        >
                            {tr('Have conversations with our friendly and helpful community')}
                        </ExternalLink>
                        <ExternalLink
                            title={tr('Github')}
                            link={'https://github.com/Sienci-Labs/gsender'}
                            icon={<FaGithub />}
                        >
                            {tr('Submit issues or grab the latest version of gSender')}
                        </ExternalLink>
                    </div>
                    <AlarmPreview />
                </div>
            </div>
        </div>
    );
}
