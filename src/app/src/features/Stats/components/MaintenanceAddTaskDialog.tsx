import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from 'app/components/shadcn/Dialog.tsx';
import {
    MaintenanceTaskForm,
    type MaintenanceTaskFormRef,
} from 'app/features/Stats/components/MaintenanceTaskForm.tsx';
import {
    type MaintenanceTask,
    StatContext,
} from 'app/features/Stats/utils/StatContext.tsx';
import { useAppTranslation } from 'app/i18n';
import { useContext, useRef } from 'react';
import { tv } from 'tailwind-variants';

export const buttonStyle = tv({
    base: 'inline-flex items-center px-6 py-3 border text-base font-medium rounded-md shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition duration-150 ease-in-out',
    variants: {
        colors: {
            primary: 'border-transparent text-white bg-blue-600',
            secondary:
                'bg-white border-blue-500 text-blue-600 dark:bg-surface-raised dark:text-content-primary dark:border-outline',
            danger: 'text-white border-transparent bg-red-500',
        },
    },
});

interface MaintenanceAddTaskDialogProps {
    show: boolean;
    toggleShow: (b: boolean) => void;
    handleSuccess?: () => void;
}

export function MaintenanceAddTaskDialog({
    show,
    toggleShow,
}: MaintenanceAddTaskDialogProps) {
    const { maintenanceTasks, maintenanceActions, setMaintenanceTasks } =
        useContext(StatContext);
    const { t } = useAppTranslation();
    const formRef = useRef<MaintenanceTaskFormRef>(null);

    const addTask = (newTask: MaintenanceTask) => {
        // Start from 0 so the first task added to an empty list gets id 1
        const maxID = maintenanceTasks.reduce(
            (max, task) => Math.max(max, task.id ?? 0),
            0,
        );
        newTask.id = maxID + 1;

        maintenanceTasks.push(newTask);
        setMaintenanceTasks([...maintenanceTasks]);
        maintenanceActions.update(maintenanceTasks);
        //updateTasks(tasks);
    };

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();

        // Validate form using ref
        if (!formRef.current?.validate()) {
            return;
        }

        const target = e.target as typeof e.target & {
            description: { value: string };
            startRange: { value: string };
            endRange: { value: string };
            taskName: { value: string };
        };
        const description = target.description.value;
        const rangeStart = Number(target.startRange.value);
        const rangeEnd = Number(target.endRange.value);
        const name = target.taskName.value.trim();

        const payload = {
            description,
            rangeStart,
            rangeEnd,
            name,
            currentTime: 0,
        };

        addTask(payload);
        toggleShow(false);
    }
    return (
        <Dialog open={show} onOpenChange={toggleShow}>
            <DialogContent className="bg-white w-1/2">
                <DialogHeader>
                    <DialogTitle>{t('common:table.addNewTask')}</DialogTitle>
                </DialogHeader>
                <form className="w-full" onSubmit={handleSubmit}>
                    <MaintenanceTaskForm ref={formRef} />
                    <div className="w-full -mx-3 mb-2 p-2 flex flex-row-reverse gap-4">
                        <button
                            type="submit"
                            className={buttonStyle({ colors: 'primary' })}
                        >
                            {t('stats:maintenance.add')}
                        </button>
                        <button
                            type="button"
                            className={buttonStyle({ colors: 'secondary' })}
                            onClick={(e) => {
                                e.preventDefault();
                                toggleShow(false);
                            }}
                        >
                            {t('common:actions.cancel')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
