/** @jest-environment node */
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { io } from "socket.io-client";

// The global Jest mapper redirects config/settings to the renderer stub.
jest.mock("../config/settings", () =>
	jest.requireActual("../config/settings.js"),
);
jest.mock("../lib/Firmware/Flashing/firmwareflashing", () => ({}));
jest.mock("../services/remoteFileReceive/advertiser", () => ({
	publish: jest.fn(),
	unpublish: jest.fn(),
}));
jest.mock("../lib/SerialConnection", () => jest.fn());
jest.mock("serialport", () => ({
	SerialPort: { list: jest.fn(async () => []) },
}));
jest.mock("usb", () => ({}));

const home = fs.mkdtempSync(path.join(os.tmpdir(), "gsender-lifecycle-"));
jest.spyOn(os, "homedir").mockReturnValue(home);
process.env.NODE_ENV = "production";
process.env.GSENDER_USER_DATA = home;
process.env.GSENDER_LOG_DIR = home;
process.env.GSENDER_LOG_LEVEL = "error";
process.env.GSENDER_APP_PATH = fs.mkdtempSync(path.join(home, "ui-"));
process.env.GSENDER_PLUGIN_SDK_DIR = process.env.GSENDER_APP_PATH;
fs.writeFileSync(
	path.join(process.env.GSENDER_APP_PATH, "index.html"),
	"fixture",
);
const { startServer, createServer } = require("../index");
const cnc = require("../services/cncengine").default;
const config = require("../services/configstore").default;
const receiver = require("../services/remoteFileReceive").default;
const advertiser = require("../services/remoteFileReceive/advertiser");
const vite = require("../vite-server");
const host = "127.0.0.1";
const clients = [];
let current;
let options;

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(home, "run-"));
	options = {
		configFile: path.join(dir, "config"),
		jobFile: path.join(dir, "jobs"),
		errorFile: path.join(dir, "errors"),
	};
});

afterEach(async () => {
	for (const client of clients.splice(0)) client.disconnect();
	await current?.close();
	current = null;
	jest.clearAllMocks();
});

afterAll(() => {
	os.homedir.mockRestore();
	fs.rmSync(home, { recursive: true, force: true });
});

async function start(extra) {
	current = await startServer({ ...options, ...extra });
	return `http://${current.info.address}:${current.info.port}`;
}

test("waits for route setup and rejects concurrent starts and starts during shutdown", async () => {
	const init = vite.viteServer;
	let resume;
	const gate = new Promise((resolve) => {
		resume = resolve;
	});
	const setup = jest
		.spyOn(vite, "viteServer")
		.mockImplementationOnce(async (...args) => {
			await gate;
			return init(...args);
		});
	const ready = jest.fn();
	const pending = start().then((url) => {
		ready();
		return url;
	});
	await expect(startServer(options)).rejects.toMatchObject({
		code: "EALREADY",
	});
	expect(setup).toHaveBeenCalled();
	expect(ready).not.toHaveBeenCalled();
	resume();
	const url = await pending;
	const index = await fetch(url);
	expect(index.headers.get("cache-control")).toBe("no-cache");
	expect(await index.text()).toBe("fixture");
	expect((await fetch(url + "/api/controllers")).status).toBe(200);
	expect(await (await fetch(url + "/deep/link")).text()).toBe("fixture");
	expect(current.info).toMatchObject({ address: host, configRestored: false });
	const closing = current.close();
	expect(current.close()).toBe(closing);
	await expect(startServer(options)).rejects.toMatchObject({
		code: "EALREADY",
	});
	await closing;
});

test("two sequential callback starts each report readiness once and reuse the port", async () => {
	const callbacks = [jest.fn(), jest.fn()];
	for (const cb of callbacks) {
		await createServer(options, cb);
		const [err, info, close] = cb.mock.calls[0];
		expect(err).toBeNull();
		current = { info, close };
		await close();
		options.port = info.port;
	}
	for (const cb of callbacks) expect(cb).toHaveBeenCalledTimes(1);
});

