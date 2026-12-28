import isElectron from 'is-electron';

type CopyResult = { success: boolean; error?: string };

// navigator.clipboard only exists in secure contexts, so it is missing when
// the app is served over plain http from a LAN address (remote mode).
function copyWithTextarea(text: string): boolean {
    const previousFocus = document.activeElement as HTMLElement | null;
    // Stay inside an open dialog, whose focus trap would steal the selection.
    const parent =
        previousFocus?.closest('[role="dialog"], [role="alertdialog"]') ??
        document.body;

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    // index.css disables selection on every element.
    textarea.style.setProperty('-webkit-user-select', 'text');
    textarea.style.setProperty('user-select', 'text');

    try {
        parent.appendChild(textarea);
        textarea.focus({ preventScroll: true });
        textarea.select();
        return document.execCommand('copy');
    } finally {
        textarea.remove();
        previousFocus?.focus?.({ preventScroll: true });
    }
}

export async function copyToClipboard(text: string): Promise<CopyResult> {
    if (isElectron()) {
        try {
            // @ts-expect-error
            const result = await window.ipcRenderer.invoke(
                'copy-to-clipboard',
                text,
            );

            return { success: result.success, error: result.error };
        } catch (error) {
            // The pendant windows don't register this handler, so carry on
            // with the browser methods.
            console.warn('Clipboard IPC unavailable:', error);
        }
    }

    try {
        await navigator.clipboard.writeText(text);
        return { success: true };
    } catch {
        // Missing or refused, try the fallback below.
    }

    try {
        if (copyWithTextarea(text)) {
            return { success: true };
        }
        console.error('Failed to copy to clipboard: copy command was refused');
    } catch (error) {
        console.error('Failed to copy to clipboard:', error);
    }

    return { success: false, error: 'Failed to copy to clipboard' };
}
