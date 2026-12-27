/** @jest-environment node */
jest.mock("is-electron", () => jest.fn());
jest.mock("../index", () => ({ startServer: jest.fn() }));

const isElectron = require("is-electron");
const { startServer } = require("../index");
const launchServer = require("../../server-cli");
const original = process.argv;

afterEach(() => {
	process.argv = original;
	jest.clearAllMocks();
});

test.each([
	[true, [], "127.0.0.1", 0],
	[false, [], "0.0.0.0", 8000],
	[false, ["-H", "127.0.0.1", "-p", "8000"], "127.0.0.1", "8000"],
])(
	"launch defaults and Android flags (electron=%s, argv=%j)",
	async (electron, args, host, port) => {
		isElectron.mockReturnValue(electron);
		process.argv = ["node", "gsender", ...args];
		const close = jest.fn();
		const onReady = jest.fn();
		startServer.mockResolvedValueOnce({
			info: { address: host, port: 1234 },
			close,
		});
		await expect(launchServer({ onReady })).resolves.toEqual({
			address: host,
			port: 1234,
			headless: false,
			kiosk: false,
		});
		expect(startServer).toHaveBeenCalledWith(
			expect.objectContaining({ host, port }),
		);
		expect(onReady).toHaveBeenCalledWith(close);
	},
);

test("CLI invocations use fresh mounts and preserve bind errors", async () => {
	const err = Object.assign(new Error(), { errData: { bindingErr: true } });
	startServer.mockRejectedValue(err);
	process.argv = ["node", "gsender", "--mount", "test:/tmp", "--kiosk"];
	await expect(launchServer()).rejects.toBe(err);
	expect(startServer.mock.calls[0][0]).toMatchObject({
		kiosk: true,
		mountPoints: [{ route: "/test", target: "/tmp" }],
	});
	process.argv = ["node", "gsender"];
	await expect(launchServer()).rejects.toBe(err);
	expect(startServer.mock.calls[1][0]).toMatchObject({
		kiosk: false,
		mountPoints: [],
	});
});
