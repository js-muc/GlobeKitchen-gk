// apps/api/src/routes/realtime.ts
import { Router, Request, Response } from "express";
import tokenAlias from "../lib/realtime_token_alias.js";
import { sseHandler, broadcast, clientCount } from "../lib/realtime.js";

const router = Router();

/**
 * SSE stream endpoint:
 * Mount as: GET /api/realtime/stream
 * tokenAlias should attach/validate access_token for SSE (accepts query/cookie).
 */
router.get("/stream", tokenAlias, (req: Request, res: Response) => {
  return sseHandler(req, res);
});

/**
 * Internal emit route for quick server-side test.
 * Protected by tokenAlias so it can be called from the API host or admin tools.
 * POST /api/realtime/internal/emit
 * Body: { event: string, payload?: any }
 */
router.post("/internal/emit", tokenAlias, (req: Request, res: Response) => {
  const { event, payload } = req.body ?? {};
  if (!event || typeof event !== "string") {
    return res.status(400).json({ ok: false, error: "missing event" });
  }
  try {
    broadcast(event, payload ?? {});
    return res.json({ ok: true, clients: typeof clientCount === "function" ? clientCount() : 0 });
  } catch (err) {
    console.error("[realtime] internal emit error:", (err as Error).message || err);
    return res.status(500).json({ ok: false, error: "broadcast failed" });
  }
});

/**
 * Debug route to inspect connected client count:
 * GET /api/realtime/internal/clients
 */
router.get("/internal/clients", tokenAlias, (_req: Request, res: Response) => {
  try {
    return res.json({ ok: true, clients: typeof clientCount === "function" ? clientCount() : 0 });
  } catch (err) {
    console.error("[realtime] clients route error:", (err as Error).message || err);
    return res.status(500).json({ ok: false, error: "internal" });
  }
});

export default router;
