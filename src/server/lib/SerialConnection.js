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

import { ReadlineParser } from "@serialport/parser-readline";
import { EventEmitter } from "events";
import net from "net";
import { SerialPort } from "serialport";
import { getUsbBridgeClient } from "./ports/UsbBridgeClient";
import {
	escapeBytes,
	isTraceEnabled,
	markPortOpen,
	trace,
	traceEvent,
} from "./serialTrace";

const IP_PATTERN = (() => {
	const octet = "(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)";
	return new RegExp(`^${octet}.${octet}.${octet}.${octet}$`, "g");
})();

const looksLikeIP = (path) => typeof path === "string" && !!path.match(IP_PATTERN);

// Opaque port id assigned by the Android USB bridge (see
// src/server/lib/ports/AndroidPortProvider.js); the bytes travel over a
// loopback net.Socket, same as Ethernet, but the device must still be
// treated as non-network (see the open()/usesSocket notes below).
const isUsbBridgePath = (path) => typeof path === "string" && path.startsWith("usb:");

// Validation

const DATABITS = Object.freeze([5, 6, 7, 8]);
const STOPBITS = Object.freeze([1, 2]);
const PARITY = Object.freeze(["none", "even", "mark", "odd", "space"]);
const FLOWCONTROLS = Object.freeze(["rtscts", "xon", "xoff", "xany"]);

const defaultSettings = Object.freeze({
	baudRate: 115200,
	dataBits: 8,
	stopBits: 1,
	parity: "none",
	rtscts: false,
	xon: false,
	xoff: false,
	xany: false,
});

const toIdent = (options) => {
	// Only the path option is required for generating the ident property
	const { path } = { ...options };
	return JSON.stringify({ type: "serial", path: path });
};

class SerialConnection extends EventEmitter {
	type = "serial";

	parser = null;

	// Readline parser
	port = null;

	// callback on state
	callback = null;

	// SerialPort
	writeFilter = (data) => data;

	// Tracks whether TCP 'connect' has fired (used to distinguish pre/post-connect errors)
	connected = false;

	eventListener = {
		data: (data) => {
			trace("<", this.settings.path, data);
			this.emit("data", data);
		},
		open: () => {
			this.emit("open");
		},
		close: (err) => {
			traceEvent(
				this.settings.path,
				`port close event${err ? ` (err: ${err.message || err})` : ""}`,
			);
			markPortOpen(this.settings.path, false);
			this.emit("close", err);
		},
		error: (err) => {
			traceEvent(
				this.settings.path,
				`port error: ${err && (err.message || err)}`,
			);
			if (!this.connected) {
				// Pre-connection error (ECONNREFUSED, EHOSTUNREACH, ENETUNREACH, etc.)
				this.port && this.port.destroy();
				this.port = null;
				if (this.callback) {
					this.callback(err);
					this.callback = null;
				}
			} else if (err.code === "ECONNRESET") {
				// Post-connection reset
				this.port && this.port.destroy();
				this.port = null;
			}
			this.emit("error", err);
		},
	};

	constructor(options) {
		super();

		const { writeFilter, ...rest } = { ...options };

		if (writeFilter) {
			if (typeof writeFilter !== "function") {
				throw new TypeError(`"writeFilter" must be a function: ${writeFilter}`);
			}

			this.writeFilter = writeFilter;
		}

		const settings = Object.assign({}, defaultSettings, rest);
		settings.ethernetPort = rest.ethernetPort;

		if (settings.port) {
			throw new TypeError('"port" is an unknown option, did you mean "path"?');
		}

		if (!settings.path) {
			throw new TypeError(`"path" is not defined: ${settings.path}`);
		}

		if (settings.baudrate) {
			throw new TypeError(
				'"baudrate" is an unknown option, did you mean "baudRate"?',
			);
		}

		if (typeof settings.baudRate !== "number") {
			throw new TypeError(`"baudRate" must be a number: ${settings.baudRate}`);
		}

		if (DATABITS.indexOf(settings.dataBits) < 0) {
			throw new TypeError(`"databits" is invalid: ${settings.dataBits}`);
		}

		if (STOPBITS.indexOf(settings.stopBits) < 0) {
			throw new TypeError(`"stopbits" is invalid: ${settings.stopbits}`);
		}

		if (PARITY.indexOf(settings.parity) < 0) {
			throw new TypeError(`"parity" is invalid: ${settings.parity}`);
		}

		FLOWCONTROLS.forEach((control) => {
			if (typeof settings[control] !== "boolean") {
				throw new TypeError(
					`"${control}" is not boolean: ${settings[control]}`,
				);
			}
		});

		Object.defineProperties(this, {
			settings: {
				enumerable: true,
				value: settings,
				writable: false,
			},
		});
	}

	get ident() {
		return toIdent(this.settings);
	}

	// True whenever `this.port` is a net.Socket rather than a SerialPort -
	// Ethernet, an IP-like path, or an Android USB-bridge path. isOpen/close()
	// must agree with open()'s own branch choice below, or close() ends up
	// calling a method the port object doesn't have (see the bug note in
	// close()).
	get usesSocket() {
		const { path, network } = this.settings;
		return !!network || looksLikeIP(path) || isUsbBridgePath(path);
	}

	get isOpen() {
		if (this.usesSocket) {
			return this.port && this.port.writable && this.connected;
		}
		return this.port && this.port.isOpen;
	}

	get isClose() {
		return !this.isOpen;
	}

