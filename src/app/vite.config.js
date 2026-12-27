import { sentryVitePlugin } from '@sentry/vite-plugin';
import react from '@vitejs/plugin-react';
import path from 'path';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import { patchCssModules } from 'vite-css-modules';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import tsconfigPaths from 'vite-tsconfig-paths';
import { createRequire } from 'module';

// The renderer's deps live in the repo-root node_modules, but bare imports
// resolve by walking up from the importing file, so src/node_modules (the
// server's production install, created by CI's `yarn --cwd src install`) is
// checked first. webappengine used to pull in i18next@8 there, which shadowed the
// root i18next for src/app/src/i18n while react-i18next still used the root
// copy, crashing production builds with "hasLoadedNamespace is not a
// function". Pin these to the root copies so the two always match.
const requireFromRoot = createRequire(
    path.resolve(__dirname, '../../package.json'),
);
const rootPackageDir = (name) =>
    path.dirname(requireFromRoot.resolve(`${name}/package.json`));
const PINNED_TO_ROOT = ['i18next', 'react-i18next'];

export default defineConfig({
    root: path.resolve(__dirname, './'), // Set root to the directory containing index.html
    base: './',
    css: {
        postcss: {
            plugins: [tailwindcss()],
        },
        preprocessorOptions: { stylus: { modules: true } },
        modules: {
            // Enable CSS Modules for all .scss files
            localsConvention: 'camelCaseOnly',
            generateScopedName: '[name]__[local]___[hash:base64:5]',
        },
        devSourcemap: true,
    },
    plugins: [
        tsconfigPaths(),
        react(),
        patchCssModules(),
        tailwindcss(),
        nodePolyfills({
            // @react-pdf/renderer (js-md5) needs Buffer in the browser bundle
            include: ['buffer', 'process'],
            globals: { Buffer: true, global: true, process: true },
        }),
        sentryVitePlugin({
            org: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
            authToken: process.env.SENTRY_AUTH_TOKEN,
        }),
    ],
    resolve: {
        alias: [
            { find: 'app', replacement: path.resolve(__dirname, './src') },
            { find: '@', replacement: path.resolve(__dirname, './src') },
            ...PINNED_TO_ROOT.map((name) => ({
                // Exact match only, so e.g. `i18next-http-backend` is untouched.
                find: new RegExp(`^${name}$`),
                replacement: rootPackageDir(name),
            })),
        ],
        dedupe: ['react', 'react-dom'],
    },
    define: {},
    server: {
        hmr: {
            overlay: false,
        },
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
            },
            '/plugins': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
            },
            // plugin SDK runtime resolved by the import map inside plugin iframes
            '/plugin-sdk': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
            },
            '/socket.io': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
                ws: true,
            },
        },
    },
    optimizeDeps: {
        // concaveman is imported only by Outline.worker. The startup dependency
        // scan doesn't follow `new Worker(new URL(...))`, so without this it is
        // discovered when the worker first loads, Vite re-optimizes mid-session,
        // and the worker's import of it fails (outline then times out).
        include: ['**/*.styl', 'buffer', '@react-pdf/renderer', 'concaveman'],
        // gviewer ships pre-bundled ESM from its own build, so it doesn't need
        // esbuild pre-bundling for perf. More importantly: when it's rebuilt
        // locally and reinstalled while the dev server is running, Vite's
        // cached optimize-deps chunk goes stale and the browser gets a 504
        // "Outdated Optimize Dep" instead of the new code. Excluding it means
        // Vite transforms it fresh on every request instead of serving it from
        // that hash-pinned cache.
        exclude: ['@sienci/gviewer', '@sienci/gviewer/viewer'],
    },
    build: {
        sourcemap: true,
        /*rollupOptions: {
            rollupOptions: {
                external: ['unenv/node/process']
            }
        }*/
    },
});
