/*
 * Copyright (C) 2021 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */

import bcrypt from "bcryptjs";
import chalk from "chalk";
import dns from "dns";
import ensureArray from "ensure-array";
import expandTilde from "expand-tilde";
import express from "express";
import fs from "fs";
import httpProxy from "http-proxy";
import escapeRegExp from "lodash/escapeRegExp";
import get from "lodash/get";
import isEqual from "lodash/isEqual";
import set from "lodash/set";
import size from "lodash/size";
import trimEnd from "lodash/trimEnd";
import uniqWith from "lodash/uniqWith";
import os from "os";
import path from "path";
import url from "url";
import createApp from "./app";
import { createHttpHost, listen } from "./http-host";
import settings from "./config/settings";
import { ensureString } from "./lib/ensure-type";
import logger, { getLevel, setLevel } from "./lib/logger";
import { closeUsbBridgeClient } from "./lib/ports/UsbBridgeClient";
import urljoin from "./lib/urljoin";
import cncengine from "./services/cncengine";
import config, { validateAndRepairConfigFile } from "./services/configstore";
import errorConfig from "./services/configstore/alarmStore";
import jobConfig from "./services/configstore/jobStore";
import preferencesStore from "./services/configstore/preferencesStore";
import monitor from "./services/monitor";
import pluginRegistry from "./services/pluginregistry";
import remoteFileReceive from "./services/remoteFileReceive";

const log = logger("init");

// The configuration stores and CNC engine are process singletons. Claim
// them before the first await and release them only after shutdown finishes.
let active = false;

export async function startServer(options = {}) {
	if (active) {
		throw Object.assign(new Error("Server already active"), {
			code: "EALREADY",
		});
	}
	active = true;
	const cleanup = [];
	const defer = (dispose) => cleanup.push(dispose);
	const dispose = async () => {
		const failures = [];
		for (const release of cleanup.reverse()) {
			try {
				await release();
			} catch (error) {
				failures.push(error);
			}
		}
		active = false;
		if (failures.length) {
			throw new AggregateError(failures, "Server shutdown failed");
		}
	};

	let closing;
	const close = () => {
		if (closing) return closing;
		if (cncengine.isBusy()) {
			return Promise.reject(
				Object.assign(new Error("Machine is busy"), { code: "EBUSY" }),
			);
		}
		closing = dispose();
		return closing;
	};

	try {
		const info = await initialize(options, defer);
		return { info, close };
	} catch (error) {
		await dispose().catch((cleanupError) => log.error(cleanupError));
		throw error;
	}
}

// Preserve the callback API for existing embedders.
export function createServer(options, callback) {
	if (!callback) return startServer(options);
	return startServer(options).then(
		({ info, close }) => callback(null, info, close),
		(error) => callback(error, error.errData || {}),
	);
}