	// @param {function} callback The error-first callback.
	open(callback) {
		this.callback = callback;
		const { path, baudRate, network, ethernetPort, ...rest } = this.settings;
		const isIpPath = looksLikeIP(path);

		if (this.port && !isIpPath) {
			const err = new Error(`Cannot open serial port "${this.settings.path}"`);
			callback(err);
			return;
		}

		// Single telnet - don't return early, just close it and reopen it
		if (this.port && (network || isIpPath)) {
			this.port.destroy();
			this.port = null;
			const err = new Error("Serial port connection reset");
			callback(err);
			return;
		}

		console.log(`Connection to port ${ethernetPort}`);

		if (network || isIpPath) {
			this.connected = false;
			this.port = new net.Socket();
			this.port.setTimeout(2000, () => {
				traceEvent(path, "tcp connect timeout");
				this.port.destroy();
				this.port = null;
				if (this.callback) {
					this.callback("Connection timeout");
					this.callback = null;
				}
			});

			// addPortListeners() calls removeAllListeners(), so it must run BEFORE
			// we add the one-time 'connect' handler, otherwise that handler would
			// be removed and callback() would never be called on a successful connect.
			this.addPortListeners();

			this.port.once("connect", () => {
				this.connected = true;
				markPortOpen(path, true);
				traceEvent(path, "tcp connect ok");
				this.port.setTimeout(0);
				if (this.callback) {
					this.callback();
					this.callback = null;
				}
			});

			traceEvent(path, `connecting tcp ${path}:${ethernetPort}`);
			this.port.connect(ethernetPort, path);
		} else if (isUsbBridgePath(path)) {
			this.connected = false;
			this.opening = getUsbBridgeClient()
				.open(path, { baudRate, ...rest })
				.then(({ bridgePort }) => {
					if (!this.callback) return getUsbBridgeClient().close(path);
					this.port = new net.Socket();
					this.port.setTimeout(2000, () => {
						this.port.destroy();
						this.port = null;
						if (this.callback) {
							this.callback("Connection timeout");
							this.callback = null;
						}
					});

					this.addPortListeners();

					this.port.once("connect", () => {
						this.connected = true;
						this.port.setTimeout(0);
						if (this.callback) {
							this.callback();
							this.callback = null;
						}
					});

					this.port.connect(bridgePort, "127.0.0.1");
				})
				.catch((err) => {
					if (this.callback) {
						this.callback(err);
						this.callback = null;
					}
				});
		} else {
			this.port = new SerialPort({
				path,
				baudRate,
				...rest,
				autoOpen: false,
			});
			this.addPortListeners();
			traceEvent(path, `opening serial port baud=${baudRate}`);
			// Keep the actual open call outside the Promise executor so
			// synchronous driver errors still reach the caller.
			let opened;
			this.opening = new Promise((resolve) => { opened = resolve; });
			this.port.open((err) => {
				opened();
				if (err) {
					traceEvent(path, `open failed: ${err.message || err}`);
				} else {
					markPortOpen(path, true);
					traceEvent(path, "open ok");
				}
				callback(err);
			});
		}
	}

	// A native port may still be opening when the host shuts down. Wait for
	// the handle to exist before closing it. TCP connects can be cancelled.
	async shutdown() {
		this.callback = null;
		await this.opening;
		if (!this.port || (this.usesSocket ? this.port.closed : !this.isOpen)) return;
		await new Promise((resolve, reject) => {
			this.close((err) => err ? reject(err) : resolve());
		});
	}

	addPortListeners() {
		this.port.removeAllListeners();
		this.port.on("open", this.eventListener.open);
		this.port.on("close", this.eventListener.close);
		this.port.on("error", this.eventListener.error);

		// Sockets only: log raw chunks as they arrive. The readline parser
		// hides unterminated bytes and telnet negotiation, which are exactly
		// what to look for when the board rejects the first line we send.
		if (this.usesSocket && isTraceEnabled()) {
			const { path } = this.settings;
			this.port.on("data", (chunk) =>
				traceEvent(path, `raw< ${escapeBytes(chunk)}`),
			);
		}

		this.parser = this.port.pipe(new ReadlineParser({ delimiter: "\n" }));
		this.parser.on("data", this.eventListener.data);
	}

	// @param {function} callback The error-first callback.
	close(callback) {
		if (!this.port) {
			const err = new Error(`Cannot close serial port "${this.settings.path}"`);
			callback && callback(err);
			return;
		}

		traceEvent(this.settings.path, "close requested (graceful)");
		markPortOpen(this.settings.path, false);
		this.port.removeListener("open", this.eventListener.open);
		this.port.removeListener("close", this.eventListener.close);
		this.port.removeListener("error", this.eventListener.error);
		this.parser.removeListener("data", this.eventListener.data);

		if (this.usesSocket) {
			this.port.setTimeout(0);
			this.port.removeAllListeners("connect");
			// A cancelled connect may still report a queued transport error.
			this.port.once("error", () => {});
			if (callback) this.port.once("close", () => callback());
			this.port.destroy();
		} else {
			this.port.close(callback);
		}

		this.port = null;
		this.parser = null;
	}

	write(data, context) {
		if (!this.port) {
			return;
		}

		data = this.writeFilter(data, context);
		trace(">", this.settings.path, data);
		this.port.write(Buffer.from(data));
	}

	writeImmediate(data) {
		// Same guard as write(): the port can be gone (unplugged, closed) while
		// a caller's timer is still running, and throwing from inside a timer
		// takes down the process.
		if (!this.port) {
			return;
		}

		trace(">", this.settings.path, data);
		this.port.write(data);
	}

	setWriteFilter(writeFilter) {
		this.writeFilter = writeFilter;
	}
}

export { toIdent };
export default SerialConnection;
