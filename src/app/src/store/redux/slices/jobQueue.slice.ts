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

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { QueueManifestEntry } from 'app/features/JobQueue/utils/queue';

export interface JobQueueState {
    active: boolean;
    // Name of the stitched program; the queue stays active only while this
    // file is the loaded one
    fileName: string;
    entries: QueueManifestEntry[];
}

const initialState: JobQueueState = {
    active: false,
    fileName: '',
    entries: [],
};

const jobQueueSlice = createSlice({
    name: 'jobQueue',
    initialState,
    reducers: {
        setJobQueue: (
            state,
            action: PayloadAction<{
                fileName: string;
                entries: QueueManifestEntry[];
            }>,
        ) => {
            state.active = true;
            state.fileName = action.payload.fileName;
            state.entries = action.payload.entries;
        },
        clearJobQueue: () => initialState,
    },
});

export const { setJobQueue, clearJobQueue } = jobQueueSlice.actions;

export default jobQueueSlice.reducer;
