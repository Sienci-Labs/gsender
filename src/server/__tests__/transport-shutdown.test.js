/** @jest-environment node */
import { once } from "node:events";
import net from "node:net";
import { PassThrough } from "node:stream";
import { SerialPort } from "serialport";
import SerialConnection from "../lib/SerialConnection";
import {
	getUsbBridgeClient,
	closeUsbBridgeClient,
} from "../lib/ports/UsbBridgeClient";

jest.mock("serialport", () => ({ SerialPort: jest.fn() }));
jest.mock("../lib/logger", () => () => ({ error: jest.fn() }));

test("shutdown waits for a native open to settle and for the driver to release the handle", async () => {
	const port = Object.assign(new PassThrough(), {
		isOpen: false,
		open: jest.fn(),
		close: jest.fn(),
	});
	SerialPort.mockImplementationOnce(() => port);
	const serial = new SerialConnection({ path: "fixture", baudRate: 115200 });
	serial.open(jest.fn());
	const closed = jest.fn();
	const closing = serial.shutdown().then(closed);
	expect(port.close).not.toHaveBeenCalled();
	port.isOpen = true;
	port.open.mock.calls[0][0]();
	await Promise.resolve();
	expect(port.close).toHaveBeenCalledTimes(1);
	expect(closed).not.toHaveBeenCalled();
	port.close.mock.calls[0][0]();
	await closing;
	expect(closed).toHaveBeenCalledTimes(1);
});

test("listing Android ports releases its independent control socket on shutdown", async () => {
	const server = net.createServer().listen(0, "127.0.0.1");
	await once(server, "listening");
	process.env.GSENDER_USB_CONTROL_PORT = String(server.address().port);
	try {
		const accepted = once(server, "connection");
		const client = getUsbBridgeClient();
		const listing = client.list();
		const [socket] = await accepted;
		const [request] = await once(socket, "data");
		socket.write(
			JSON.stringify({ id: JSON.parse(request).id, ok: true, ports: [] }) +
				"\n",
		);
		await expect(listing).resolves.toEqual([]);
		const disconnected = once(socket, "close");
		await closeUsbBridgeClient();
		await disconnected;
		expect(getUsbBridgeClient()).not.toBe(client);
	} finally {
		await closeUsbBridgeClient();
		delete process.env.GSENDER_USB_CONTROL_PORT;
		await new Promise((resolve) => server.close(resolve));
	}
});

test("a connected TCP transport shuts down without waiting for a remote timeout", async () => {
	const server = net
		.createServer((socket) => socket.resume())
		.listen(0, "127.0.0.1");
	await once(server, "listening");
	const serial = new SerialConnection({
		path: "127.0.0.1",
		baudRate: 115200,
		network: true,
		ethernetPort: server.address().port,
	});
	try {
		await new Promise((resolve, reject) =>
			serial.open((err) => (err ? reject(err) : resolve())),
		);
		expect(serial.isOpen).toBe(true);
		await serial.shutdown();
		expect(serial.isOpen).toBeFalsy();
	} finally {
		await serial.shutdown();
		await new Promise((resolve) => server.close(resolve));
	}
});
