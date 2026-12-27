// Stage the Node host alongside the production desktop build. Only the
// browser assets are shared. No Electron entry point or preload is shipped.
const esbuild = require('esbuild');
const fs = require('node:fs');
const { isBuiltin } = require('node:module');
const path = require('node:path');
const {
    createConfig,
    srcResolverPlugin,
    createHexFilePlugin,
} = require('../esbuild.config');
const pkg = require('../src/package.json');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist/gsender-server');
const desktop = path.join(root, 'dist/gsender');

async function build() {
    const config = createConfig(
        'production',
        path.join(root, 'src/server/index.js'),
        output,
        {
            entryNames: 'server',
            packages: 'external',
            metafile: true,
            plugins: [
                srcResolverPlugin,
                createHexFilePlugin('production', output),
            ],
        },
    );
    config.define['process.versions.electron'] = 'undefined';
    config.define['process.env.NODE_ENV'] = '"production"';
    const { metafile } = await esbuild.build(config);

    // The CLI stays unbundled and shares the same server as programmatic callers.
    const packages = new Set(['commander', 'is-electron']);
    for (const file of Object.values(metafile.outputs)) {
        for (const { path: id, external } of file.imports) {
            if (!external || isBuiltin(id)) continue;
            packages.add(
                id
                    .split('/')
                    .slice(0, id.startsWith('@') ? 2 : 1)
                    .join('/'),
            );
        }
    }
    const dependencies = {};
    for (const name of [...packages].sort()) {
        if (!pkg.dependencies[name])
            throw new Error(`Undeclared server dependency: ${name}`);
        dependencies[name] = pkg.dependencies[name];
    }
    const manifest = {
        name: 'gsender-server',
        version: pkg.version,
        private: true,
        main: 'server.js',
        scripts: { start: 'node bin/gsender' },
        dependencies,
    };
    fs.writeFileSync(
        path.join(output, 'package.json'),
        JSON.stringify(manifest, null, 2) + '\n',
    );
    fs.copyFileSync(
        path.join(root, 'yarn.lock'),
        path.join(output, 'yarn.lock'),
    );
    fs.copyFileSync(
        path.join(root, 'src/server-cli.js'),
        path.join(output, 'server-cli.js'),
    );
    fs.cpSync(path.join(root, 'bin/gsender'), path.join(output, 'bin/gsender'));
    fs.cpSync(path.join(root, 'src/server/views'), path.join(output, 'views'), {
        recursive: true,
    });
    for (const name of ['app', 'pendant', 'plugin-sdk', 'plugins']) {
        const destination = path.join(output, name);
        fs.rmSync(destination, { recursive: true, force: true });
        fs.cpSync(path.join(desktop, name), destination, { recursive: true });
    }
}

build().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
