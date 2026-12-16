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

import JSZip from 'jszip';
import uniqueId from 'lodash/uniqueId';
import {
    type GcamMetadata,
    isGcamMetadataComment,
    parseGcamMetadata,
} from 'app/lib/gcamMetadata';

// Marker line placed before every queued file. The sender pauses on it and
// opens the job queue wizard; the visualizer treats it as a tool boundary.
// Kept in sync with JOB_QUEUE_CHANGE in the Grbl/grblHAL controllers.
export const JOB_QUEUE_MARKER = '%job_queue_change';

export const GCODE_EXTENSIONS = ['gcode', 'gc', 'nc', 'tap', 'cnc'];
export const MAX_QUEUE_FILES = 100;
// Same order of magnitude as a large single g-code file; stitched output is
// uploaded and visualized as one program.
export const MAX_QUEUE_BYTES = 500 * 1024 * 1024;

export interface QueueFile {
    id: string;
    name: string;
    gcode: string;
    lineCount: number;
    toolNumber: number | null;
    bitLabel: string;
    // gCAM job header (job id, stock); null for files from other CAM software
    metadata: GcamMetadata | null;
}

export interface QueueManifestEntry {
    name: string;
    toolNumber: number | null;
    bitLabel: string;
    // 1-based sender line numbers (blank lines excluded), inclusive
    startLine: number;
    endLine: number;
}

export interface StitchedQueue {
    gcode: string;
    manifest: QueueManifestEntry[];
}

export class QueueLoadError extends Error {}

const getExtension = (name: string) => {
    const dot = name.lastIndexOf('.');
    return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
};

export const isGcodeName = (name: string) =>
    GCODE_EXTENSIONS.includes(getExtension(name));

export const isZipName = (name: string) => getExtension(name) === 'zip';

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

// Mirrors the server's decode-gcode: UTF-8 when valid, otherwise the legacy
// single-byte encoding most CAM tools wrote before UTF-8.
export const decodeGcodeBytes = (bytes: ArrayBuffer | Uint8Array): string => {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
};

const splitLines = (gcode: string) => gcode.split(/\r\n|\r|\n/);

const countSenderLines = (gcode: string) =>
    splitLines(gcode).filter((line) => line.trim().length > 0).length;

const COMMENT_RE = /\(([^)]*)\)|;(.*)/g;
const M6_RE = /(?<![A-Z])M0*6(?![0-9.])/i;
const TOOL_RE = /(?<![A-Z])T\s*(\d+)/i;
const PROGRAM_END_RE = /(?<![A-Z])M0*(2|30)(?![0-9.])/i;

const stripComments = (line: string) =>
    line.replace(/\([^)]*\)/g, '').replace(/;.*/, '');

const getComments = (line: string): string[] => {
    const parts: string[] = [];
    COMMENT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = COMMENT_RE.exec(line)) !== null) {
        const text = (m[1] !== undefined ? m[1] : m[2]).trim();
        if (text) parts.push(text);
    }
    return parts;
};

const BIT_SCAN_LINES = 200;

/**
 * Finds the bit a file expects. gCAM writes `T<n> M6 (<tool label>)` near the
 * top of every milling toolpath; when a controller profile drops that line we
 * fall back to the `(<Operation> - <label>)` comment, which at least tells the
 * operator what the file does.
 */
export const extractBitInfo = (
    gcode: string,
): { toolNumber: number | null; bitLabel: string } => {
    const lines = splitLines(gcode).slice(0, BIT_SCAN_LINES);
    let fallbackComment = '';

    for (const line of lines) {
        const code = stripComments(line);
        if (M6_RE.test(code)) {
            const tool = code.match(TOOL_RE);
            const comments = getComments(line);
            return {
                toolNumber: tool ? Number(tool[1]) : null,
                bitLabel: comments.join(' '),
            };
        }
        if (!fallbackComment && !code.trim()) {
            const comment = getComments(line)[0];
            // gCAM operation comment: "<Operation> - <label>". Metadata
            // records can quote a project name containing " - ".
            if (
                comment &&
                / - /.test(comment) &&
                !isGcamMetadataComment(comment)
            ) {
                fallbackComment = comment;
            }
        }
    }

    return { toolNumber: null, bitLabel: fallbackComment };
};

export const createQueueFile = (name: string, gcode: string): QueueFile => {
    const { toolNumber, bitLabel } = extractBitInfo(gcode);
    return {
        id: uniqueId('queue-file-'),
        name,
        gcode,
        lineCount: countSenderLines(gcode),
        toolNumber,
        bitLabel,
        metadata: parseGcamMetadata(gcode),
    };
};

const ZIP_IGNORE_RE = /(^|\/)(__MACOSX\/|\.)/;

/**
 * Reads the files the user picked, expanding zips. Zip entries are ordered by
 * name, which is gCAM's run order (`01-…`, `02-…`); loose files keep the order
 * they were picked in.
 */
