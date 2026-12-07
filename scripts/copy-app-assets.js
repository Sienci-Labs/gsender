/*
 * Copies the app's static files (favicon, images, assets such as the splash
 * screen) into the production build after `vite build`, which empties
 * dist/gsender/app first. Runs as postvite:build.
 *
 * This replaces a `bash -c "cp ..."` step: on Windows, npm runs scripts through
 * cmd.exe, where `bash` can be the WSL launcher, which exits 0 without copying
 * anything when no distro is installed. Missing sources fail the build.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src/app');
const destDir = path.join(root, 'dist/gsender/app');

const ASSETS = ['favicon.ico', 'images', 'assets'];

const missing = ASSETS.filter(
    (asset) => !fs.existsSync(path.join(srcDir, asset)),
);
if (missing.length > 0) {
    console.error(`copy-app-assets: missing in src/app: ${missing.join(', ')}`);
    process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
for (const asset of ASSETS) {
    fs.cpSync(path.join(srcDir, asset), path.join(destDir, asset), {
        recursive: true,
    });
}
console.log(`copy-app-assets: copied ${ASSETS.join(', ')} to dist/gsender/app`);
