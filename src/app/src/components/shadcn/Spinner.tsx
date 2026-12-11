import { LoaderIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import { tr } from 'app/i18n';

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
    return (
        <LoaderIcon
            role="status"
            aria-label={tr('Loading')}
            className={cn('size-4 animate-spin', className)}
            {...props}
        />
    );
}

export { Spinner };
