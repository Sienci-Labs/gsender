/**
 * @jest-environment node
 */
import { Client } from "basic-ftp";
import { GrblHALFTP } from "../GrblHALFTP";

jest.mock("basic-ftp", () => ({ Client: jest.fn() }));

// Mimics basic-ftp: `bytes` restarts for each transfer, `bytesOverall` keeps
// counting, and the handler fires at the start, middle and end of a transfer.
const createClient = () => {
	const client = {
		ftp: {},
		uploaded: [],
		access: jest.fn().mockResolvedValue(undefined),
		close: jest.fn(),
		trackProgress: jest.fn((handler) => {
			client.report = handler;
		}),
		uploadFrom: jest.fn(async (stream, name) => {
			const chunks = [];
			for await (const chunk of stream) {
				chunks.push(chunk);
			}
			const data = Buffer.concat(chunks);
			const before = client.bytesOverall;
			for (const bytes of [0, Math.floor(data.length / 2), data.length]) {
				client.bytesOverall = before + bytes;
				client.report({
					name,
					type: "upload",
					bytes,
					bytesOverall: client.bytesOverall,
				});
			}
			client.uploaded.push([name, data.toString()]);
		}),
		bytesOverall: 0,
	};
	return client;
};

describe("GrblHALFTP upload progress", () => {
	let ftp;
	let client;
	let events;

	const connect = async () => {
		client = createClient();
		Client.mockImplementationOnce(() => client);
		await ftp.openConnection("127.0.0.1", 21, "user", "pass");
	};
	const progress = () =>
		events.filter(([name]) => name === "progress").map(([, value]) => value);

	beforeEach(async () => {
		jest.spyOn(console, "log").mockImplementation(() => {});
		ftp = new GrblHALFTP();
		ftp.logger = jest.fn();
		events = [];
		for (const name of ["start", "progress", "complete"]) {
			ftp.on(name, (value) => events.push([name, value]));
		}
		await connect();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	test("single file goes from 0 to 100", async () => {
		await ftp.sendFile({ name: "a.nc", content: "x".repeat(200) });

		expect(events).toEqual([
			["start", undefined],
			["progress", 0],
			["progress", 50],
			["progress", 100],
			["complete", undefined],
		]);
		expect(client.close).toHaveBeenCalledTimes(1);
	});

	test("several files share one overall percentage", async () => {
		await ftp.sendFiles([
			{ name: "small.nc", content: "x".repeat(10) },
			{ name: "large.nc", data: Buffer.alloc(980, "y") },
			{ name: "last.nc", data: "z".repeat(10) },
		]);

		expect(progress()).toEqual([0, 0.5, 1, 1, 50, 99, 99, 99.5, 100]);
		expect(client.uploaded).toEqual([
			["small.nc", "x".repeat(10)],
			["large.nc", "y".repeat(980)],
			["last.nc", "z".repeat(10)],
		]);
	});

	test("total is in bytes, not characters", async () => {
		await ftp.sendFile({ name: "a.nc", content: "é".repeat(100) });

		expect(progress()).toEqual([0, 50, 100]);
	});

	test("an empty file does not move the progress", async () => {
		await ftp.sendFiles([
			{ name: "empty.nc", content: "" },
			{ name: "a.nc", content: "x".repeat(100) },
			{ name: "missing.nc" },
		]);

		expect(progress()).toEqual([0, 0, 0, 0, 50, 100, 100, 100, 100]);
	});

	test("all files empty reports 100", async () => {
		await ftp.sendFiles([
			{ name: "a.nc", content: "" },
			{ name: "b.nc", content: "" },
		]);

		expect(progress()).toEqual([100, 100, 100, 100, 100, 100]);
		expect(events[events.length - 1][0]).toBe("complete");
	});

	test("stays within range and never goes backwards", async () => {
		client.uploadFrom.mockImplementation(async (_stream, name) => {
			for (const bytesOverall of [0, 60, 40, 150]) {
				client.report({ name, bytes: bytesOverall, bytesOverall });
			}
		});
		await ftp.sendFile({ name: "a.nc", content: "x".repeat(100) });

		expect(progress()).toEqual([0, 60, 60, 100]);
	});

	test("late callback from an earlier upload is ignored", async () => {
		await ftp.sendFile({ name: "a.nc", content: "x".repeat(100) });
		const lateReport = client.report;

		await connect();
		events = [];
		client.uploadFrom.mockImplementation(async (_stream, name) => {
			client.report({ name, bytes: 0, bytesOverall: 0 });
			lateReport({ name: "a.nc", bytes: 100, bytesOverall: 100 });
			client.report({ name, bytes: 200, bytesOverall: 200 });
		});
		await ftp.sendFile({ name: "b.nc", content: "y".repeat(200) });

		expect(progress()).toEqual([0, 100]);
	});
});

describe("GrblHALFTP failures", () => {
	let ftp;
	let events;

	beforeEach(() => {
		jest.spyOn(console, "log").mockImplementation(() => {});
		ftp = new GrblHALFTP();
		ftp.logger = jest.fn();
		events = [];
		for (const name of ["start", "error", "complete"]) {
			ftp.on(name, (value) => events.push([name, value]));
		}
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	const connect = async (client) => {
		Client.mockImplementationOnce(() => client);
		await ftp.openConnection("127.0.0.1", 21, "user", "pass");
	};

	test("a failed connection is reported", async () => {
		const client = createClient();
		client.access.mockRejectedValue(new Error("connect ECONNREFUSED"));

		await expect(connect(client)).rejects.toThrow("connect ECONNREFUSED");

		expect(events).toEqual([["error", "connect ECONNREFUSED"]]);
		expect(client.close).toHaveBeenCalledTimes(1);
		expect(ftp.client).toBeNull();
	});

	test("a failed transfer is reported and stops the batch", async () => {
		const client = createClient();
		await connect(client);
		client.uploadFrom.mockRejectedValue(new Error("550 Disk full"));

		await expect(
			ftp.sendFiles([
				{ name: "a.nc", content: "x" },
				{ name: "b.nc", content: "y" },
			]),
		).rejects.toThrow("550 Disk full");

		expect(events).toEqual([
			["start", undefined],
			["error", "550 Disk full"],
		]);
		expect(client.uploadFrom).toHaveBeenCalledTimes(1);
		expect(client.close).toHaveBeenCalledTimes(1);
		expect(ftp.client).toBeNull();
	});

	test("the next upload works after a failure", async () => {
		const failed = createClient();
		await connect(failed);
		failed.uploadFrom.mockRejectedValue(new Error("timeout"));
		await expect(
			ftp.sendFile({ name: "a.nc", content: "x" }),
		).rejects.toThrow();
		events = [];

		const next = createClient();
		await connect(next);
		await ftp.sendFile({ name: "a.nc", content: "x" });

		expect(events).toEqual([
			["start", undefined],
			["complete", undefined],
		]);
		expect(next.uploaded).toEqual([["a.nc", "x"]]);
	});
});
