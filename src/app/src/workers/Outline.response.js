import pubsub from 'pubsub-js';
import { toast } from 'app/lib/toaster';
import controller from '../lib/controller';
import { tr } from 'app/i18n';

export const outlineResponse = ({ data }) => {
    controller.command('gcode', data.outlineGcode, controller.context);
    toast.success(tr('Running file outline'), { position: 'bottom-right' });
    pubsub.publish('outline:done');
};
