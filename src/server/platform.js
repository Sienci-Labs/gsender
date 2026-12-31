import path from "node:path";

// Electron is available only in the embedded host. The standalone build
// removes both imports so plain Node needs no Electron installation.
export const electronApp = process.versions.electron
	? require("electron").app
	: null;
export const electronLog = process.versions.electron
	? require("electron-log")
	: null;
export const logDirectory =
	process.env.GSENDER_LOG_DIR ||
	(electronApp && path.join(electronApp.getPath("userData"), "logs"));
