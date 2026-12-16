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

/**
 * Reader for the job metadata header gCAM writes at the top of exported
 * g-code. The format is specified in gCAM's docs/gcode-metadata.md:
 *
 *   (gcam-meta v=1 generator="gCAM 0.23.0" units=mm)
 *   (gcam-meta.job id=… name="Sign" seq=2/5)
 *   (gcam-meta.stock x=0 y=0 z=-18 w=300 d=300 t=18 material=sheet-goods)
 *   (gcam-meta.origin xy=front-left z=stock-top)
 *
 * Unknown records and keys are ignored so gCAM can add more later.
 */

export const GCAM_METADATA_VERSION = 1;

export interface GcamStock {
    // Work coordinates, millimetres
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
    material?: string;
}

export interface GcamMetadata {
    version: number;
    generator?: string;
    job?: {
        id?: string;
        name?: string;
        seq?: { index: number; count: number };
    };
    stock?: GcamStock;
    origin?: { xy?: string; z?: string };
}

// Only the header is scanned; it always precedes the first motion command.
const MAX_SCAN_LINES = 50;

const RECORD_RE = /^\(\s*gcam-meta(?:\.([a-z0-9_-]+))?(?:\s+([^)]*))?\)$/i;
const FIELD_RE = /([A-Za-z0-9_-]+)=(?:"([^"]*)"|([^\s"]+))/g;
const ONLY_COMMENTS_RE = /^(\([^)]*\)\s*)*(;.*)?$/;

const parseFields = (body = ''): Record<string, string> => {
    const fields: Record<string, string> = {};
    FIELD_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = FIELD_RE.exec(body)) !== null) {
        fields[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3];
    }
    return fields;
};

