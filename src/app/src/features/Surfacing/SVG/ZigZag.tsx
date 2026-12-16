import React, { forwardRef } from 'react';

import { tr } from 'app/i18n';
type ZigZagIconProps = {
    checked?: boolean;
    className?: string;
    onClick?: () => void;
};

const ZigZagIcon = forwardRef<SVGSVGElement, ZigZagIconProps>((props, ref) => {
    return (
        <svg
            ref={ref}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="14.27 6.1 57.6 76.83"
            {...props}
        >
            <rect
                width="100%"
                height="100%"
                x="0"
                y="0"
                fill="none"
                stroke="none"
            />
            <g className="currentLayer">
                <g transform="rotate(90.227 43.07 44.514)">
                    <g>
                        <path d="M81.37 61.864l-11.3 11.3-11.3-11.3 2.8-2.8 6.5 6.5v-39.7c0-3.3-2.7-6-6-6h-11c-3.3 0-6 2.7-6 6v37c0 5.5-4.5 10-10 10h-11c-5.5 0-10-4.5-10-10v-39.2l-6.5 6.5-2.8-2.8 11.3-11.3 11.3 11.3-2.8 2.8-6.5-6.5v39.2c0 3.3 2.7 6 6 6h11c3.3 0 6-2.7 6-6v-37c0-5.5 4.5-10 10-10h11c5.5 0 10 4.5 10 10v39.6l6.5-6.5 2.8 2.9z" />
                    </g>
                </g>
            </g>
        </svg>
    );
});

ZigZagIcon.displayName = 'ZigZagIcon';

export default ZigZagIcon;
