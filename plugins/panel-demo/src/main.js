import { panel } from '@sienci/gsender-plugin-sdk';

import './style.css';

const output = document.getElementById('output');
const boundsOutput = document.getElementById('bounds');
const widthInput = document.getElementById('width-input');
const heightInput = document.getElementById('height-input');

const show = (value) => {
    output.textContent =
        value === undefined ? 'ok' : JSON.stringify(value, null, 2);
};

const parseHeight = (raw) => {
    const value = raw.trim();
    if (!value) {
        return undefined;
    }
    return value === 'full' ? 'full' : Number(value);
};

const actions = {
    compact: () => panel.setSize({ width: 220, height: 200 }),
    wide: () => panel.setSize({ width: 600 }),
    'full-height': () => panel.setSize({ height: 'full' }),
    maximize: () => panel.maximize(),
    reset: () => panel.resetSize(),
    close: () => panel.close(),
    custom: () => {
        const width = widthInput.value.trim();
        return panel.setSize({
            width: width ? Number(width) : undefined,
            height: parseHeight(heightInput.value),
        });
    },
};

document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async () => {
        try {
            show(await actions[button.dataset.action]());
        } catch (err) {
            output.textContent = `Error: ${err instanceof Error ? err.message : String(err)}`;
        }
    });
});

panel.onBoundsChange((bounds) => {
    boundsOutput.textContent = JSON.stringify(bounds, null, 2);
});
