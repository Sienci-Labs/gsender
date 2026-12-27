// Run against the built artifact in a temporary directory. A module missing
// from the production manifest must not resolve from the checkout.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

async function verify(dir) {
    const { startServer } = require(dir);
    let port = 0;
    for (let run = 0; run < 2; run++) {
        const { info, close } = await startServer({ port });
        const url = `http://127.0.0.1:${info.port}`;
        const socket = io(url, { autoConnect: false, reconnection: false });
        try {
            assert.equal(info.address, '127.0.0.1');
            if (port) assert.equal(info.port, port);
            port = info.port;
            const startup = once(socket, 'startup', {
                signal: AbortSignal.timeout(10000),
            });
            socket.connect();
            await startup;
            for (const route of [
                '/',
                '/pendant/',
                '/plugins/basic-cam/',
                '/plugin-sdk/index.js',
                '/plugin-sdk/react.js',
                '/plugin-sdk/viewer.js',
            ]) {
                const response = await fetch(url + route);
                assert.equal(response.status, 200, route);
                const body = await response.text();
                assert.match(
                    body,
                    route.endsWith('.js') ? /\bexport\b/ : /<html/i,
                    route,
                );
                if (route === '/plugins/basic-cam/')
                    assert.match(body, /\/plugin-sdk\/react.js/);
            }
        } finally {
            socket.disconnect();
            await close();
        }
        console.log(
            `Run ${run + 1} served assets and Socket.IO and closed port ${port}`,
        );
    }
}

function stage() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gsender-stage-'));
    try {
        const dir = path.join(temp, 'server');
        fs.cpSync(path.resolve(__dirname, '../dist/gsender-server'), dir, {
            recursive: true,
            filter: (file) => path.basename(file) !== 'node_modules',
        });
        execFileSync(
            'yarn',
            [
                'install',
                '--production',
                '--frozen-lockfile',
                '--non-interactive',
            ],
            {
                cwd: dir,
                stdio: 'inherit',
                shell: process.platform === 'win32',
            },
        );
        for (const name of [
            'electron',
            'electron-log',
            'vite',
            'webappengine',
        ]) {
            assert.equal(
                fs.existsSync(path.join(dir, 'node_modules', name)),
                false,
                name,
            );
        }
        execFileSync(process.execPath, [__filename, dir], {
            cwd: temp,
            stdio: 'inherit',
            timeout: 30000,
            env: {
                PATH: process.env.PATH,
                HOME: temp,
                USERPROFILE: temp,
                GSENDER_USER_DATA: temp,
                GSENDER_LOG_DIR: temp,
            },
        });
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
}

if (process.argv[2]) {
    verify(process.argv[2]).catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
} else {
    stage();
}
