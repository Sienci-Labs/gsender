import { ToolLink } from 'app/features/Config/components/wizards/SquaringToolWizard.tsx';
import { tr } from 'app/i18n';

export function GamepadLinkWizard() {
    return <ToolLink label={tr('Configure Gamepad')} link={'/tools/gamepad'} />;
}

export function KeyboardLinkWizard() {
    return (
        <ToolLink
            label={tr('Configure Keyboard')}
            link={'/tools/keyboard-shortcuts'}
        />
    );
}
