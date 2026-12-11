import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from 'app/components/shadcn/Dialog.tsx';
import Button from 'app/components/Button';
import controller from 'app/lib/controller.ts';
import { FaPlay } from 'react-icons/fa';

import { tr } from 'app/i18n';
export function ATCStartValidations({
    show = true,
    setShow = () => {},
    payload,
}: {
    show: boolean;
    setShow: (show: boolean) => void;
    payload: object;
}) {
    return (
        <Dialog open={show} onOpenChange={setShow}>
            <DialogContent className="w-[500px] min-h-[200px] flex flex-col">
                <DialogTitle>ATC - {tr(payload.title)}</DialogTitle>
                <DialogDescription className="flex flex-col gap-4 text-gray-400">
                    {payload.body}
                    {payload.type === 'alert' && (
                        <Button
                            variant="success"
                            onClick={() => {
                                controller.command('gcode:start');
                                setShow(false);
                            }}
                        >
                            <FaPlay />{tr('Run job')}</Button>
                    )}
                </DialogDescription>
            </DialogContent>
        </Dialog>
    );
}
