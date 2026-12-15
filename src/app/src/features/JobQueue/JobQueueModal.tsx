/*
 * Copyright (C) 2026 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */

import {
    closestCenter,
    DndContext,
    type DragEndEvent,
    KeyboardSensor,
    type Modifier,
    MouseSensor,
    TouchSensor,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Button from 'app/components/Button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from 'app/components/shadcn/Dialog.tsx';
import { VISUALIZER_PRIMARY, WORKFLOW_STATE_IDLE } from 'app/constants';
import {
    getQueueCuttingColor,
    getQueueEntryColor,
} from 'app/features/ATC/components/ToolTimeline';
import { readableTextColor } from 'app/features/GcodeStepper/utils/tools';
import { updateToolchangeContext } from 'app/features/Helper/Wizard.tsx';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { i18n, useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import { uploadGcodeFileToServer } from 'app/lib/fileupload';
import {
    compareQueueMetadata,
    isQueueOutOfOrder,
    restoreQueueOrder,
} from 'app/lib/gcamMetadata';
import { toast } from 'app/lib/toaster';
import { store as reduxStore } from 'app/store/redux';
import { setJobQueue } from 'app/store/redux/slices/jobQueue.slice';
import cx from 'classnames';
import {
    AlertTriangle,
    GripVertical,
    ListOrdered,
    Trash2,
    Upload,
} from 'lucide-react';
import { type SyntheticEvent, useRef, useState } from 'react';
import {
    GCODE_EXTENSIONS,
    getQueueFileName,
    MAX_QUEUE_FILES,
    type QueueFile,
    QueueLoadError,
    readQueueSources,
    stitchQueue,
} from './utils/queue';

const ACCEPT = [...GCODE_EXTENSIONS, 'zip'].map((ext) => `.${ext}`).join(',');

interface QueueRowProps {
    file: QueueFile;
    index: number;
    color: string;
    onRemove: (id: string) => void;
    disabled: boolean;
}

// Rows only move up and down, and never past the ends of the list, so a
// drag can't push the dialog sideways or add a scroll bar.
const restrictToList: Modifier = ({
    transform,
    draggingNodeRect,
    containerNodeRect,
}) => {
    const vertical = { ...transform, x: 0 };
    if (!draggingNodeRect || !containerNodeRect) {
        return vertical;
    }
    const minY = containerNodeRect.top - draggingNodeRect.top;
    const maxY = containerNodeRect.bottom - draggingNodeRect.bottom;
    return {
        ...vertical,
        y: Math.min(Math.max(vertical.y, minY), maxY),
    };
};

const QueueRow = ({
    file,
    index,
    color,
    onRemove,
    disabled,
}: QueueRowProps) => {
    const { t } = useAppTranslation();
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: file.id, disabled });

    // Stops a press on a control inside the row from starting a drag
    const stopDrag = (e: SyntheticEvent) => e.stopPropagation();

    return (
        // The whole row is the drag handle so it's easy to grab on touch
        // screens. touch-manipulation (not touch-none) keeps the list
        // scrollable; the TouchSensor's press-and-hold delay starts the drag.
        <li
            ref={setNodeRef}
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
                WebkitTouchCallout: 'none',
            }}
            className={cx(
                'flex touch-manipulation select-none items-center gap-3 rounded-md border px-2 py-2 transition-[background-color,box-shadow]',
                disabled ? 'cursor-not-allowed' : 'cursor-grab',
                // The row being dragged lifts off the list: tinted, outlined
                // and shadowed so it's clear which one is moving
                isDragging
                    ? 'relative z-10 cursor-grabbing border-blue-500 bg-blue-50 shadow-xl ring-2 ring-blue-500/40 dark:border-blue-400 dark:bg-blue-950/60'
                    : 'border-gray-200 bg-white dark:border-outline dark:bg-surface-raised',
            )}
            {...attributes}
            {...listeners}
            aria-label={t('workspace:jobQueue.reorder', {
                name: file.name,
            })}
        >
            <span
                aria-hidden
                className="flex h-8 w-6 shrink-0 items-center justify-center text-gray-400 dark:text-content-muted"
            >
                <GripVertical className="h-4 w-4" />
            </span>
            {/* Matches the colour this file is drawn in by the visualizer */}
            <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-xs font-bold"
                style={{
                    backgroundColor: color,
                    color: readableTextColor(color),
                }}
            >
                {index + 1}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
                <span
                    className="truncate text-sm font-semibold text-gray-900 dark:text-content-primary"
                    title={file.name}
                >
                    {file.name}
                </span>
                <span className="truncate text-xs text-gray-500 dark:text-content-muted">
                    {file.toolNumber !== null && (
                        <span className="font-mono">T{file.toolNumber} · </span>
                    )}
                    {file.bitLabel || t('workspace:jobQueue.noBitInfo')}
                </span>
            </div>
            <span className="shrink-0 font-mono text-xs text-gray-500 dark:text-content-muted">
                {t('workspace:jobQueue.lineCount', {
                    count: file.lineCount,
                })}
            </span>
            <span
                className="shrink-0 cursor-default"
                onMouseDown={stopDrag}
                onTouchStart={stopDrag}
                onKeyDown={stopDrag}
            >
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(file.id)}
                    disabled={disabled}
                    aria-label={t('workspace:jobQueue.remove', {
                        name: file.name,
                    })}
                    icon={<Trash2 className="h-4 w-4" />}
                />
            </span>
        </li>
    );
};