export const readQueueSources = async (
    files: File[],
    existingCount = 0,
): Promise<QueueFile[]> => {
    const result: QueueFile[] = [];
    let totalBytes = 0;

    const add = (name: string, bytes: ArrayBuffer | Uint8Array) => {
        totalBytes += bytes.byteLength;
        if (totalBytes > MAX_QUEUE_BYTES) {
            throw new QueueLoadError('size');
        }
        if (existingCount + result.length >= MAX_QUEUE_FILES) {
            throw new QueueLoadError('count');
        }
        const gcode = decodeGcodeBytes(bytes);
        if (!gcode.trim()) {
            return;
        }
        result.push(createQueueFile(name, gcode));
    };

    for (const file of files) {
        if (isZipName(file.name)) {
            const zip = await JSZip.loadAsync(await file.arrayBuffer());
            const entries = Object.values(zip.files)
                .filter(
                    (entry) =>
                        !entry.dir &&
                        !ZIP_IGNORE_RE.test(entry.name) &&
                        isGcodeName(entry.name),
                )
                .sort((a, b) =>
                    a.name.localeCompare(b.name, undefined, {
                        numeric: true,
                    }),
                );
            for (const entry of entries) {
                add(baseName(entry.name), await entry.async('uint8array'));
            }
        } else if (isGcodeName(file.name)) {
            add(file.name, await file.arrayBuffer());
        }
    }

    return result;
};

const toComment = (text: string) =>
    `(${text.replace(/[()]/g, '').replace(/;/g, ',').trim()})`;

/**
 * Rewrites a single queued file so it can run inside the stitched program:
 * - tool changes are commented out; the queue marker is the only pause and
 *   the queue wizard already asks for the right bit
 * - program ends (M2/M30) become M5/M9, so the spindle and coolant stop between
 *   files without ending the program
 * - bare `%` lines are dropped (sender treats `%…` as macro expressions)
 * - blank lines are dropped so line numbers match the sender's count
 */
export const cleanQueuedGcode = (gcode: string): string[] => {
    const out: string[] = [];
    for (const raw of splitLines(gcode)) {
        const line = raw.trim();
        if (!line) continue;
        if (line[0] === '%') continue;

        const code = stripComments(line);
        if (M6_RE.test(code)) {
            out.push(toComment(`Job queue removed tool change: ${line}`));
            continue;
        }
        if (PROGRAM_END_RE.test(code)) {
            out.push(toComment(`Job queue removed program end: ${line}`));
            out.push('M5');
            out.push('M9');
            continue;
        }
        out.push(line);
    }
    return out;
};

export const formatQueueComment = (
    index: number,
    total: number,
    file: Pick<QueueFile, 'name' | 'bitLabel'>,
) => {
    const parts = [`Job ${index}/${total}: ${file.name}`];
    if (file.bitLabel) {
        parts.push(file.bitLabel);
    }
    return parts.join(' | ').replace(/[()]/g, '');
};

/**
 * Combines the queued files into one program. Each file is preceded by
 * `%job_queue_change <index> ;<comment>`, which pauses the job and opens the
 * queue wizard (bit check, Z re-zero, XY check) before that file runs.
 */
export const stitchQueue = (files: QueueFile[]): StitchedQueue => {
    const lines: string[] = [];
    const manifest: QueueManifestEntry[] = [];
    const total = files.length;

    files.forEach((file, i) => {
        const index = i + 1;
        const startLine = lines.length + 1;
        lines.push(
            `${JOB_QUEUE_MARKER} ${index} ;${formatQueueComment(index, total, file)}`,
        );
        // No spread: large files exceed the engine's argument limit
        for (const line of cleanQueuedGcode(file.gcode)) {
            lines.push(line);
        }
        manifest.push({
            name: file.name,
            toolNumber: file.toolNumber,
            bitLabel: file.bitLabel,
            startLine,
            endLine: lines.length,
        });
    });

    if (lines.length > 0) {
        lines.push('M30');
        manifest[manifest.length - 1].endLine = lines.length;
    }

    return { gcode: `${lines.join('\n')}\n`, manifest };
};

export const getQueueFileName = (count: number) =>
    `Job Queue (${count} files).gcode`;

/**
 * Parses a `%job_queue_change <index> ;comment` line. Returns null for any
 * other line.
 */
export const parseQueueMarker = (
    line: string,
): { index: number; comment: string } | null => {
    if (!line.startsWith(JOB_QUEUE_MARKER)) {
        return null;
    }
    const rest = line.slice(JOB_QUEUE_MARKER.length);
    const [head, ...comment] = rest.split(';');
    const index = Number.parseInt(head.trim(), 10);
    return {
        index: Number.isNaN(index) ? 0 : index,
        comment: comment.join(';').trim(),
    };
};
