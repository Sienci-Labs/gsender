import { useCallback, useEffect, useState } from 'react';
import { getLanguage, setLanguage, subscribeLanguage, tr } from './index';

/**
 * 界面翻译 Hook
 * 语言切换后自动触发所在组件重渲染，返回：
 * - t: 翻译函数，参数为英文原文
 * - language: 当前语言 code
 * - changeLanguage: 手动切换语言
 */
export function useTranslation() {
    const [language, setLanguageState] = useState<string>(getLanguage());

    useEffect(() => {
        // 订阅建立前语言可能已被其它组件切换，先同步一次避免状态过期
        setLanguageState(getLanguage());
        return subscribeLanguage(() => {
            setLanguageState(getLanguage());
        });
    }, []);

    const t = useCallback((value: any) => tr(value), [language]);

    return { t, language, changeLanguage: setLanguage };
}

export default useTranslation;
