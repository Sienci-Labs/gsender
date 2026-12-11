import { useEffect, useState } from 'react';
import { LuBell } from 'react-icons/lu';

import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from 'app/components/shadcn/Popover';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { NotificationDisplay } from 'app/features/NotificationsArea/NotificationDisplay';
import useKeybinding from 'app/lib/useKeybinding';
import useShuttleEvents from 'app/hooks/useShuttleEvents';
import { TOOLBAR_CATEGORY } from 'app/constants';
import reduxStore from 'app/store/redux';
import { readAllNotifications } from 'app/store/redux/slices/preferences.slice.ts';
import Tooltip from 'app/components/Tooltip';
import { tr } from 'app/i18n';

const NotificationsArea = () => {
    const [open, setOpen] = useState(false);
    const notifications = useTypedSelector((state) =>
        state.preferences.notifications?.filter(
            (notification) =>
                notification.type === 'error' &&
                notification.status === 'unread',
        ),
    );

    function markNotificationsRead() {
        setOpen(!open);
        reduxStore.dispatch(readAllNotifications());
    }

    const shuttleControlEvents = {
        DISPLAY_NOTIFICATIONS: {
            title: tr('Display Notifications'),
            keys: '',
            cmd: 'DISPLAY_NOTIFICATIONS',
            preventDefault: false,
            isActive: true,
            category: TOOLBAR_CATEGORY,
            callback: () => setOpen((prev) => !prev),
        },
    };

    useShuttleEvents(shuttleControlEvents);
    useEffect(() => {
        useKeybinding(shuttleControlEvents);
    }, []);

    return (
        <Popover open={open} onOpenChange={markNotificationsRead}>
            <Tooltip content={tr('Notifications')}>
                <PopoverTrigger asChild>
                    <button
                        className="relative max-sm:hidden"
                        aria-label={`${tr('Notifications')}${
                notifications && notifications.length > 0
                    ? `, ${notifications.length} ${tr('unread')}`
                    : ''
            }`}
                    >
                        <LuBell className="w-6 h-6 text-gray-400 cursor-pointer" />
                        {notifications && notifications.length > 0 && (
                            <div className="absolute -top-2 -right-1 bg-red-500 text-white text-xs rounded-full min-w-4 min-h-4 flex items-center justify-center">
                                {notifications.length}
                            </div>
                        )}
                    </button>
                </PopoverTrigger>
            </Tooltip>
            <PopoverContent className="mt-4 w-96 bg-white" align="start">
                <NotificationDisplay />
            </PopoverContent>
        </Popover>
    );
};

export default NotificationsArea;
