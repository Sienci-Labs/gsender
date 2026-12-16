import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from 'app/components/shadcn/Tabs';

import NotificationList from './NotificationList';
import { tr } from 'app/i18n';

const TabList = () => {
    return (
        <Tabs defaultValue="all">
            <TabsList className="grid w-full grid-cols-4 bg-gray-200 dark:bg-gray-800">
                <TabsTrigger value="all">{tr('All')}</TabsTrigger>
                <TabsTrigger value="error">{tr('Errors')}</TabsTrigger>
                <TabsTrigger value="info">{tr('Info')}</TabsTrigger>
                <TabsTrigger value="success">{tr('Success')}</TabsTrigger>
            </TabsList>

            <TabsContent value="all">
                <NotificationList value="all" />
            </TabsContent>

            <TabsContent value="error">
                <NotificationList value="error" />
            </TabsContent>

            <TabsContent value="info">
                <NotificationList value="info" />
            </TabsContent>

            <TabsContent value="success">
                <NotificationList value="success" />
            </TabsContent>
        </Tabs>
    );
};

export default TabList;
