import { useCallback, useEffect, useRef, useState } from 'react';
import { tr } from 'app/i18n';
import { NavLink } from 'react-router';
import cn from 'classnames';
import { IconType } from 'react-icons';
import { noop } from 'lodash';

interface NavbarLinkProps {
    href: string;
    icon?: IconType;
    svg?: string;
    label: string;
    minimized?: boolean;
    onClick?: (e: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => void;
}

export function NavbarLink(props: NavbarLinkProps) {
    const onClick = props.onClick || noop;

    // 语言切换后标签宽度会变化，需要重新判断是否被截断，只有截断时才显示完整名称浮层
    const labelRef = useRef<HTMLSpanElement | null>(null);
    const [isTruncated, setIsTruncated] = useState(false);

    const measureTruncation = useCallback(() => {
        const element = labelRef.current;
        if (!element) return;
        setIsTruncated(element.scrollWidth > element.clientWidth + 1);
    }, []);

    useEffect(() => {
        measureTruncation();
        const element = labelRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => measureTruncation());
        observer.observe(element);
        return () => observer.disconnect();
    }, [measureTruncation, props.label]);

    return (
        <NavLink
            onClick={(e) => onClick(e)}
            to={props.href}
            className={({ isActive }: { isActive: boolean }) =>
                cn(
                    'relative group/nav h-full w-[66px] shrink-0 flex items-center justify-center ml-1 py-6 max-xl:py-5 border-gray-400 dark:border-gray-700',
                    {
                        'border-r-white border-2 border-r-0 [border-radius:5px_0_0_5px] bg-opacity-30 bg-blue-200 dark:bg-blue-900 [background:linear-gradient(90deg,rgba(121,170,216,0.3)_40%,rgba(255,255,255,1)_100%)] dark:[background:linear-gradient(90deg,rgba(59,130,246,0.2)_40%,rgba(30,41,59,1)_100%)] text-blue-600 dark:text-blue-400 dark:border-gray-700':
                            isActive,
                        'text-gray-500 border-r-2 dark:text-gray-400':
                            !isActive,
                    },
                )
            }
        >
            {({ isActive }: { isActive: boolean }) => (
                <div
                    className={cn(
                        'h-full w-full min-w-0 px-0.5 justify-center flex flex-col gap-0.5 items-center',
                    )}
                >
                    {props.icon && (
                        <props.icon
                            className={`text-2xl ${isActive ? 'text-blue-600' : 'text-gray-600 dark:text-gray-400'}`}
                        />
                    )}
                    {props.svg && <img src={props.svg} />}
                    <span
                        ref={labelRef}
                        className={cn(
                            'block w-full max-w-[60px] truncate whitespace-nowrap text-center text-xs xl:text-sm',
                        )}
                        aria-label={props.label}
                    >
                        {tr(props.label)}
                    </span>
                    {isTruncated && (
                        <span
                            role='tooltip'
                            className={cn(
                                'pointer-events-none absolute top-1/2 left-[calc(100%+6px)] z-[70] hidden -translate-y-1/2',
                                'max-w-[220px] whitespace-normal break-words rounded-md bg-gray-900/90 px-2 py-1 text-center text-xs font-medium text-white shadow-lg group-hover/nav:block',
                                'dark:bg-gray-100 dark:text-gray-900',
                            )}
                        >
                            {tr(props.label)}
                        </span>
                    )}
                </div>
            )}
        </NavLink>
    );
}
