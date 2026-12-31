/** @jest-environment node */
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHttpHost, listen } from "../http-host";

const host = "127.0.0.1";
let server;
let dir;

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "gsender-host-"));
	fs.writeFileSync(path.join(dir, "index.js"), "export default 42;");
	const root = express();
	root.get("/health", (_req, res) => res.json({ ok: true }));
	root.get("/error", (_req, _res, next) => next(new Error("fixture")));
	server = createHttpHost(
		[
			{ type: "static", route: "/plugin-sdk", directory: dir },
			{
				type: "server",
				route: "/widget",
				server: () => (req, res) => res.send(req.url),
			},
		],
		root,
	);
});

afterEach(async () => {
	if (server.listening) await new Promise((resolve) => server.close(resolve));
	fs.rmSync(dir, { recursive: true, force: true });
});

test("static mounts strip the prefix, proxy apps retain the full URL and root is last", async () => {
	const { port } = await listen(server, { host, port: 0 });
	const get = (url) =>
		fetch(`http://${host}:${port}${url}`, {
			headers: { Accept: "application/json" },
		});
	expect(await (await get("/plugin-sdk/index.js")).text()).toBe(
		"export default 42;",
	);
	expect(await (await get("/widget/data?bar=1")).text()).toBe(
		"/widget/data?bar=1",
	);
	expect(await (await get("/health")).json()).toEqual({ ok: true });
	for (const url of ["/Widget/data", "/plugin-sdk/missing"]) {
		const response = await get(url);
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: "Not found" });
	}
});

test("outer host preserves HTML and XHR error handling", async () => {
	const { port } = await listen(server, { host, port: 0 });
	const url = `http://${host}:${port}`;
	const missing = await fetch(url + "/missing");
	expect(missing.status).toBe(404);
	expect(await missing.text()).toMatch(/Page Not Found/i);
	const log = jest.spyOn(console, "error").mockImplementation(() => {});
	try {
		const response = await fetch(url + "/error", {
			headers: { "X-Requested-With": "XMLHttpRequest" },
		});
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "XHR error" });
	} finally {
		log.mockRestore();
	}
});

test("a second host never invokes the first host's readiness listener", async () => {
	const first = createHttpHost([], express());
	const ready = jest.fn();
	first.on("listening", ready);
	const { port } = await listen(first, { host, port: 0 });
	await new Promise((resolve) => first.close(resolve));
	await listen(server, { host, port });
	expect(ready).toHaveBeenCalledTimes(1);
});
