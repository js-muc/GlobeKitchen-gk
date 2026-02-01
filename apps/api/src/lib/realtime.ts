import { Request, Response } from "express";

/**
 * In-process SSE broadcaster for a single Node process.
 * Exported API:
 *  - sseHandler(req,res)
 *  - broadcast(eventName, payload)
 *  - clientCount()
 *
 * Notes:
 * - clients may pass ?topics=foo,bar and the server will only deliver named events matching those topics.
 * - payloads are sent as JSON { type, payload, ts } under the SSE `data:` field.
 */

type Client = { id: string; res: Response; topics: string[] };
const clients = new Map<string, Client>();

function safeLog(...args: any[]) {
  try {
    console.info("[realtime]", ...args);
  } catch {}
}

/**
 * sseHandler
 * - Accepts optional query ?topics=a,b,c
 * - Registers client and writes an initial `connected` event with timestamp.
 */
export function sseHandler(req: Request, res: Response) {
  // Basic SSE headers
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  // Help some proxies (nginx) not buffer the stream
  res.setHeader("X-Accel-Buffering", "no");
  // flush headers if supported
  (res as any).flushHeaders?.();

  const topicsRaw = (req.query?.topics ?? "").toString();
  const topics = topicsRaw
    ? topicsRaw.split(",").map((t) => t.trim()).filter(Boolean)
    : [];

  const id = Math.random().toString(36).slice(2);
  const client: Client = { id, res, topics };
  clients.set(id, client);

  safeLog("connect", id, topics.length ? topics : "all");

  // send initial connected event
  try {
    res.write("event: connected\n");
    res.write(`data: ${JSON.stringify({ now: new Date().toISOString() })}\n\n`);
  } catch (e) {
    safeLog("initial-write-fail", id, (e as Error).message);
  }

  // heartbeat comment to keep proxies and browsers from closing (every 20s)
  const keepAlive = setInterval(() => {
    try {
      // a comment line in SSE is a colon-prefixed line
      res.write(":\n\n");
    } catch {}
  }, 20_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(id);
    safeLog("disconnect", id);
  });
}

/**
 * Broadcast to all connected clients (honors per-client topic subscriptions).
 * Keep payloads small (ids, flags, timestamps).
 */
export function broadcast(eventName: string, payload: any) {
  // sanitize event name: ensure no newline characters
  const safeEvent = String(eventName ?? "message").replace(/\r?\n/g, "_");

  let body: string;
  try {
    body = JSON.stringify({ type: safeEvent, payload, ts: new Date().toISOString() });
  } catch (err) {
    // fallback to a string representation if payload is not serializable
    try {
      const fallbackPayload = typeof payload === "string" ? payload : String(payload ?? "");
      body = JSON.stringify({ type: safeEvent, payload: fallbackPayload, ts: new Date().toISOString() });
    } catch {
      body = JSON.stringify({ type: safeEvent, payload: String(payload ?? ""), ts: new Date().toISOString() });
    }
  }

  safeLog("emit", safeEvent, payload?.date ?? payload?.shiftId ?? "(no-meta)", `clients:${clients.size}`);

  for (const [id, client] of clients.entries()) {
    try {
      // respect per-client topics: if topics were specified and do not include this event, skip
      if (client.topics && client.topics.length && !client.topics.includes(safeEvent)) {
        continue;
      }

      client.res.write(`event: ${safeEvent}\n`);
      // SSE prefers each line of data to be prefixed with "data: "
      body.split("\n").forEach((line) => {
        client.res.write(`data: ${line}\n`);
      });
      client.res.write("\n");
    } catch (err) {
      const msg = (err as Error)?.message ?? String(err);
      safeLog("write-error", id, msg);
      try { client.res.end(); } catch {}
      clients.delete(id);
    }
  }
}

/** Return the current number of connected SSE clients. */
export function clientCount(): number {
  return clients.size;
}
