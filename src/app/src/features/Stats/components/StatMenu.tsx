import { NavLink } from 'react-router';
import { tv } from 'tailwind-variants';
import { tr } from 'app/i18n';

const linkStyle = tv({
    base: 'inline-block px-2 py-2 text-white bg-gray-600 rounded-lg active bg-white dark:text-white dark:bg-dark-lighter',
    variants: {
        isActive: {
            true: 'bg-blue-500 bg-opacity-30 text-blue-500 dark:bg-dark',
            false: 'text-gray-600',
        },
    },
});

interface StatMenuProps {
    label: string;
    href: string;
    end?: boolean;
}

function StatMenuLink({ label, href, end = false }: StatMenuProps) {
    return (
        <li className="me-2">
            <NavLink to={href} end={end}>
                {({ isActive }: { isActive: boolean }) => (
                    <span className={linkStyle({ isActive })}>{label}</span>
                )}
            </NavLink>
        </li>
    );
}

export function StatMenu() {
    return (
        <div className="w-fit mx-auto">
            <ul className="fixed bottom-4 left-[55%] -translate-x-[55%] rounded-md flex text-sm font-medium text-center bg-white text-gray-500 items-center justify-center border-gray-200 ring-1 ring-gray-200 dark:ring-gray-800 p-1 dark:bg-dark-lighter dark:border-gray-800 dark:text-white">
                <StatMenuLink label={tr('Overview')} href={'/stats'} end />
                <StatMenuLink label={tr('Jobs')} href={'/stats/jobs'} />
                <StatMenuLink label={tr('Maintenance')} href={'/stats/maintenance'} />
                <StatMenuLink label={tr('Alarms')} href={'/stats/alarms'} />
                <StatMenuLink label={tr('About')} href={'/stats/about'} />
            </ul>
        </div>
    );
}
