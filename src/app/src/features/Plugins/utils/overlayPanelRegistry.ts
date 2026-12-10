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

import type { PanelBounds, PanelSizeRequest } from '../types';

// Overlay drawer sizing. Plugins may override width/height via their
// contribution or at runtime via the `panel:*` bridge requests; the minimums
// keep the header and close button usable.
export const DEFAULT_PANEL_WIDTH_PX = 320;
export const MIN_PANEL_WIDTH_PX = 200;
export const MIN_PANEL_HEIGHT_PX = 120;
// The drawer sits inset by right-4/top-4 (and bottom-4 when stretched), so the
// usable area is the visualizer minus 2rem on each axis.
export const PANEL_GUTTER_PX = 32;

// Logical panel size. 'full' height stretches the drawer to the visualizer's
// height (the default when the manifest omits `height`).
export type PanelSize = { width: number; height: number | 'full' };
export type PanelMax = { width: number; height: number };

// Imperative surface an open overlay panel exposes to the plugin bridge. The
// OverlayPanel component owns the implementation and registers it on mount.
export interface OverlayPanelHandle {
    getBounds(): PanelBounds;
    setSize(req: PanelSizeRequest): PanelBounds;
    resetSize(): PanelBounds;
    maximize(): PanelBounds;
    close(): void;
}

// Manifest values are unvalidated JSON, so ignore anything that isn't a
// finite positive number and clamp the rest to the minimum.
export const sanitizeDimension = (
    value: unknown,
    min: number,
): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
        ? Math.max(min, value)
        : undefined;

export const initialPanelSize = (
    manifestWidth: unknown,
    manifestHeight: unknown,
): PanelSize => ({
    width:
        sanitizeDimension(manifestWidth, MIN_PANEL_WIDTH_PX) ??
        DEFAULT_PANEL_WIDTH_PX,
    height: sanitizeDimension(manifestHeight, MIN_PANEL_HEIGHT_PX) ?? 'full',
});

const clampAxis = (value: number, min: number, max: number | undefined) => {
    const upper = max !== undefined && max > 0 ? Math.max(min, max) : Infinity;
    return Math.min(upper, Math.max(min, Math.round(value)));
};

const isPositiveFinite = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

// Validates a plugin's setSize payload. Throws on anything that isn't a
// positive number (or 'full' for height); omitted axes are left unchanged.
export const validatePanelSizeRequest = (payload: unknown): PanelSizeRequest => {
    const { width, height } = (payload ?? {}) as Record<string, unknown>;
    if (width === undefined && height === undefined) {
        throw new Error('setSize requires width and/or height');
    }
    if (width !== undefined && !isPositiveFinite(width)) {
        throw new Error('width must be a positive number');
    }
    if (
        height !== undefined &&
        height !== 'full' &&
        !isPositiveFinite(height)
    ) {
        throw new Error("height must be a positive number or 'full'");
    }
    return { width, height } as PanelSizeRequest;
};

// Applies a request onto the current size, clamping each axis to
// [min, max]. `max` may be null before the visualizer has been measured.
export const resolvePanelSize = (
    req: PanelSizeRequest,
    current: PanelSize,
    max: PanelMax | null,
): PanelSize => ({
    width:
        req.width === undefined
            ? current.width
            : clampAxis(req.width, MIN_PANEL_WIDTH_PX, max?.width),
    height:
        req.height === undefined
            ? current.height
            : req.height === 'full'
              ? 'full'
              : clampAxis(req.height, MIN_PANEL_HEIGHT_PX, max?.height),
});

export const CLOSED_PANEL_BOUNDS: PanelBounds = Object.freeze({
    open: false,
    width: 0,
    height: 0,
    maxWidth: 0,
    maxHeight: 0,
    minWidth: MIN_PANEL_WIDTH_PX,
    minHeight: MIN_PANEL_HEIGHT_PX,
});

// The effective size: the CSS max-w/max-h caps the drawer to the visualizer,
// so report the logical size capped the same way.
export const toPanelBounds = (
    size: PanelSize,
    max: PanelMax | null,
): PanelBounds => {
    const maxWidth = Math.max(0, max?.width ?? 0);
    const maxHeight = Math.max(0, max?.height ?? 0);
    const cap = (value: number, limit: number) =>
        limit > 0 ? Math.min(value, limit) : value;
    return {
        open: true,
        width: cap(size.width, maxWidth),
        height: size.height === 'full' ? maxHeight : cap(size.height, maxHeight),
        maxWidth,
        maxHeight,
        minWidth: MIN_PANEL_WIDTH_PX,
        minHeight: MIN_PANEL_HEIGHT_PX,
    };
};

// Keyed by plugin id. Only one overlay is open at a time, and any iframe of
// the owning plugin (e.g. its tools-tab view) may drive it.
const handles = new Map<string, OverlayPanelHandle>();
const listeners = new Set<(pluginId: string) => void>();

const notify = (pluginId: string) => {
    listeners.forEach((listener) => listener(pluginId));
};

export const overlayPanelRegistry = {
    register(pluginId: string, handle: OverlayPanelHandle): void {
        handles.set(pluginId, handle);
        notify(pluginId);
    },
    unregister(pluginId: string, handle: OverlayPanelHandle): void {
        // Guard against a late-unmounting stale panel clobbering a fresh one.
        if (handles.get(pluginId) === handle) {
            handles.delete(pluginId);
            notify(pluginId);
        }
    },
    get(pluginId: string): OverlayPanelHandle | null {
        return handles.get(pluginId) ?? null;
    },
    getBounds(pluginId: string): PanelBounds {
        return handles.get(pluginId)?.getBounds() ?? CLOSED_PANEL_BOUNDS;
    },
    // Called by the panel whenever its size or the visualizer bounds change.
    notify,
    subscribe(listener: (pluginId: string) => void): () => void {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
};
