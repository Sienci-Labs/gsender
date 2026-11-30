/*
 * Persistent cache for grblHAL's setting/alarm/error/group descriptions
 * ($ES, $ESH, $EG, $EA, $EE).
 *
 * Why: SLB Ext firmware (core 20260525, driver 260410) starts dropping TX
 * output and then wedges its USB stream after roughly 30 settings-description
 * dumps without a power cycle - reproducible in a single session with no
 * reconnects (scripts/repro/reconnect-stress.js). gSender used to request
 * $ES + $ESH on every connect, so about 16 reconnects killed the board.
 * The descriptions only change when the firmware build, its plugin set or
 * the set of available settings changes, so we fetch them once per
 * identity and reuse them.
 *
 * Key = sha1 of the $I identity lines (VER/OPT/NEWOPT/FIRMWARE/DRIVER/
 * DRIVER VERSION/BOARD/PLUGIN) plus the sorted setting ids reported by $$.
 * Enabling a plugin or a spindle type that adds settings changes the id set,
 * which forces a refetch.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import logger from '../../lib/logger';
import settings from '../../config/settings';

const log = logger('controller:grblHAL:descriptionCache');

const CACHE_FILENAME = 'grblhal-description-cache.json';
const CACHE_VERSION = 1;
const MAX_ENTRIES = 8;

const IDENTITY_LINE = /^\[(VER|OPT|NEWOPT|FIRMWARE|DRIVER|DRIVER VERSION|BOARD|PLUGIN):/;

export const isIdentityLine = (line) => IDENTITY_LINE.test(line);

export const buildCacheKey = (identityLines = [], settingIds = []) => {
    if (!identityLines.length || !settingIds.length) {
        return null;
    }
    const ids = [...new Set(settingIds.map(String))].sort((a, b) => Number(a) - Number(b));
    const material = JSON.stringify({
        identity: [...identityLines].sort(),
        ids,
    });
    return crypto.createHash('sha1').update(material).digest('hex');
};

// Next to .sender_rc; resolved lazily so a missing setting can't break controller construction.
const defaultCacheFile = () => {
    let dir = process.env.GSENDER_DESCRIPTION_CACHE_DIR;
    if (!dir) {
        dir = settings && settings.rcfile ? path.dirname(settings.rcfile) : os.homedir();
    }
    return path.join(dir, CACHE_FILENAME);
};

export default class GrblHalDescriptionCache {
    constructor(file = null) {
        this.explicitFile = file;
    }

    get file() {
        return this.explicitFile || defaultCacheFile();
    }

    readAll() {
        try {
            const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (data && data.version === CACHE_VERSION && data.entries) {
                return data;
            }
        } catch (err) {
            // missing or unreadable - start fresh
        }
        return { version: CACHE_VERSION, entries: {} };
    }

    get(key) {
        if (!key) {
            return null;
        }
        const entry = this.readAll().entries[key];
        if (!entry || !entry.descriptions || Object.keys(entry.descriptions).length === 0) {
            return null;
        }
        return entry;
    }

    set(key, { descriptions, groups, alarms, errors }) {
        if (!key) {
            return;
        }
        try {
            const data = this.readAll();
            data.entries[key] = {
                savedAt: Date.now(),
                descriptions,
                groups,
                alarms,
                errors,
            };
            // Keep the most recent MAX_ENTRIES
            const keys = Object.keys(data.entries)
                .sort((a, b) => data.entries[b].savedAt - data.entries[a].savedAt);
            keys.slice(MAX_ENTRIES).forEach((k) => delete data.entries[k]);

            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            const tmp = `${this.file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(data));
            fs.renameSync(tmp, this.file);
        } catch (err) {
            log.warn(`Failed to write description cache: ${err.message}`);
        }
    }

    clear() {
        try {
            fs.unlinkSync(this.file);
        } catch (err) {
            // nothing to clear
        }
    }
}
