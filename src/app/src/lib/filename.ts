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

/**
 * 文件名 / 路径解码公共工具
 *
 * 统一处理操作系统与后端之间编码不一致导致的文件名 mojibake：
 * - 正常 UTF-8 文件名被按 Windows-1252 / latin1 解释（如 “测试” 变成 “æµ‹è¯•”）
 * - GBK / Big5 文件名被按 latin1 解释（如 “测试” 变成 “²âÊÔ”）
 *
 * 所有需要展示文件名的位置（最近加工、加工任务历史、报警与错误列表、
 * 文件信息面板、SD 卡文件列表等）必须复用本模块，禁止各自重复实现。
 */

/** 疑似 mojibake 的高位字符特征（含 Windows-1252 专有区字符） */
const MOJIBAKE_PATTERN =
    /[\u0080-\u00FF\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/;

/** 连续的高位字节片段，用于在混杂文本中定位乱码片段 */
const HIGH_BYTE_RUN =
    /[\u0080-\u00FF\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]{2,}/g;

/** 正常的中日韩字符区间 */
const CJK_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/**
 * Windows-1252 专有区反向映射：0x80-0x9F 段解码后是 U+20xx 等字符，
 * 直接用 charCodeAt & 0xff 会压成错误字节，导致这类 UTF-8 乱码无法还原。
 */
const CP1252_REVERSE: Record<number, number> = {
    0x20ac: 0x80,
    0x201a: 0x82,
    0x0192: 0x83,
    0x201e: 0x84,
    0x2026: 0x85,
    0x2020: 0x86,
    0x2021: 0x87,
    0x02c6: 0x88,
    0x2030: 0x89,
    0x0160: 0x8a,
    0x2039: 0x8b,
    0x0152: 0x8c,
    0x017d: 0x8e,
    0x2018: 0x91,
    0x2019: 0x92,
    0x201c: 0x93,
    0x201d: 0x94,
    0x2022: 0x95,
    0x2013: 0x96,
    0x2014: 0x97,
    0x02dc: 0x98,
    0x2122: 0x99,
    0x0161: 0x9a,
    0x203a: 0x9b,
    0x0153: 0x9c,
    0x017e: 0x9e,
    0x0178: 0x9f,
};

const bytesFromLatin1 = (value: string): Uint8Array =>
    Uint8Array.from(Array.from(value), (char) => {
        const code = char.charCodeAt(0);
        if (code <= 0xff) {
            return code;
        }
        const mapped = CP1252_REVERSE[code];
        return typeof mapped === 'number' ? mapped : code & 0xff;
    });

const tryDecode = (value: string, encoding: string): string | null => {
    try {
        const decoded = new TextDecoder(encoding, { fatal: true }).decode(
            bytesFromLatin1(value),
        );
        return decoded === value ? null : decoded;
    } catch {
        return null;
    }
};

const isHighByteChar = (code: number): boolean =>
    (code >= 0x80 && code <= 0xff) || typeof CP1252_REVERSE[code] === 'number';

const maxHighByteRun = (value: string): number => {
    let run = 0;
    let longest = 0;
    for (const char of value) {
        if (isHighByteChar(char.charCodeAt(0))) {
            run += 1;
            longest = Math.max(longest, run);
        } else {
            run = 0;
        }
    }
    return longest;
};

/**
 * GB18030 反查表：TextEncoder 只支持 UTF-8，无法把字符串编码回 GBK，
 * 因此用 TextDecoder('gb18030') 遍历双字节区间反推，懒加载一次后复用。
 */
let gbkEncodeMap: Map<number, number[]> | null = null;

const buildGbkMap = (): Map<number, number[]> => {
    const map = new Map<number, number[]>();
    if (typeof TextDecoder === 'undefined') {
        return map;
    }
    let decoder: TextDecoder;
    try {
        decoder = new TextDecoder('gb18030', { fatal: true });
    } catch {
        return map;
    }
    const buffer = new Uint8Array(2);
    for (let lead = 0x81; lead <= 0xfe; lead += 1) {
        for (let trail = 0x40; trail <= 0xfe; trail += 1) {
            if (trail === 0x7f) {
                continue;
            }
            buffer[0] = lead;
            buffer[1] = trail;
            let char: string;
            try {
                char = decoder.decode(buffer);
            } catch {
                continue;
            }
            if (char.length !== 1) {
                continue;
            }
            const code = char.charCodeAt(0);
            const existing = map.get(code);
            if (existing) {
                existing.push(lead, trail);
            } else {
                map.set(code, [lead, trail]);
            }
        }
    }
    return map;
};

/** 把字符串按 GB18030 编码回字节；存在无法映射的字符时返回 null */
const toGbkBytes = (value: string): Uint8Array | null => {
    if (!gbkEncodeMap) {
        gbkEncodeMap = buildGbkMap();
    }
    const bytes: number[] = [];
    for (const char of value) {
        const code = char.charCodeAt(0);
        if (code < 0x80) {
            bytes.push(code);
            continue;
        }
        const pair = gbkEncodeMap.get(code);
        if (!pair) {
            return null;
        }
        bytes.push(pair[0], pair[1]);
    }
    return Uint8Array.from(bytes);
};

/**
 * 反向还原：字符串本身已是“看似正常的汉字”，但其实是 UTF-8 字节
 * 被按 GBK / Big5 解释的结果（如 “测试” 变成 “娴嬭瘯”）。
 * 做法是编码回 GB18030 字节后按 UTF-8 严格解码，失败即判定不是乱码。
 */
const tryReverseDecode = (value: string): string | null => {
    if (!CJK_PATTERN.test(value)) {
        return null;
    }
    const bytes = toGbkBytes(value);
    if (!bytes || bytes.length === 0) {
        return null;
    }
    try {
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (decoded && decoded !== value && CJK_PATTERN.test(decoded)) {
            return decoded;
        }
    } catch {
        return null;
    }
    return null;
};

/**
 * 还原混杂文本里的一段高位字节片段：
 * 依次尝试 UTF-8 / GB18030 / Big5，只有解出中日韩字符才认为还原成功。
 */
const decodeHighByteSegment = (segment: string): string => {
    const utf8Decoded = tryDecode(segment, 'utf-8');
    if (utf8Decoded && CJK_PATTERN.test(utf8Decoded)) {
        return utf8Decoded;
    }
    for (const encoding of ['gb18030', 'big5']) {
        const decoded = tryDecode(segment, encoding);
        if (decoded && CJK_PATTERN.test(decoded)) {
            return decoded;
        }
    }
    return segment;
};

/**
 * 还原 mojibake 文本：先尝试 GBK 反向还原，再按 UTF-8 / GB18030 / Big5 解码。
 * 无法判定为乱码时原样返回，保证正常文件名不被破坏。
 */
export const decodeMojibake = (value: string): string => {
    if (!value) {
        return value;
    }

    // 0) 已是“看似正常的汉字”但实为 UTF-8 被按 GBK 解释，必须先反向还原，
    //    否则会被下面的 CJK 判断当作正常文本直接放过
    const reversed = tryReverseDecode(value);
    if (reversed) {
        return reversed;
    }

    if (!MOJIBAKE_PATTERN.test(value)) {
        return value;
    }

    // 已经包含正常中日韩字符：整串不是 mojibake，但句中可能夹着乱码文件名
    // （如“读取时发生数据流错误：²âÊÔÎÄ¼þ.nc”），只对高位字节连续片段做还原
    if (CJK_PATTERN.test(value)) {
        return value.replace(HIGH_BYTE_RUN, (segment) =>
            decodeHighByteSegment(segment),
        );
    }

    // 1) 最常见的 mojibake：UTF-8 字节被按 latin1 解释
    const utf8Decoded = tryDecode(value, 'utf-8');
    if (utf8Decoded) {
        return utf8Decoded;
    }

    // 2) GBK/Big5 字节被按 latin1 解释：仅在存在连续高位字节时尝试，
    //    避免误伤纯西文文件名
    if (maxHighByteRun(value) >= 2) {
        for (const encoding of ['gb18030', 'big5']) {
            const decoded = tryDecode(value, encoding);
            if (decoded && CJK_PATTERN.test(decoded)) {
                return decoded;
            }
        }
    }

    return value;
};

/** 解码单个文件名（不含目录部分） */
export const decodeFileName = (name?: string | null): string =>
    decodeMojibake(String(name ?? ''));

/**
 * 解码完整路径：按分隔符切段逐段解码，保留原始分隔符，
 * 避免整串解码把路径分隔符也当成 mojibake 字节。
 */
export const decodePath = (value?: string | null): string => {
    const path = String(value ?? '');
    if (!path) {
        return path;
    }
    return path
        .split(/([\\/])/)
        .map((segment) => (/^[\\/]$/.test(segment) ? segment : decodeMojibake(segment)))
        .join('');
};

/** 拆分文件名与扩展名，便于“名称 + .后缀”分行展示时保持解码一致 */
export const splitFileNameAndExtension = (
    name?: string | null,
): [string, string] => {
    const decoded = decodeFileName(name);
    const dotIndex = decoded.lastIndexOf('.');
    if (dotIndex <= 0) {
        return [decoded, ''];
    }
    return [decoded.slice(0, dotIndex), decoded.slice(dotIndex)];
};
