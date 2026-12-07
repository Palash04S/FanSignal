import fs from "node:fs";
import express from "express";
import { createApiRouter } from "./routes/api.js";
import { guestSession, accountSession, apiHeaders, notFound, errorHandler } from "./middleware/http.js";

/**
 * Build the Express app. `repo` is the data layer (MongoRepository in
 * production). Tests pass their own repository and AI stub.
 */
export function createApp({ repo, config, aiCall } = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use("/api", apiHeaders, express.json({ limit: "16kb" }), guestSession);
  app.use("/api", accountSession(repo));
  app.use("/api", createApiRouter({ repo, config, aiCall }));
  app.use("/api", notFound);

  // Serve the built React app (web/dist). The app uses hash routing,
  // so no server-side route fallback is needed.
  if (config.webDist && fs.existsSync(config.webDist)) {
    app.use(express.static(config.webDist, {
      index: "index.html",
      maxAge: "1h",
      setHeaders(res, filePath) {
        if (filePath.toLowerCase().endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache, must-revalidate");
        }
      },
    }));
  } else {
    app.get("/", (req, res) =>
      res
        .type("text")
        .send("FanSignal API is running. Build the frontend (cd web && npm run build) to serve the app here."),
    );
  }

  app.use(errorHandler);
  return app;
}
