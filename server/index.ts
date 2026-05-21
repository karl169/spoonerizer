import express, { type Express, type Request, type Response, type NextFunction } from "express";
  import { pinoHttp } from "pino-http";
  import pino from "pino";
  import path from "node:path";
  import fs from "node:fs";
  import { fileURLToPath } from "node:url";

  import spoonerizeRouter from "./spoonerize-router.ts";
  import orchestratorReceiver from "./orchestrator-receiver.ts";

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const ROOT = path.resolve(__dirname, "..");
  const PORT = Number(process.env.PORT ?? 5000);
  const NODE_ENV = process.env.NODE_ENV ?? "development";

  const logger = pino({
    transport:
      NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss.l" } }
        : undefined,
  });

  async function main() {
    const app: Express = express();

    app.use(pinoHttp({ logger }));

    // ─── Webhook MUST receive raw body BEFORE json parser ────────────────────
    app.use("/api/spoonerize/billing/webhook", express.raw({ type: "application/json" }));

    app.use(express.json({ limit: "1mb" }));

    app.get("/api/healthz", (_req, res) => {
      res.json({ ok: true, service: "spoonerizer", env: NODE_ENV });
    });

    app.use("/api", spoonerizeRouter);
    app.use("/api", orchestratorReceiver);

    if (NODE_ENV === "development") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        configFile: path.resolve(ROOT, "vite.config.ts"),
        root: ROOT,
        server: { middlewareMode: true, hmr: { server: undefined }, allowedHosts: true },
        appType: "custom",
      });

      app.use(vite.middlewares);

      app.use("*all", async (req: Request, res: Response, next: NextFunction) => {
        try {
          const url = req.originalUrl;
          const templatePath = path.resolve(ROOT, "index.html");
          let template = await fs.promises.readFile(templatePath, "utf-8");
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ "Content-Type": "text/html" }).end(template);
        } catch (err) {
          const e = err as Error;
          vite.ssrFixStacktrace(e);
          next(e);
        }
      });
    } else {
      const distDir = path.resolve(ROOT, "dist/public");
      if (!fs.existsSync(distDir)) {
        logger.error(`dist/public not found at ${distDir}. Run 'pnpm build' first.`);
        process.exit(1);
      }
      app.use(express.static(distDir, { index: false }));
      app.get("*all", (_req, res) => {
        res.sendFile(path.resolve(distDir, "index.html"));
      });
    }

    app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
      logger.error({ err }, "Unhandled error");
      res.status(500).json({ error: "internal_server_error" });
    });

    app.listen(PORT, "0.0.0.0", () => {
      logger.info(`Spoonerizer listening on http://0.0.0.0:${PORT} (${NODE_ENV})`);
    });
  }

  main().catch((err) => {
    logger.error({ err }, "Fatal startup error");
    process.exit(1);
  });
  