/*
 * Copyright (C) 2021 Sienci Labs Inc.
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

import pubsub from 'pubsub-js';

import { tr } from 'app/i18n';
import store from 'app/store';
import { toast } from 'app/lib/toaster';
import { decodeFileName, decodePath } from 'app/lib/filename';
import { RecentFile } from '../definitions';
import { FileData } from '..';

export const RECENT_FILE_LIMIT = 8;

// 文件名解码实现已抽取为公共工具，统一供最近加工、加工任务历史、报警等位置复用
export { decodeMojibake, decodeFileName, decodePath };

export const recentFileExists = (
    filePath: string,
    recentFiles: RecentFile[],
) => {
    const file = recentFiles.find((file) => file.filePath === filePath);
    return !!file;
};

export const createRecentFile = ({
    name,
    dir,
}: {
    name: string;
    dir: string;
}) => {
    return {
        fileName: decodeFileName(name),
        filePath: decodePath(`${dir}\\${name}`),
        timeUploaded: Date.now(),
    };
};

export const createRecentFileFromRawPath = (file: FileData): RecentFile => {
    return {
        fileName: decodeFileName(file.name),
        filePath: decodePath(file.path),
        fileSize: file.size,
        timeUploaded: Date.now(),
    };
};

export const updateRecentFileDate = (
    filepath: string,
    recentFiles: RecentFile[],
) => {
    recentFiles.forEach((recentFile) => {
        if (recentFile.filePath === filepath) {
            recentFile.timeUploaded = Date.now();
        }
    });
    return recentFiles;
};

export const addRecentFile = (fileMetaData: RecentFile) => {
    if (fileMetaData === null) {
        toast.error(
            tr('Unable to load file - file may have been moved or deleted.'),
            { position: 'bottom-right' },
        );
        return;
    }
    const recentFiles = getRecentFiles();

    let sortedFiles;

    if (recentFileExists(fileMetaData.filePath, recentFiles)) {
        sortedFiles = updateRecentFileDate(fileMetaData.filePath, recentFiles);
        sortedFiles = sortRecentFiles(sortedFiles);
    } else {
        recentFiles.push(fileMetaData);
        sortedFiles = sortRecentFiles(recentFiles);
        sortedFiles = trimRecentFilesToLimit(sortedFiles);
    }

    updateStoredRecentFiles(sortedFiles);
    pubsub.publish('recent-files-updated', sortedFiles);
};

export const getRecentFiles = (): RecentFile[] => {
    const savedFiles = store.get('workspace.recentFiles', []);
    // 修复历史数据中已经写入的乱码文件名，避免列表继续显示 mojibake
    return (savedFiles || []).map((file: RecentFile) => ({
        ...file,
        fileName: decodeFileName(file.fileName),
        filePath: decodePath(file.filePath),
    }));
};

export const updateStoredRecentFiles = (recentFiles: RecentFile[]) => {
    store.replace('workspace.recentFiles', recentFiles);
};

export const trimRecentFilesToLimit = (
    recentFiles: any[],
    limit = RECENT_FILE_LIMIT,
) => {
    if (recentFiles.length > limit) {
        return recentFiles.slice(0, limit);
    }
    return recentFiles;
};

export const recentFileSortHandler = (a: any, b: any) => {
    return b.timeUploaded - a.timeUploaded;
};

export const sortRecentFiles = (recentFiles: RecentFile[] = []) => {
    return recentFiles.sort(recentFileSortHandler);
};

export const loadRecentFile = (filePath: string) => {
    (window as any).ipcRenderer.send('load-recent-file', {
        filePath: filePath,
    });
    return true;
};

export const deleteRecentFile = (filePath: string) => {
    let savedFiles: RecentFile[] = store.get('workspace.recentFiles', []);
    let updatedFiles = savedFiles.slice();
    const indexToDelete = updatedFiles.findIndex(
        (file, _index) => file.filePath === filePath,
    );
    if (indexToDelete > -1) {
        // sanity check
        updatedFiles.splice(indexToDelete, 1);
        updateStoredRecentFiles(updatedFiles);
        pubsub.publish('recent-files-updated', updatedFiles);
    } else {
        console.error('Recent file to be deleted cannot be found in storage');
    }
};