test("failed binds preserve recovery metadata and permit a fresh attempt", async () => {
	const blocker = http.createServer().listen(0, host);
	await once(blocker, "listening");
	const port = blocker.address().port;
	const engine = jest.spyOn(cnc, "start");
	try {
		fs.writeFileSync(
			options.configFile,
			JSON.stringify({
				remoteSettings: { headlessStatus: true, ip: host, port },
			}),
		);
		const cb = jest.fn();
		await createServer(options, cb);
		expect(cb).toHaveBeenCalledTimes(1);
		expect(cb).toHaveBeenCalledWith(
			expect.objectContaining({ code: "EADDRINUSE" }),
			{ bindingErr: true },
		);
		expect(config.get("remoteSettings")).toMatchObject({
			error: true,
			headlessStatus: false,
		});
		jest
			.spyOn(http.Server.prototype, "listen")
			.mockImplementationOnce(function () {
				this.emit(
					"error",
					Object.assign(new Error(), { code: "EADDRNOTAVAIL" }),
				);
				return this;
			});
		await expect(startServer(options)).rejects.toMatchObject({
			code: "EADDRNOTAVAIL",
			errData: { bindingErr: true },
		});
		expect(engine).not.toHaveBeenCalled();
	} finally {
		await new Promise((resolve) => blocker.close(resolve));
	}
	await start({ port });
	expect(engine).toHaveBeenCalledTimes(1);
});

test("a failure after binding releases the HTTP listener", async () => {
	let port;
	jest.spyOn(cnc, "start").mockImplementationOnce((server) => {
		port = server.address().port;
		throw new Error("injected failure");
	});
	await expect(startServer(options)).rejects.toThrow("injected failure");
	await start({ port });
	expect(current.info.port).toBe(port);
});

test("real polling and websocket clients receive one startup and heartbeat per connection", async () => {
	const url = await start();
	for (const transport of ["polling", "websocket"]) {
		const client = io(url, {
			autoConnect: false,
			transports: [transport],
			reconnection: false,
		});
		clients.push(client);
		const startups = jest.fn();
		client.on("startup", startups);
		for (let attempt = 1; attempt <= 2; attempt++) {
			const startup = once(client, "startup");
			client.connect();
			await startup;
			const pong = once(client, "hPong");
			client.emit("hPing");
			await pong;
			expect(startups).toHaveBeenCalledTimes(attempt);
			if (attempt === 1) client.disconnect();
		}
	}
	const disconnected = clients.map((client) => once(client, "disconnect"));
	await current.close();
	await Promise.all(disconnected);
});

test("proxy rewrites exactly once, forwarding the original query and body", async () => {
	const upstream = http
		.createServer((req, res) => {
			let body = "";
			req.on("data", (data) => {
				body += data;
			});
			req.on("end", () => res.end(req.url + " " + body));
		})
		.listen(0, host);
	await once(upstream, "listening");
	try {
		const mount = {
			route: "/widget",
			target: `http://${host}:${upstream.address().port}/base`,
		};
		const url = await start({
			mountPoints: [mount, mount, { route: "/", target: home }],
		});
		expect(
			current.info.mountPoints.filter((m) => m.route === "/widget"),
		).toHaveLength(1);
		const redirect = await fetch(url + "/widget?q=3", { redirect: "manual" });
		expect(redirect.status).toBe(301);
		expect(redirect.headers.get("location")).toBe("/widget/?q=3");
		const response = await fetch(url + "/widget/nested/x?q=3", {
			method: "POST",
			body: "test",
		});
		expect(await response.text()).toBe("/base/nested/x?q=3 test");
	} finally {
		await new Promise((resolve) => upstream.close(resolve));
	}
});

test("shutdown frees the receiver and preserves its enabled preference", async () => {
	await start();
	receiver.start(0);
	const server = receiver.server;
	await once(server, "listening");
	await current.close();
	expect(server.listening).toBe(false);
	expect(advertiser.unpublish).toHaveBeenCalledTimes(1);
	expect(config.get("remoteFileReceive.enabled")).toBe(true);
	await start();
	expect(receiver.isRunning()).toBe(true);
	await receiver.stop();
	expect(config.get("remoteFileReceive.enabled")).toBe(false);
});

test("route failures unwind directory watches and a retry gets fresh settings", async () => {
	const monitor = require("../services/monitor").default;
	const stop = jest.spyOn(monitor, "stop");
	jest
		.spyOn(vite, "viteServer")
		.mockRejectedValueOnce(new Error("route setup failed"));
	await expect(
		startServer({ ...options, watchDirectory: home, kiosk: true }),
	).rejects.toThrow("route setup failed");
	expect(stop).toHaveBeenCalledTimes(1);
	await start();
	expect(require("../config/settings").default.kiosk).toBeFalsy();
});

