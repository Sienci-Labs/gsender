/**
 * gSender 轻量界面多语言模块（UI i18n）
 *
 * 设计说明：
 * - 项目原有的 server/i18n + i18next 仅用于后端资源，且各语言 resource.json 只有 __L10N__ 占位，
 *   前端也没有任何切换入口。本模块提供一套独立、零依赖、可运行期切换的前端界面翻译层。
 * - 以英文原文作为 key（同时与 lib/i18n.ts 中 i18n._(英文原文) 的用法保持一致），
 *   字典中找不到时回退英文原文，因此新增文案不会因缺少翻译而报错或显示为空白。
 * - 语言状态保存在 localStorage，刷新、重启后保持；切换时通过订阅机制通知 React 组件重渲染。
 */

import { formatDistanceToNow } from 'date-fns';
import { fr as dateFr, zhCN as dateZhCN } from 'date-fns/locale';
import { enCA } from './locales/en-CA';
import { frCA } from './locales/fr-CA';
import { zhCN } from './locales/zh-CN';

export interface LanguageOption {
    code: string;
    label: string;
}

export const LANGUAGES: LanguageOption[] = [
    { code: 'en', label: 'English' },
    { code: 'zh-CN', label: '简体中文' },
    { code: 'en-CA', label: 'English (Canada)' },
    { code: 'fr-CA', label: 'Français (Canada)' },
];

export const LANGUAGE_CODES: string[] = LANGUAGES.map((l) => l.code);

export const DEFAULT_LANGUAGE = 'en';

export const LANGUAGE_STORAGE_KEY = 'gsender.interface.language';

type Listener = () => void;

// 字典集中注册。新增语言时只需在此登记 + 提供对应字典文件。
const dictionaries: Record<string, Record<string, string>> = {
    'zh-CN': zhCN,
    'en-CA': enCA,
    'fr-CA': frCA,
};

/**
 * 英文界面的显示覆盖表。
 * 英文本身是词典 key 的源语言，正常无需翻译；但为规避窄容器（如 70px 侧边导航）下
 * 法语长词溢出而专门引入的“词典专用短键”，在英文界面需要映射回原始短文本。
 */
const EN_LABEL_OVERRIDES: Record<string, string> = {
    'Nav Stats': 'Stats',
    'Nav Config': 'Config',
};

let currentLanguage: string = DEFAULT_LANGUAGE;

const listeners = new Set<Listener>();

/** 把任意语言标记归一化为受支持的 code，识别不了就回退英文 */
export function normalizeLanguage(code?: string | null): string {
    if (!code) return DEFAULT_LANGUAGE;
    // 兼容 en_ca / fr_ca 等下划线写法
    const raw = String(code).trim().toLowerCase().replace(/_/g, '-');
    if (!raw) return DEFAULT_LANGUAGE;
    // 兼容 zh-cn / zh_CN / zh-Hans 等写法
    const exact = LANGUAGE_CODES.find((c) => c.toLowerCase() === raw);
    if (exact) return exact;
    const prefix = LANGUAGE_CODES.find((c) => raw.startsWith(c.split('-')[0]));
    return prefix ?? DEFAULT_LANGUAGE;
}

export function getLanguage(): string {
    return currentLanguage;
}

