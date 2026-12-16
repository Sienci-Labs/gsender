import { Widget } from 'app/components/Widget';
import { VISUALIZER_PRIMARY } from 'app/constants';
import { i18n } from 'app/i18n';
import controller from 'app/lib/controller';
import { startGcamMachineInfoPublisher } from 'app/lib/gcamMachineInfo';
import { uploadGcodeFileToServer } from 'app/lib/fileupload';
import { toast } from 'app/lib/toaster';
import store from 'app/store';
import { store as reduxStore } from 'app/store/redux';
import { updateFileInfo } from 'app/store/redux/slices/fileInfo.slice';
import isElectron from 'is-electron';
import { useEffect } from 'react';
import ButtonControlGroup from './ButtonControlGroup';
import type { RecentFile } from './definitions';
import FileInformation from './FileInformation';
import {
    addRecentFile,
    createRecentFileFromRawPath,
    deleteRecentFile,
    loadRecentFile,
} from './utils/recentfiles';

export type FileData = {
    data: string;
    name: string;
    path: string;
    dir: string;
    size: number;
};

const FileControl = () => {
    useEffect(() => {
        if (isElectron()) {
            (window as any).ipcRenderer.on(
                'returned-upload-dialog-data',
                (_: any, file: FileData) => {
                    handleElectronFileUpload(file);
                },
            );

            (window as any).ipcRenderer.on(
                'loaded-recent-file',
                (
                    _: any,
                    fileMetaData: {
                        result: string;
                        size: number;
                        name: string;
                        dir: string;
                        fullPath: any;
                    },
                ) => {
                    if (!fileMetaData) {
                        toast.error(
                            i18n.t('notifications:files.recentLoadFailed'),
                            { position: 'bottom-right' },
                        );

                        return;
                    }

                    const recentFile = {
                        data: fileMetaData.result,
                        name: fileMetaData.name,
                        path: fileMetaData.fullPath,
                        size: fileMetaData.size,
                        dir: fileMetaData.dir,
                    };

                    handleElectronFileUpload(recentFile, true);
                },
            );
            (window as any).ipcRenderer.on(
                'remove-recent-file',
                (
                    _: any,
                    data: {
                        err: string;
                        path: string;
                    },
                ) => {
                    toast.error(data.err, { position: 'bottom-right' });

                    deleteRecentFile(data.path);
                },
            );

            // gCAM handoff refuses files while a job runs; keep main informed.
            let lastWorkflowState: string | undefined;
            const unsubscribeWorkflow = reduxStore.subscribe(() => {
                const workflowState =
                    reduxStore.getState().controller.workflow.state;
                if (workflowState !== lastWorkflowState) {
                    lastWorkflowState = workflowState;
                    (window as any).ipcRenderer.send(
                        'gcam-handoff:workflow-state',
                        workflowState,
                    );
                }
            });

            // gCAM can read the machine setup via GET /gcam/v1/machine.
            const stopMachineInfo = startGcamMachineInfoPublisher({
                reduxStore,
                prefsStore: store,
                send: (info) =>
                    (window as any).ipcRenderer.send(
                        'gcam-handoff:machine-info',
                        info,
                    ),
            });

            // Signal to main that we're ready to receive file association data
            setTimeout(() => {
                (window as any).ipcRenderer.send('file-association-ready');
            }, 250);

            return () => {
                unsubscribeWorkflow();
                stopMachineInfo();
            };
        }
    }, []);

    const handleElectronFileUpload = async (
        file: FileData,
        isRecentFile = false,
    ) => {
        const givenFile = new File([file.data], file.name);

        if (isElectron() && !isRecentFile) {
            const recentFile = createRecentFileFromRawPath(file);
            addRecentFile(recentFile);
        }

        await uploadGcodeFileToServer(
            givenFile,
            controller.port,
            VISUALIZER_PRIMARY,
        );

        reduxStore.dispatch(updateFileInfo({ path: file.path }));
    };

    const handleRecentFileUpload = async (file: RecentFile) => {
        loadRecentFile(file.filePath);
    };

    return (
        <Widget>
            <Widget.Content>
                <div className="w-full flex flex-col items-center">
                    <ButtonControlGroup />
                    <FileInformation
                        handleRecentFileUpload={handleRecentFileUpload}
                    />
                </div>
            </Widget.Content>
        </Widget>
    );
};

export default FileControl;