test("development ignores the remote override and disposes its plugin watcher", async () => {
	const plugins = require("../services/pluginregistry").default;
	const unwatch = jest.fn();
	const notify = jest.spyOn(cnc, "emit");
	jest.spyOn(plugins, "watchPlugins").mockReturnValueOnce(unwatch);
	jest.spyOn(vite, "viteServer").mockResolvedValueOnce();
	fs.writeFileSync(
		options.configFile,
		JSON.stringify({
			remoteSettings: { headlessStatus: true, ip: "192.0.2.1", port: 8000 },
		}),
	);
	process.env.NODE_ENV = "development";
	try {
		await start();
		expect(current.info.address).toBe(host);
		const change = { dir: home, filename: "index.js" };
		plugins.watchPlugins.mock.calls[0][0](change);
		expect(notify).toHaveBeenCalledWith("plugins:changed", change);
		await current.close();
		expect(unwatch).toHaveBeenCalledTimes(1);
	} finally {
		process.env.NODE_ENV = "production";
	}
});

test("a busy or unknown controller blocks shutdown until both job and machine are idle", async () => {
	const Engine = require("../services/cncengine/CNCEngine").default;
	const capture = jest.spyOn(Engine.prototype, "start");
	const store = require("../store").default;
	const url = await start();
	const engine = capture.mock.contexts[0];
	const controller = { close: jest.fn(), destroy: jest.fn() };
	const shutdown = jest.fn();
	engine.connection = { controller, options: { port: "fixture" }, shutdown };
	store.set("controllers.fixture", controller);
	try {
		await expect(current.close()).rejects.toMatchObject({ code: "EBUSY" });
		controller.runner = { isIdle: () => true };
		controller.workflow = { isIdle: () => false };
		await expect(current.close()).rejects.toMatchObject({ code: "EBUSY" });
		controller.workflow.isIdle = () => true;
		controller.runner.isIdle = () => false;
		await expect(current.close()).rejects.toMatchObject({ code: "EBUSY" });
		expect((await fetch(url)).status).toBe(200);
		expect(shutdown).not.toHaveBeenCalled();
	} finally {
		controller.runner = controller.workflow = { isIdle: () => true };
		await current.close();
	}
	expect(store.get("controllers.fixture")).toBeUndefined();
	expect(controller.close).toHaveBeenCalledTimes(1);
	expect(controller.destroy).toHaveBeenCalledTimes(1);
	expect(shutdown).toHaveBeenCalledTimes(1);
});

test.each([false, true])(
	"closing during open detaches serial events (detecting=%s)",
	async (detecting) => {
		const { EventEmitter } = require("node:events");
		const Serial = require("../lib/SerialConnection");
		const serial = Object.assign(new EventEmitter(), {
			isOpen: false,
			writeImmediate: jest.fn(),
			shutdown: jest.fn(),
			open: (callback) => serial.emit("opening", callback),
		});
		Serial.mockImplementationOnce(() => serial);
		const url = await start();
		const client = io(url, { transports: ["websocket"], reconnection: false });
		clients.push(client);
		await once(client, "startup");
		const opening = once(serial, "opening");
		client.emit("open", "fixture", { baudrate: 115200 }, () => {});
		const [complete] = await opening;
		if (detecting) {
			serial.isOpen = true;
			complete();
			client.disconnect();
		}
		await current.close();
		expect(serial.shutdown).toHaveBeenCalledTimes(1);
		expect(serial.listenerCount("data")).toBe(0);
		await start({ port: current.info.port });
		if (!detecting) complete();
		serial.emit("data", "Grbl 1.1h");
		serial.emit("close");
		expect(serial.writeImmediate).not.toHaveBeenCalled();
	},
);

test("an uploaded file reaches connected clients and never carries into the next session", async () => {
	const connect = async (url) => {
		const client = io(url, { transports: ["websocket"], reconnection: false });
		clients.push(client);
		await once(client, "startup");
		return client;
	};
	const url = await start();
	const first = await connect(url);
	const sample = "(No motion)\n";
	const body = new FormData();
	body.append("gcode", new Blob([sample]), "fixture.nc");
	const loaded = once(first, "file:load");
	const upload = await fetch(url + "/api/file", { method: "POST", body });
	expect(upload.status).toBe(200);
	const [content, , name] = await loaded;
	expect(content).toBe(sample);
	expect(name).toBe("fixture.nc");
	await current.close();

	const second = await connect(await start({ port: current.info.port }));
	const state = once(second, "file:fetch");
	second.emit("file:fetch");
	await expect(state).resolves.toEqual([null, null]);
});
