import gsenderPlugin from '@sienci/gsender-plugin-sdk/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [react(), tailwindcss(), gsenderPlugin()],
    base: './',
    build: {
        outDir: 'ui',
        emptyOutDir: true,
        // The SDK plugin handles both React and SDK externals. Vite merges
        // an explicit list here with its predicate, bundling a second React.
    },
});