export function getLanguageLabel(code: string = currentLanguage): string {
    return LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

function applyDocumentLanguage(): void {
    try {
        document.documentElement.setAttribute('lang', currentLanguage);
    } catch (e) {
        /* 非浏览器环境忽略 */
    }
}

function readStoredLanguage(): string | null {
    try {
        return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch (e) {
        return null;
    }
}

function writeStoredLanguage(code: string): void {
    try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    } catch (e) {
        /* 忽略隐私模式下的写入失败 */
    }
}

/**
 * 切换界面语言
 * @returns 实际生效的语言 code
 */
export function setLanguage(code?: string | null): string {
    const next = normalizeLanguage(code);
    if (next === currentLanguage) return currentLanguage;
    currentLanguage = next;
    writeStoredLanguage(next);
    applyDocumentLanguage();
    listeners.forEach((listener) => {
        try {
            listener();
        } catch (e) {
            /* 单个订阅者异常不影响其它订阅者 */
        }
    });
    return currentLanguage;
}

/** 订阅语言变化，返回取消订阅函数 */
export function subscribeLanguage(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** 应用启动时调用：读取持久化语言并初始化 <html lang> */
export function initLanguage(configuredLanguage?: string | null): string {
    // 覆盖安装后渲染进程的 localStorage 可能被清空（存储目录或 origin 变化），
    // 此时回退到用户配置文件里的 workspace.language，避免界面语言被重置回英文。
    const stored = readStoredLanguage();
    const source = stored || configuredLanguage || null;
    currentLanguage = normalizeLanguage(source);
    if (!stored) {
        writeStoredLanguage(currentLanguage);
    }
    applyDocumentLanguage();
    return currentLanguage;
}

/**
 * 文本规范化：固件(grblHAL)下发的设置名称/描述常带不可见字符、NBSP、
 * 多余空白或大小写差异，精确匹配会漏译，这里统一折叠后做兜底匹配。
 */
function normalizeKey(value: string): string {
    return value
        .replace(/[\u00a0\u2000-\u200b\u202f\u3000\ufeff]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

const normalizedCache: Record<string, Record<string, string>> = {};

function getNormalizedDict(lang: string): Record<string, string> {
    if (normalizedCache[lang]) return normalizedCache[lang];
    const dict = dictionaries[lang];
    const map: Record<string, string> = {};
    if (dict) {
        Object.keys(dict).forEach((k) => {
            const nk = normalizeKey(k);
            if (nk && map[nk] === undefined) map[nk] = dict[k];
        });
    }
    normalizedCache[lang] = map;
    return map;
}

export function tr(value: any): any {
    if (typeof value !== 'string' || value === '') return value;
    if (currentLanguage === DEFAULT_LANGUAGE)
        return EN_LABEL_OVERRIDES[value] ?? value;
    const dict = dictionaries[currentLanguage];
    let hit = dict ? dict[value] ?? dict[value.trim()] : undefined;
    if (hit === undefined) {
        const nk = normalizeKey(value);
        if (nk) hit = getNormalizedDict(currentLanguage)[nk];
    }
    // 词典未命中的短键回退到英文界面覆盖表：避免 en-CA 等词典只补拼写差异时，
    // 把内部键（Nav Stats / Nav Config）直接暴露出来撑破 70px 侧边导航。
    return hit ?? EN_LABEL_OVERRIDES[value] ?? value;
}

/**
 * 带参数翻译：词典中以 {name} 形式占位，传入 params 替换。
 * 未命中的 key 直接回退英文原文并做同样的占位替换。
 */
export function trf(value: any, params?: Record<string, any>): any {
    if (typeof value !== 'string' || value === '') return value;
    const translated = tr(value);
    if (!params) return translated;
    if (typeof translated !== 'string') return translated;
    return translated.replace(/\{(\w+)\}/g, (m: string, k: string) =>
        params[k] === undefined ? m : String(params[k]),
    );
}

export const t = tr;

/** 当前界面语言对应的 date-fns locale；英文返回 undefined（走默认英文格式） */
export function getDateLocale() {
    if (currentLanguage === 'zh-CN') return dateZhCN;
    if (currentLanguage === 'fr-CA') return dateFr;
    return undefined;
}

/** 当前界面语言对应的 BCP-47 区域标记，供 toLocaleDateString 等原生格式化使用 */
export function getDateLocaleTag(): string {
    const map: Record<string, string> = {
        'zh-CN': 'zh-CN',
        'fr-CA': 'fr-CA',
        'en-CA': 'en-CA',
        en: 'en-US',
    };
    return map[currentLanguage] ?? 'en-US';
}

/**
 * 相对时间（如“3 分钟前”），随界面语言变化。
 * 传入非法时间时返回空串，避免渲染出 “Invalid Date”。
 */
export function trRelativeTime(input: string | number | Date): string {
    try {
        const date = input instanceof Date ? input : new Date(input);
        if (Number.isNaN(date.getTime())) return '';
        return formatDistanceToNow(date, {
            addSuffix: true,
            locale: getDateLocale(),
        });
    } catch (e) {
        return '';
    }
}

/**
 * 翻译控制器（固件）下发的事件消息。这类消息常带动态内容（文件名等），
 * 整句无法进词典，先拆成“模板 + 参数”再翻译，未命中模板时回退原文。
 */
export function trMachineMessage(raw: any): any {
    if (typeof raw !== 'string' || raw === '') return raw;
    const direct = tr(raw);
    if (direct !== raw) return direct;

    const templates: Array<[RegExp, string]> = [
        [/^Stream error while reading (.+)$/i, 'Stream error while reading {p0}'],
        [/^Failed to open (.+)$/i, 'Failed to open {p0}'],
        [/^Job halted, check file:?\s*(.+)$/i, 'Job halted, check file: {p0}'],
    ];

    for (const [pattern, key] of templates) {
        const match = raw.match(pattern);
        if (match) {
            return trf(key, { p0: match[1] });
        }
    }

    // 控制器/固件拼好的错误句：“Error 3 on line 12 - <描述>”“Error 3 - <描述>”
    const errorOnLine = raw.match(/^Error\s+(\d+)\s+on line\s+(\d+)\s*-\s*(.+)$/i);
    if (errorOnLine) {
        return trf('Error {p0} on line {p1} - {p2}', {
            p0: errorOnLine[1],
            p1: errorOnLine[2],
            p2: tr(errorOnLine[3]),
        });
    }

    const errorWithCode = raw.match(/^Error\s+(\d+)\s*-\s*(.+)$/i);
    if (errorWithCode) {
        return trf('Error {p0} - {p1}', {
            p0: errorWithCode[1],
            p1: tr(errorWithCode[2]),
        });
    }

    // 固件回传的等待控制字符超时（尾部字符集由固件决定）
    const controlCharTimeout = raw.match(
        /^Timeout waiting for control characters:?\s*(.*)$/i,
    );
    if (controlCharTimeout) {
        return controlCharTimeout[1]
            ? trf('Timeout waiting for control characters: {p0}', {
                  p0: controlCharTimeout[1],
              })
            : tr('Timeout waiting for control characters');
    }

    return raw;
}

/** 按当前界面语言格式化日期，默认“2026年12月3日 / December 3, 2026”风格 */
export function trDate(
    input: string | number | Date,
    options?: Intl.DateTimeFormatOptions,
): string {
    const date = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(getDateLocaleTag(), {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        ...options,
    });
}
