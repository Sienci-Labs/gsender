# Running the gSender server

The desktop and pendant shells still embed the server. To build a separate Node installation with the same HTTP and Socket.IO APIs, use Node 24 and Yarn Classic from the repository root.

```sh
yarn install --frozen-lockfile
npm run package-sync
yarn --cwd src install --production --ignore-scripts --non-interactive --frozen-lockfile
npm run build
npm run build:server
npm run test:server
```

The desktop build supplies the renderer assets, plugins and SDK. The standalone build bundles the server code and generates a production manifest from its external imports. It takes dependency ranges from `src/package.json`. The smoke test copies the result to a temporary directory, installs production dependencies, connects a client, fetches both UIs and the plugin assets, and runs a second session on the same port.

Copy `dist/gsender-server` to a writable directory on the target machine. Install dependencies there so the serial and USB bindings match its platform.

```sh
yarn install --production --frozen-lockfile
node bin/gsender -H 127.0.0.1 -p 8000
```

The plain Node CLI defaults to all interfaces on port 8000. Use the explicit loopback flag above for local use. Existing saved headless settings can override the host and port outside development. Electron and the programmatic API default to loopback and an OS-assigned port. Use `node bin/gsender --help` for configuration file, job file, watch directory and mount options.

## Embedding

Set any path overrides **before importing** the server. The host reads `GSENDER_USER_DATA`, `GSENDER_LOG_DIR`, `GSENDER_APP_PATH`, `GSENDER_PENDANT_PATH`, `GSENDER_PLUGIN_SDK_DIR` and `GSENDER_PLUGINS_DIRS` (a list separated by the platform path delimiter). The configuration, job, alarm and session files still default to the user's home directory. Use an isolated home when testing.

```js
const { startServer } = require('./dist/gsender-server');

async function check() {
    const { info, close } = await startServer();
    try {
        const response = await fetch(`http://${info.address}:${info.port}/api/controllers`);
        console.log(await response.json());
    } finally {
        await close();
    }
}
```

Readiness means the HTTP routes and CNC socket handlers are available. It says nothing about a physical machine connection. The existing callback entry point also supplies the close function as a third argument.

Only one server can run in a process. Starting another during startup, operation or shutdown rejects with `EALREADY`. Wait for `close()` before starting again. Concurrent calls share one shutdown promise. A connection with a busy or unknown controller rejects shutdown with `EBUSY` and leaves the server running. Retry when idle. The Node CLI uses this path on SIGINT and SIGTERM. Closing the server is never an emergency stop.

## Tests

Run the host and transport suites with `yarn test:unit --runInBand --detectOpenHandles src/server/__tests__`. They run on temporary profiles with fake machine transports.

The existing plugin installer suite reads built fixtures from `plugins/storage-test/ui` and `plugins/example-hello/ui`. After the desktop build has produced the SDK, prepare those fixtures before running the broader server suite.

```sh
yarn --cwd plugins/storage-test install --non-interactive
yarn --cwd plugins/storage-test build
yarn --cwd plugins/example-hello install --non-interactive
yarn --cwd plugins/example-hello build
yarn test:unit --runInBand src/server
```
