import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
  import { promises as fs } from "node:fs";
  import path from "node:path";
  import { execFile } from "node:child_process";
  import { promisify } from "node:util";

  const execFileAsync = promisify(execFile);
  const PROJECT_ROOT = process.cwd();
  const PROJECT_NAME = process.env.PROJECT_NAME ?? "Spoonerizer";

  const router: IRouter = Router();

  function requireOrchestratorKey(req: Request, res: Response, next: NextFunction): void {
    const expected = process.env.ORCHESTRATOR_KEY;
    if (!expected) {
      req.log.error("ORCHESTRATOR_KEY not set; orchestrator receiver disabled");
      res.status(503).json({ error: "orchestrator_receiver_disabled" });
      return;
    }
    const got = req.headers["x-orchestrator-key"];
    const provided = Array.isArray(got) ? got[0] : got;
    if (!provided || provided !== expected) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }
    next();
  }

  function safeResolvePath(filePath: string): string {
    const resolved = path.resolve(PROJECT_ROOT, filePath);
    if (!resolved.startsWith(PROJECT_ROOT + path.sep) && resolved !== PROJECT_ROOT) {
      throw new Error(`Path traversal rejected: ${filePath}`);
    }
    return resolved;
  }

  type Patch = { filePath: string; content: string; encoding?: BufferEncoding };

  async function handleApplyPatch(patches: Patch[]): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const patch of patches) {
      const { filePath, content, encoding = "utf8" } = patch;
      if (!filePath || content === undefined) {
        results.push({ filePath, status: "error", reason: "Missing filePath or content" });
        continue;
      }
      try {
        const resolved = safeResolvePath(filePath);
        await fs.mkdir(path.dirname(resolved), { recursive: true });
        await fs.writeFile(resolved, content, encoding);
        results.push({ filePath, status: "written", size: content.length });
      } catch (err) {
        results.push({ filePath, status: "error", reason: (err as Error).message });
      }
    }
    return results;
  }

  async function handleReadFiles(filePaths: string[]): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const filePath of filePaths) {
      try {
        const resolved = safeResolvePath(filePath);
        const content = await fs.readFile(resolved, "utf8");
        results.push({ filePath, content, size: content.length });
      } catch (err) {
        results.push({ filePath, error: (err as Error).message });
      }
    }
    return results;
  }

  interface FileEntry { path: string; type: "dir" | "file" }
  const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".cache", ".local"]);

  async function handleListFiles(dirPath: string, depth: number): Promise<FileEntry[]> {
    async function walk(dir: string, currentDepth: number): Promise<FileEntry[]> {
      if (currentDepth > depth) return [];
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch { return []; }
      const out: FileEntry[] = [];
      for (const entry of entries) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(PROJECT_ROOT, fullPath);
        if (entry.isDirectory()) {
          out.push({ path: relPath, type: "dir" });
          const children = await walk(fullPath, currentDepth + 1);
          out.push(...children);
        } else {
          out.push({ path: relPath, type: "file" });
        }
      }
      return out;
    }
    const resolved = safeResolvePath(dirPath);
    return walk(resolved, 0);
  }

  const ALLOWED_EXEC = new Set(["pnpm", "npm", "node", "npx", "tsc", "ls", "cat", "grep", "find"]);

  async function handleExecScript(command: string, args: string[], timeoutMs = 15000): Promise<{ stdout: string; stderr: string }> {
    if (!ALLOWED_EXEC.has(command)) {
      throw new Error(`Command not allowed: ${command}. Allowed: ${[...ALLOWED_EXEC].join(", ")}`);
    }
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: PROJECT_ROOT,
      timeout: timeoutMs,
    });
    return { stdout: stdout.slice(0, 8000), stderr: stderr.slice(0, 2000) };
  }

  router.get("/orchestrator/ping", requireOrchestratorKey, (_req, res) => {
    res.json({ ok: true, projectName: PROJECT_NAME, timestamp: new Date().toISOString() });
  });

  router.post("/orchestrator/command", requireOrchestratorKey, async (req, res): Promise<void> => {
    const { commandId, commandType, patches, filePaths, dirPath, depth, command, args, title } = req.body ?? {};
    const timestamp = new Date().toISOString();

    req.log.info({ commandType, commandId, title }, "Orchestrator command received");

    try {
      if (commandType === "apply_patch") {
        if (!Array.isArray(patches) || patches.length === 0) {
          res.status(400).json({ error: "patches array required" });
          return;
        }
        const patchResults = await handleApplyPatch(patches);
        const allOk = patchResults.every((r) => (r as { status?: string }).status === "written");
        res.json({
          received: true, commandId, commandType, projectName: PROJECT_NAME,
          title, status: allOk ? "applied" : "partial", patchResults, timestamp,
        });
        return;
      }

      if (commandType === "read_files") {
        const fileResults = await handleReadFiles(Array.isArray(filePaths) ? filePaths : []);
        res.json({ received: true, commandId, commandType, projectName: PROJECT_NAME, fileResults, timestamp });
        return;
      }

      if (commandType === "list_files") {
        const files = await handleListFiles(typeof dirPath === "string" ? dirPath : ".", typeof depth === "number" ? depth : 3);
        res.json({ received: true, commandId, commandType, projectName: PROJECT_NAME, files, timestamp });
        return;
      }

      if (commandType === "exec_script") {
        if (typeof command !== "string") {
          res.status(400).json({ error: "command (string) required for exec_script" });
          return;
        }
        const result = await handleExecScript(command, Array.isArray(args) ? args : []);
        res.json({ received: true, commandId, commandType, projectName: PROJECT_NAME, ...result, timestamp });
        return;
      }

      res.json({ received: true, commandId, projectName: PROJECT_NAME, status: "queued", timestamp });
    } catch (err) {
      req.log.error({ err, commandType }, "Orchestrator command failed");
      res.status(500).json({ error: (err as Error).message, commandId, commandType });
    }
  });

  export default router;
  