import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { trDate } from 'app/i18n';

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function formatDate(input: string | number | Date): string {
    return trDate(input);
}

export function absoluteUrl(path: string) {
    //return `${process.env.NEXT_PUBLIC_APP_URL}${path}`;
    return '';
}

export function isIPv4(ip: string): boolean {
    if (typeof ip !== 'string') return false;

    const ipv4Regex =
        /^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    return ipv4Regex.test(ip);
}