interface JobQueueModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

/**
 * Builds a job queue: pick files and/or zips, reorder them, then load the
 * stitched program. The job is then started with the normal Start button; a
 * wizard runs before each file (bit check, Z re-zero, XY zero check).
 */
const JobQueueModal = ({ open, onOpenChange }: JobQueueModalProps) => {
    const { t } = useAppTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [files, setFiles] = useState<QueueFile[]>([]);
    const [isReading, setIsReading] = useState(false);
    const [isStitching, setIsStitching] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);
    const workflowState = useTypedSelector(
        (state) => state.controller.workflow.state,
    );
    const isIdle = workflowState === WORKFLOW_STATE_IDLE;
    const busy = isReading || isStitching || !isIdle;

    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
        useSensor(TouchSensor, {
            // Press-and-hold to pick up a row; small finger wobble is allowed,
            // a bigger move scrolls the list instead.
            activationConstraint: { delay: 200, tolerance: 8 },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
    );

    const addFiles = async (picked: File[]) => {
        if (picked.length === 0) {
            return;
        }
        setIsReading(true);
        try {
            const added = await readQueueSources(picked, files.length);
            if (added.length === 0) {
                toast.error(i18n.t('workspace:jobQueue.errors.noGcode'));
                return;
            }
            setFiles((prev) => [...prev, ...added]);
        } catch (error) {
            if (error instanceof QueueLoadError) {
                toast.error(
                    error.message === 'count'
                        ? i18n.t('workspace:jobQueue.errors.tooMany', {
                              max: MAX_QUEUE_FILES,
                          })
                        : i18n.t('workspace:jobQueue.errors.tooLarge'),
                );
            } else {
                console.error(error);
                toast.error(i18n.t('workspace:jobQueue.errors.readFailed'));
            }
        } finally {
            setIsReading(false);
        }
    };

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) {
            return;
        }
        setFiles((prev) => {
            const from = prev.findIndex((file) => file.id === active.id);
            const to = prev.findIndex((file) => file.id === over.id);
            return arrayMove(prev, from, to);
        });
    };

    const handleRemove = (id: string) => {
        setFiles((prev) => prev.filter((file) => file.id !== id));
    };

    const handleLoad = async () => {
        if (files.length === 0 || busy) {
            return;
        }
        setIsStitching(true);
        try {
            // stitchQueue is synchronous and blocks the main thread on large
            // toolpaths; wait for a paint so the stitching label shows first
            await new Promise<void>((resolve) =>
                requestAnimationFrame(() => setTimeout(resolve, 0)),
            );

            const { gcode, manifest } = stitchQueue(files);
            const fileName = getQueueFileName(files.length);

            // Set before upload: file:load clears the queue unless the loaded
            // file is this one
            reduxStore.dispatch(setJobQueue({ fileName, entries: manifest }));
            updateToolchangeContext();

            await uploadGcodeFileToServer(
                new File([gcode], fileName, { type: 'text/plain' }),
                controller.port,
                VISUALIZER_PRIMARY,
            );
            onOpenChange(false);
            toast.info(
                i18n.t('workspace:jobQueue.loaded', { count: files.length }),
                { position: 'bottom-right' },
            );
        } catch (error) {
            console.error(error);
            toast.error(i18n.t('workspace:jobQueue.errors.uploadFailed'));
        } finally {
            setIsStitching(false);
        }
    };

    const totalLines = files.reduce((sum, file) => sum + file.lineCount, 0);
    const queueMetadata = files.map((file) => file.metadata);
    const { differentJobs, differentStock } =
        compareQueueMetadata(queueMetadata);
    const outOfOrder = isQueueOutOfOrder(queueMetadata);
    const queueWarnings = [
        outOfOrder && 'workspace:jobQueue.outOfOrder',
        differentJobs && 'workspace:jobQueue.differentJobs',
        !differentJobs && differentStock && 'workspace:jobQueue.differentStock',
    ].filter((key): key is string => Boolean(key));
    const cuttingColor = getQueueCuttingColor();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[90vh] w-[880px] max-w-[95vw] flex-col gap-3 bg-white dark:bg-surface-raised">
                <DialogTitle className="flex items-center gap-2">
                    <ListOrdered className="h-5 w-5" />
                    {t('workspace:jobQueue.title')}
                </DialogTitle>
                <DialogDescription className="text-sm text-gray-500 dark:text-content-muted">
                    {t('workspace:jobQueue.description')}
                </DialogDescription>

                {/* Fixed height shared by the warning and the list, so a warning
                    shrinks the list instead of resizing the dialog. */}
                <div className="flex h-[min(360px,40vh)] shrink-0 flex-col gap-2">
                    {queueWarnings.length > 0 && (
                        <div
                            role="status"
                            aria-live="polite"
                            className="flex shrink-0 items-start gap-3 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            <AlertTriangle
                                aria-hidden="true"
                                className="mt-0.5 h-5 w-5 shrink-0 text-amber-500"
                            />
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                                {queueWarnings.map((key) => (
                                    <p key={key}>{t(key)}</p>
                                ))}
                            </div>
                            {outOfOrder && (
                                <Button
                                    variant="secondary"
                                    onClick={() =>
                                        setFiles((prev) =>
                                            restoreQueueOrder(
                                                prev,
                                                (file) => file.metadata,
                                            ),
                                        )
                                    }
                                    disabled={busy}
                                    text={t('workspace:jobQueue.restoreOrder')}
                                />
                            )}
                        </div>
                    )}
                    <div
                        className={cx(
                            'flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden rounded-md border-2 border-dashed p-2',
                            isDragOver
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
                                : 'border-gray-200 dark:border-outline',
                        )}
                        onDragOver={(e) => {
                            if (!e.dataTransfer.types.includes('Files')) {
                                return;
                            }
                            e.preventDefault();
                            setIsDragOver(true);
                        }}
                        onDragLeave={() => setIsDragOver(false)}
                        onDrop={(e) => {
                            if (!e.dataTransfer.files.length) {
                                return;
                            }
                            e.preventDefault();
                            setIsDragOver(false);
                            if (!busy) {
                                addFiles(Array.from(e.dataTransfer.files));
                            }
                        }}
                    >
                        {files.length === 0 ? (
                            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center text-sm text-gray-500 dark:text-content-muted">
                                <Upload className="h-6 w-6" />
                                {t('workspace:jobQueue.empty')}
                            </div>
                        ) : (
                            <DndContext
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                modifiers={[restrictToList]}
                                onDragEnd={handleDragEnd}
                            >
                                <SortableContext
                                    items={files.map((file) => file.id)}
                                    strategy={verticalListSortingStrategy}
                                >
                                    <ol className="flex flex-col gap-2">
                                        {files.map((file, index) => (
                                            <QueueRow
                                                key={file.id}
                                                file={file}
                                                index={index}
                                                color={getQueueEntryColor(
                                                    index,
                                                    cuttingColor,
                                                )}
                                                onRemove={handleRemove}
                                                disabled={busy}
                                            />
                                        ))}
                                    </ol>
                                </SortableContext>
                            </DndContext>
                        )}
                    </div>
                </div>

                {!isIdle && (
                    <p className="text-sm text-orange-600 dark:text-orange-400">
                        {t('workspace:jobQueue.notIdle')}
                    </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-gray-500 dark:text-content-muted">
                        {files.length > 0 &&
                            t('workspace:jobQueue.summary', {
                                count: files.length,
                                lines: totalLines,
                            })}
                    </span>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="secondary"
                            onClick={() => {
                                if (inputRef.current) {
                                    inputRef.current.value = '';
                                    inputRef.current.click();
                                }
                            }}
                            disabled={busy}
                            text={
                                isReading
                                    ? t('workspace:jobQueue.reading')
                                    : t('workspace:jobQueue.addFiles')
                            }
                        />
                        <Button
                            variant="secondary"
                            onClick={() => setFiles([])}
                            disabled={busy || files.length === 0}
                            text={t('workspace:jobQueue.clear')}
                        />
                        <Button
                            variant="primary"
                            onClick={handleLoad}
                            disabled={busy || files.length === 0}
                            text={
                                isStitching
                                    ? t('workspace:jobQueue.stitching')
                                    : t('workspace:jobQueue.load')
                            }
                        />
                    </div>
                </div>

                <input
                    ref={inputRef}
                    type="file"
                    className="hidden"
                    multiple
                    accept={ACCEPT}
                    onChange={(e) => {
                        addFiles(Array.from(e.target.files ?? []));
                    }}
                />
            </DialogContent>
        </Dialog>
    );
};

export default JobQueueModal;
