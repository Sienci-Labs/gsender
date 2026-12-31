import engines from "consolidate";
import express from "express";
import http from "node:http";
import path from "node:path";
import serveStatic from "serve-static";
import errclient from "./lib/middleware/errclient";
import errlog from "./lib/middleware/errlog";
import errnotfound from "./lib/middleware/errnotfound";
import errserver from "./lib/middleware/errserver";

// Static mounts consume the prefix. Proxy apps must see the original URL
// because they match and rewrite the prefix themselves.
export function createHttpHost(routes, root) {
	const host = express();
	host.enable("trust proxy");
	host.enable("case sensitive routing");
	host.disable("x-powered-by");
	host.engine("hogan", engines.hogan);
	host.set("views", path.join(__dirname, "views"));

	for (const mount of routes) {
		if (mount.type === "static") {
			host.use(mount.route, serveStatic(mount.directory));
		} else {
			const handler = mount.server({ route: mount.route });
			host.use((req, res, next) =>
				req.url.startsWith(mount.route) ? handler(req, res, next) : next(),
			);
		}
	}
	host.use(root);
	host.use(errlog());
	host.use(errclient({ error: "XHR error" }));
	host.use(errnotfound({ view: "common/404.hogan", error: "Not found" }));
	host.use(
		errserver({ view: "common/500.hogan", error: "Internal server error" }),
	);
	return http.createServer(host);
}

export function listen(server, options) {
	return new Promise((resolve, reject) => {
		const onError = (error) => {
			server.off("listening", onListening);
			reject(error);
		};
		const onListening = () => {
			server.off("error", onError);
			resolve(server.address());
		};
		server.once("error", onError);
		server.once("listening", onListening);
		server.listen(options);
	});
}