async function initialize(options, defer) {
	const previous = Object.fromEntries(
		[
			"verbosity",
			"rcfile",
			"secret",
			"accessTokenLifetime",
			"allowRemoteAccess",
			"kiosk",
		].map((key) => [key, settings[key]]),
	);
	const level = getLevel();
	defer(() => {
		Object.assign(settings, previous);
		setLevel(level);
	});

	{
		// verbosity
		const verbosity = options.verbosity;

		// https://github.com/winstonjs/winston#logging-levels
		if (verbosity === 1) {
			set(settings, "verbosity", verbosity);
			setLevel("verbose");
		}
		if (verbosity === 2) {
			set(settings, "verbosity", verbosity);
			setLevel("debug");
		}
		if (verbosity === 3) {
			set(settings, "verbosity", verbosity);
			setLevel("silly");
		}
	}

	const rcfile = path.resolve(options.configFile || settings.rcfile);
	const errorFile = path.resolve(options.errorFile || settings.errorFile);
	const jobFile = path.resolve(options.jobFile || settings.jobFile);

	// Safeguard: if the config file is corrupted (unparseable), back it up and
	// reset it to defaults before loading so startup can't crash on bad JSON.
	const configRecovery = validateAndRepairConfigFile(rcfile);

	// configstore service
	log.info(
		`Loading configuration from ${chalk.yellow(JSON.stringify(rcfile))}`,
	);

	defer(() => errorConfig.close());
	errorConfig.load(rcfile, errorFile);
	defer(() => jobConfig.close());
	jobConfig.load(rcfile, jobFile);
	fs.mkdirSync(settings.userDataDir, { recursive: true });
	preferencesStore.load(settings.userDataDir);
	defer(() => preferencesStore.flushPending());
	config.load(rcfile);
	pluginRegistry.invalidatePluginCache();

	// rcfile
	settings.rcfile = rcfile;
	// secret
	if (!config.get("secret")) {
		// generate a secret key
		const secret = bcrypt.genSaltSync(); // TODO: use a strong secret
		config.set("secret", secret);
	}

	settings.secret = config.get("secret", settings.secret);

	{
		// watchDirectory
		const watchDirectory =
			options.watchDirectory || config.get("watchDirectory");

		if (watchDirectory) {
			if (fs.existsSync(watchDirectory)) {
				log.info(
					`Watching ${chalk.yellow(JSON.stringify(watchDirectory))} for file changes`,
				);

				// monitor service
				monitor.start({ watchDirectory });
				defer(() => monitor.stop());
			} else {
				log.error(
					`The directory ${chalk.yellow(JSON.stringify(watchDirectory))} does not exist.`,
				);
			}
		}
	}

	{
		// accessTokenLifetime
		const accessTokenLifetime =
			options.accessTokenLifetime || config.get("accessTokenLifetime");

		if (accessTokenLifetime) {
			set(settings, "accessTokenLifetime", accessTokenLifetime);
		}
	}

	{
		// allowRemoteAccess
		const allowRemoteAccess =
			options.allowRemoteAccess || config.get("allowRemoteAccess", false);

		if (allowRemoteAccess) {
			if (size(config.get("users")) === 0) {
				log.warn(
					"You've enabled remote access to the server. It's recommended to create an user account to protect against malicious attacks.",
				);
			}

			set(settings, "allowRemoteAccess", allowRemoteAccess);
		}
	}

	{
		// kiosk mode
		const kiosk = options.kiosk || config.get("kiosk", false);

		if (kiosk) {
			set(settings, "kiosk", kiosk);
		}
	}

	let { backlog = 511, port = 0, host = "127.0.0.1" } = options;

	const isInDevelopmentMode = process.env.NODE_ENV === "development";

	// If headless setting is ON, change to correct port and IP
	const remoteSettings = config.get("remoteSettings", {});
	// Don't do this if: disabled, default IP, dev mode
	const setPort = get(remoteSettings, "port", null);
	const setIP = get(remoteSettings, "ip", null);

	if (
		remoteSettings.headlessStatus &&
		!isInDevelopmentMode &&
		setIP &&
		setPort &&
		setIP !== "0.0.0.0" &&
		remoteSettings.ip.length > 0
	) {
		port = setPort;
		host = setIP;
	}

	// Serve the plugin SDK's built runtime so the import map in a plugin's
	// index.html can resolve the bare @sienci/gsender-plugin-sdk specifiers
	const pluginSdkMountPoints = [];
	if (settings.pluginSdkDir && fs.existsSync(settings.pluginSdkDir)) {
		pluginSdkMountPoints.push({
			route: settings.pluginSdkRoute,
			target: settings.pluginSdkDir,
		});
	} else {
		log.warn(
			`Plugin SDK runtime not found at ${chalk.yellow(JSON.stringify(settings.pluginSdkDir))}; plugins importing the SDK will fail to load. Build packages/plugin-sdk first.`,
		);
	}

	const mountPoints = uniqWith(
		[
			...ensureArray(options.mountPoints),
			...ensureArray(config.get("mountPoints")),
			...pluginRegistry.getMountPointsFromPlugins(),
			...pluginSdkMountPoints,
		],
		isEqual,
	).filter((mount) => {
		if (!mount?.route || mount.route === "/") {
			log.error(
				`Must specify a valid route path ${JSON.stringify(mount?.route)}.`,
			);
			return false;
		}

		return true;
	});
	const routes = [];

	mountPoints.forEach((mount) => {
		if (ensureString(mount.target).match(/^(http|https):\/\//i)) {
			log.info(
				`Starting a proxy server to proxy all requests starting with ${chalk.yellow(mount.route)} to ${chalk.yellow(mount.target)}`,
			);

			routes.push({
				type: "server",
				route: mount.route,
				server: (options) => {
					const { route = "/" } = { ...options };
					const routeWithoutTrailingSlash = trimEnd(route, "/");
					const target = mount.target;
					const targetPathname = url.parse(target).pathname;
					const proxyPathPattern = new RegExp(
						"^" +
							escapeRegExp(urljoin(targetPathname, routeWithoutTrailingSlash)),
						"i",
					);

					log.debug(`> route=${chalk.yellow(route)}`);
					log.debug(
						`> routeWithoutTrailingSlash=${chalk.yellow(routeWithoutTrailingSlash)}`,
					);
					log.debug(`> target=${chalk.yellow(target)}`);
					log.debug(`> targetPathname=${chalk.yellow(targetPathname)}`);
					log.debug(
						`> proxyPathPattern=RegExp(${chalk.yellow(proxyPathPattern)})`,
					);

					const proxy = httpProxy.createProxyServer({
						// Change the origin of the host header to the target URL
						changeOrigin: true,

						// Do not verify the SSL certificate for self-signed certs
						//secure: false,

						target: target,
					});

					proxy.on("proxyReq", (proxyReq, req, res, options) => {
						const originalPath = proxyReq.path || "";
						proxyReq.path = originalPath
							.replace(proxyPathPattern, targetPathname)
							.replace("//", "/");

						log.debug(
							`proxy.on('proxyReq'): modifiedPath=${chalk.yellow(proxyReq.path)}, originalPath=${chalk.yellow(originalPath)}`,
						);
					});

					proxy.on("proxyRes", (proxyRes, req, res) => {
						log.debug(
							`proxy.on('proxyRes'): headers=${JSON.stringify(proxyRes.headers, true, 2)}`,
						);
					});

					const app = express();

					// Matched routes:
					//   /widget/
					//   /widget/v1/
					app.all(urljoin(routeWithoutTrailingSlash, "*"), (req, res, next) => {
						const url = req.url;
						log.debug(`proxy.web(): url=${chalk.yellow(url)}`);
						proxy.web(req, res, next);
					});

					// Matched routes:
					//   /widget
					app.all(routeWithoutTrailingSlash, (req, res, next) => {
						const url = req.url;
						// Redirect URL with a trailing slash
						if (
							url.indexOf(routeWithoutTrailingSlash) === 0 &&
							url.indexOf(routeWithoutTrailingSlash + "/") < 0
						) {
							const redirectUrl =
								routeWithoutTrailingSlash +
								"/" +
								url.slice(routeWithoutTrailingSlash.length);
							log.debug(
								`redirect: url=${chalk.yellow(url)}, redirectUrl=${chalk.yellow(redirectUrl)}`,
							);
							res.redirect(301, redirectUrl);
							return;
						}

						next();
					});

					return app;
				},
			});
		} else {
			// expandTilde('~') => '/Users/<userhome>'
			const directory = expandTilde(ensureString(mount.target)).trim();

			log.info(
				`Mounting a directory ${chalk.yellow(JSON.stringify(directory))} to serve requests starting with ${chalk.yellow(mount.route)}`,
			);

			if (!directory) {
				log.error(
					`The directory path ${chalk.yellow(JSON.stringify(directory))} must not be empty.`,
				);
				return;
			}
			if (!path.isAbsolute(directory)) {
				log.error(
					`The directory path ${chalk.yellow(JSON.stringify(directory))} must be absolute.`,
				);
				return;
			}
			if (!fs.existsSync(directory)) {
				log.error(
					`The directory path ${chalk.yellow(JSON.stringify(directory))} does not exist.`,
				);
				return;
			}

			routes.push({
				type: "static",
				route: mount.route,
				directory: directory,
			});
		}
	});

	const root = await createApp(defer);
	const server = createHttpHost(routes, root);
	defer(() => {
		// Socket.IO normally closes its underlying HTTP server. We also
		// own the listener if setup fails before Socket.IO attaches.
		if (server.listening) {
			return new Promise((resolve, reject) => {
				server.close((err) => (err ? reject(err) : resolve()));
				server.closeIdleConnections?.();
			});
		}
	});
	let bound;
	try {
		bound = await listen(server, { port, host, backlog });
	} catch (error) {
		if (error.code === "EADDRNOTAVAIL" || error.code === "EADDRINUSE") {
			config.set("remoteSettings.headlessStatus", false);
			config.set("remoteSettings.error", true);
			error.errData = { bindingErr: true };
		}
		throw error;
	}
	server.on("error", (error) => log.error(error));

	defer(() => remoteFileReceive.shutdown());
	defer(closeUsbBridgeClient);
	defer(() => cncengine.stop());
	cncengine.start(server, options.controller || config.get("controller", ""));
	const receive = config.get("remoteFileReceive");
	if (receive?.enabled) remoteFileReceive.start(receive.port);

	if (isInDevelopmentMode) {
		defer(
			pluginRegistry.watchPlugins(({ dir, filename }) => {
				log.info(
					`Plugin change detected in ${dir}${filename ? "/" + filename : ""}; notifying clients`,
				);
				cncengine.reloadPluginParsers();
				cncengine.emit("plugins:changed", { dir, filename });
			}),
		);
	}

	logAddress(bound);
	return {
		address: bound.address,
		port: bound.port,
		mountPoints,
		configRestored: configRecovery.restored,
		configBackupPath: configRecovery.backupPath,
	};
}

function logAddress({ address, port }) {
	if (address !== "0.0.0.0") {
		log.info(
			"Starting the server at " + chalk.yellow(`http://${address}:${port}`),
		);
		return;
	}

	dns.lookup(os.hostname(), { family: 4, all: true }, (err, addresses) => {
		if (err) {
			log.error("Can't resolve host name:", err);
			return;
		}

		addresses.forEach(({ address }) => {
			log.info(
				"Starting the server at " + chalk.yellow(`http://${address}:${port}`),
			);
		});
	});
}