const finite = (value: string | undefined): number | null => {
    if (value === undefined || value === '') {
        return null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};

const parseStock = (fields: Record<string, string>): GcamStock | undefined => {
    const [x, y, z, w, d, t] = ['x', 'y', 'z', 'w', 'd', 't'].map((key) =>
        finite(fields[key]),
    );
    if (
        x === null ||
        y === null ||
        z === null ||
        w === null ||
        d === null ||
        t === null ||
        w <= 0 ||
        d <= 0 ||
        t <= 0
    ) {
        return undefined;
    }
    return {
        min: { x, y, z },
        max: { x: x + w, y: y + d, z: z + t },
        ...(fields.material ? { material: fields.material } : {}),
    };
};

const parseSeq = (value: string | undefined) => {
    const m = value?.match(/^(\d+)\/(\d+)$/);
    if (!m) {
        return undefined;
    }
    const index = Number(m[1]);
    const count = Number(m[2]);
    return index >= 1 && index <= count ? { index, count } : undefined;
};

/**
 * Returns the metadata header from the start of a g-code program, or null when
 * the file has none (or uses a newer, incompatible format version).
 */
export const parseGcamMetadata = (gcode: string): GcamMetadata | null => {
    if (!gcode) {
        return null;
    }
    let metadata: GcamMetadata | null = null;
    let start = 0;
    for (let i = 0; i < MAX_SCAN_LINES && start < gcode.length; i++) {
        let end = gcode.indexOf('\n', start);
        if (end === -1) {
            end = gcode.length;
        }
        const line = gcode.slice(start, end).trim();
        start = end + 1;

        // '%' tape markers, and the job queue's '%job_queue_change' line
        // ahead of the first queued file.
        if (!line || line.startsWith('%')) {
            continue;
        }
        const record = line.match(RECORD_RE);
        if (!record) {
            // Plain comments (title, generator banner) may sit among the
            // records; the first line with code ends the header.
            if (ONLY_COMMENTS_RE.test(line)) {
                continue;
            }
            break;
        }

        const type = record[1]?.toLowerCase();
        const fields = parseFields(record[2]);
        if (!type) {
            const version = finite(fields.v);
            if (version === null || version > GCAM_METADATA_VERSION) {
                return null;
            }
            metadata = {
                version,
                ...(fields.generator ? { generator: fields.generator } : {}),
            };
            continue;
        }
        // Typed records only count after the versioned header line.
        if (!metadata) {
            continue;
        }
        if (type === 'job') {
            const seq = parseSeq(fields.seq);
            metadata.job = {
                ...(fields.id ? { id: fields.id } : {}),
                ...(fields.name ? { name: fields.name } : {}),
                ...(seq ? { seq } : {}),
            };
        } else if (type === 'stock') {
            const stock = parseStock(fields);
            if (stock) {
                metadata.stock = stock;
            }
        } else if (type === 'origin') {
            metadata.origin = {
                ...(fields.xy ? { xy: fields.xy } : {}),
                ...(fields.z ? { z: fields.z } : {}),
            };
        }
    }
    return metadata;
};

/** True when a comment's text is a gcam-meta record. */
export const isGcamMetadataComment = (comment: string): boolean =>
    /^\s*gcam-meta(\.|\s|$)/i.test(comment);

const sameStock = (a?: GcamStock, b?: GcamStock) => {
    if (!a || !b) {
        return a === b;
    }
    const close = (p: number, q: number) => Math.abs(p - q) < 0.001;
    return (['x', 'y', 'z'] as const).every(
        (axis) =>
            close(a.min[axis], b.min[axis]) && close(a.max[axis], b.max[axis]),
    );
};

/**
 * Checks queued files that carry gCAM metadata against each other. Files
 * without metadata are left out: they come from other CAM software.
 */
export const compareQueueMetadata = (
    entries: Array<GcamMetadata | null>,
): { differentJobs: boolean; differentStock: boolean } => {
    const tagged = entries.filter((m): m is GcamMetadata => m !== null);
    if (tagged.length < 2) {
        return { differentJobs: false, differentStock: false };
    }
    const ids = new Set(
        tagged.map((m) => m.job?.id).filter((id): id is string => !!id),
    );
    const first = tagged[0].stock;
    return {
        differentJobs: ids.size > 1,
        differentStock: tagged.some((m) => !sameStock(first, m.stock)),
    };
};

// Files gCAM numbered (seq) are grouped by job id, so files from separate
// exports are ordered independently of each other.
const runPosition = (metadata: GcamMetadata | null) =>
    metadata?.job?.seq
        ? { job: metadata.job.id ?? '', index: metadata.job.seq.index }
        : null;

/**
 * True when queued gCAM files sit in a different order from the run order
 * gCAM exported them in. Files without a run position are ignored.
 */
export const isQueueOutOfOrder = (
    entries: Array<GcamMetadata | null>,
): boolean => {
    const last = new Map<string, number>();
    for (const entry of entries) {
        const position = runPosition(entry);
        if (!position) {
            continue;
        }
        const previous = last.get(position.job);
        if (previous !== undefined && position.index < previous) {
            return true;
        }
        last.set(position.job, position.index);
    }
    return false;
};

/**
 * Puts numbered gCAM files back into their exported run order. Each job's
 * files are sorted within the slots they already occupy, so other files keep
 * their places.
 */
export const restoreQueueOrder = <T>(
    items: readonly T[],
    metadataOf: (item: T) => GcamMetadata | null,
): T[] => {
    const result = [...items];
    const slots = new Map<string, number[]>();
    items.forEach((item, slot) => {
        const position = runPosition(metadataOf(item));
        if (position) {
            slots.set(position.job, [...(slots.get(position.job) ?? []), slot]);
        }
    });
    for (const jobSlots of slots.values()) {
        const sorted = jobSlots
            .map((slot) => items[slot])
            .sort(
                (a, b) =>
                    (runPosition(metadataOf(a))?.index ?? 0) -
                    (runPosition(metadataOf(b))?.index ?? 0),
            );
        jobSlots.forEach((slot, i) => {
            result[slot] = sorted[i];
        });
    }
    return result;
};
