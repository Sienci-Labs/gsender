import fs from "fs";
import path from "path";

export const viteServer = async (app, defer) => {
	const base = process.env.BASE || "/";
	if (process.env.NODE_ENV === "development") {
		const devDir = path.resolve(process.cwd(), "src/app");
		if (!fs.existsSync(devDir)) {
			throw new Error(`Vite dev directory not found: ${devDir}`);
		}
		const { createServer } = await import("vite");
		const vite = await createServer({
			server: { middlewareMode: true },
			appType: "spa", // handles SPA routing + index.html fallback automatically
			base,
			configFile: path.resolve(devDir, "vite.config.js"),
			// electron:dev also runs a standalone Vite (vite:dev, --force) on the
			// same app; sharing one cacheDir lets them overwrite each other's
			// optimized chunks at startup, which shows up as 504 "Outdated
			// Optimize Dep".
			cacheDir: path.resolve(devDir, "node_modules/.vite-middleware"),
		});
		defer(() => vite.close());
		app.use(vite.middlewares);
		return;
	}

	const bundleRoot = path.resolve(__dirname, "..");

	const prodDirCandidates = [
		process.env.GSENDER_APP_PATH,
		path.resolve(__dirname, "app"),
		path.resolve(bundleRoot, "app"),
		path.resolve(process.cwd(), "dist/gsender/app"),
	];
	const prodDir =
		prodDirCandidates.find((dir) => dir && fs.existsSync(dir)) ||
		path.resolve(__dirname, "app");

	const indexPath = path.resolve(prodDir, "index.html");
	const templateHtml = fs.existsSync(indexPath)
		? await fs.promises.readFile(indexPath, "utf-8")
		: "";

	const compression = (await import("compression")).default;
	const sirv = (await import("sirv")).default;
	app.use(compression());
	// The standalone pendant ships only /pendant. sirv scans the
	// directory eagerly and would reject startup without a desktop UI.
	if (fs.existsSync(prodDir)) {
		app.use(base, sirv(path.resolve(prodDir), { extensions: [] }));
	}

	// SPA fallback for prod: serve index.html for all unmatched routes
	app.use("*", (req, res) => {
		if (templateHtml) {
			res.status(200).set({ "Content-Type": "text/html" }).send(templateHtml);
		} else {
			res.status(404).end("Not found");
		}
	});
};
