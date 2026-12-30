import { Client } from "basic-ftp";
import * as events from "events";
import { Readable } from "stream";

export class GrblHALFTP extends events.EventEmitter {
	constructor() {
		super();
		this.client = null;
		this.logger = console.log;
	}

	async openConnection(address, port, user, pass, secure = false) {
		if (this.client) {
			this.client.close();
			this.client = null;
		}
		this.logger(`Connecting to ${address}:${port}`);

		const client = new Client();
		this.client = client;
		client.ftp.verbose = true;
		try {
			await client.access({
				host: address,
				port: port,
				user: user,
				password: pass,
				secure: secure,
			});
		} catch (err) {
			this.handleFailure(client, err);
			throw err;
		}
	}

	// Drop the failed connection and let the UI know, same as YModemUSB does
	handleFailure(client, err) {
		client.close();
		if (this.client === client) {
			this.client = null;
		}
		this.logger(`FTP upload failed: ${err.message}`);
		this.emit("error", err.message);
	}

	// Convert content to data Buffer if needed (matches YModemUSB pattern)
	toBuffer({ name, data, content }) {
		if (Buffer.isBuffer(data)) {
			return data;
		}
		if (typeof content === "string") {
			console.log(`Converting content string to Buffer for "${name}"`);
			return Buffer.from(content, "utf8");
		}
		return data ? Buffer.from(data) : Buffer.alloc(0);
	}

	// Report one overall percentage for everything sent in this upload
	trackUpload(totalBytes) {
		const client = this.client;
		let sentBytes = 0;

		client.trackProgress((info) => {
			// A closed client can report once more after the next upload has begun
			if (this.client !== client) {
				return;
			}
			// The byte count can drop if a transfer fails with data still queued
			sentBytes = Math.max(sentBytes, info.bytesOverall);
			const progress =
				totalBytes > 0 ? Math.min((sentBytes / totalBytes) * 100, 100) : 100;
			this.logger(
				`Progress: ${progress.toFixed(1)}% (${info.name}, ${sentBytes}/${totalBytes} bytes)`,
			);
			this.emit("progress", progress);
		});
	}

	async sendFile(fileData) {
		await this.sendFiles([fileData]);
	}

	async sendFiles(files = []) {
		// Convert everything first so the total size is known up front
		const uploads = files.map((fileData) => ({
			name: fileData.name,
			data: this.toBuffer(fileData),
		}));
		this.trackUpload(uploads.reduce((sum, { data }) => sum + data.length, 0));

		const client = this.client;
		this.emit("start");
		try {
			for (const { name, data } of uploads) {
				const dataStream = Readable.from(data);
				// eslint-disable-next-line no-await-in-loop
				await client.uploadFrom(dataStream, name);
			}
		} catch (err) {
			this.handleFailure(client, err);
			throw err;
		}
		client.close();
		this.client = null;
		this.emit("complete");
	}
}
