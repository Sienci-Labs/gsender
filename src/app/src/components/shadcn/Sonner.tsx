import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';
import { useTranslation } from 'app/i18n/useTranslation';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
    const { theme = 'system' } = useTheme();
    const { t } = useTranslation();

    return (
        <Sonner
            theme={theme as ToasterProps['theme']}
            className="toaster group"
            containerAriaLabel={t('Notifications')}
            toastOptions={{
                closeButtonAriaLabel: t('Close toast'),
                classNames: {
                    toast: 'group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
                    details: 'group-[.toast]:text-muted-foreground',
                    actionButton:
                        'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
                    cancelButton:
                        'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
                },
            }}
            {...props}
        />
    );
};

export { Toaster };
