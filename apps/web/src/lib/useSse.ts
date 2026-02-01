import { useEffect, useRef } from "react";
import { getApiUrl } from "@/lib/api";

/**
 * Normalize a raw NEXT_PUBLIC_CORE_API-like value.
 * - Accepts values like "http://host:4000", "http://host:4000/", "http://host:4000/api", "http://host:4000/api/".
 * - Returns { apiBase, coreOrigin } where:
 *    apiBase: "http://host:4000/api"  (no trailing slash)
 *    coreOrigin: "http://host:4000"   (no trailing slash)
 */
function deriveBases(raw?: string) {
  const fallback = "http://localhost:4000/api";
  const s = (raw ?? fallback).trim();
  // remove trailing slashes
  const noSlash = s.replace(/\/+$/g, "");
  // determine if it ends with "/api"
  if (/\/api$/i.test(noSlash)) {
    return {
      apiBase: noSlash, // already ends with /api
      coreOrigin: noSlash.replace(/\/api$/i, ""),
    };
  }
  // otherwise assume it's an origin or a path; ensure /api suffix on apiBase
  return {
    coreOrigin: noSlash,
    apiBase: `${noSlash}/api`,
  };
}

const RAW_BASE = process.env.NEXT_PUBLIC_CORE_API ?? "http://localhost:4000/api";
const { apiBase: API_BASE, coreOrigin: CORE_ORIGIN } = deriveBases(RAW_BASE);

type UseSseOpts = {
  topics?: string[]; // topics (named SSE event names) to subscribe to - the hook will register listeners for them
  enabled?: boolean;
  token?: string | null; // token is appended as access_token query param (EventSource can't set headers)
  withCredentials?: boolean; // default true -> send cookies
  onOpen?: () => void;
  onError?: (err: unknown) => void;
};

/**
 * useSse
 * - Connects to `${API_BASE}/realtime/stream` by default and appends `access_token` when provided.
 * - Registers addEventListener for each topic given (so named events like "daily-sales:changed" are handled).
 * - For named events the handler receives a MessageEvent-like object whose `data` is JSON: { topic, payload }.
 */
export function useSse(opts: UseSseOpts | null, handler?: (ev: MessageEvent<string>) => void) {
  const cfg = opts ?? {};
  const esRef = useRef<EventSource | null>(null);
  const backoffRef = useRef<number>(1000);
  const retryTimerRef = useRef<number | null>(null);

  // keep a map of registered listeners so we can remove the exact functions later
  const listenersRef = useRef<Map<string, EventListener>>(new Map());

  useEffect(() => {
    if (!cfg.enabled) {
      // cleanup if disabled
      if (esRef.current) {
        try {
          esRef.current.close();
        } catch {}
        esRef.current = null;
      }
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      // remove named listeners map
      listenersRef.current.clear();
      return;
    }

    // build query string for topics and token
    const topicsQs = Array.isArray(cfg.topics) && cfg.topics.length
      ? `topics=${encodeURIComponent(cfg.topics.join(","))}`
      : "";
    const tokenQs = (typeof cfg.token !== "undefined" && cfg.token !== null)
      ? `access_token=${encodeURIComponent(cfg.token)}`
      : "";
    const qsParts = [topicsQs, tokenQs].filter(Boolean);
    const qs = qsParts.length ? `?${qsParts.join("&")}` : "";

    // Prefer the canonical getApiUrl builder so we always hit the backend origin
    // getApiUrl will produce `${origin}/api/realtime/stream` for a relative path.
    const url = (() => {
      try {
        return getApiUrl(`/realtime/stream${qs}`);
      } catch {
        // fallback to older behavior if getApiUrl is not available at runtime
        return `${API_BASE.replace(/\/+$/g, "")}/realtime/stream${qs}`;
      }
    })();

    let closedByUs = false;

    function makeNamedMessageEvent(topic: string, dataStr: string) {
      const payload = (() => {
        try {
          return JSON.parse(dataStr);
        } catch {
          return dataStr;
        }
      })();

      // produce a MessageEvent-like object where data is stringified JSON { topic, payload }
      const synthetic = {
        data: JSON.stringify({ topic, payload }),
      } as unknown as MessageEvent<string>;

      return synthetic;
    }

    function connect() {
      try {
        const init: EventSourceInit = { withCredentials: cfg.withCredentials ?? true };
        esRef.current = new EventSource(url, init);
      } catch (err) {
        cfg.onError?.(err);
        scheduleReconnect();
        return;
      }

      esRef.current.onopen = () => {
        backoffRef.current = 1000;
        cfg.onOpen?.();
        // debug
        // eslint-disable-next-line no-console
        console.debug("[useSse] connected", { url });
      };

      esRef.current.onmessage = (ev) => {
        try {
          // debug - ensure generic messages reach the handler
          // eslint-disable-next-line no-console
          console.debug("[useSse] onmessage received (generic)", { dataPreview: String(ev?.data).slice(0, 200) });
          handler?.(ev);
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error("useSse handler error (onmessage)", e);
        }
      };

      esRef.current.onerror = (ev) => {
        cfg.onError?.(ev);
        // debug
        // eslint-disable-next-line no-console
        console.warn("[useSse] connection error", ev);
        // If connection lost, close and schedule reconnect (unless we intentionally closed)
        if (esRef.current && (esRef.current.readyState === EventSource.CLOSED || esRef.current.readyState === EventSource.CONNECTING)) {
          try { esRef.current.close(); } catch {}
          esRef.current = null;
          if (!closedByUs) scheduleReconnect();
        }
      };

      // (re)register named event listeners for topics
      // first remove any existing listeners we've previously registered
      try {
        for (const [topic, fn] of listenersRef.current.entries()) {
          try {
            esRef.current?.removeEventListener(topic, fn);
          } catch {}
        }
      } catch (e) {
        // ignore
      }
      listenersRef.current.clear();

      if (Array.isArray(cfg.topics) && cfg.topics.length && esRef.current) {
        for (const topicName of cfg.topics) {
          try {
            const listener = (ev: Event) => {
              try {
                // ev is a MessageEvent with ev.data string
                const dataStr = (ev as any)?.data ?? "";
                // debug - confirm named event reached the listener
                // eslint-disable-next-line no-console
                console.debug("[useSse] named event received", { topic: topicName, dataPreview: String(dataStr).slice(0,200) });

                // ensure we forward a synthetic MessageEvent whose data contains topic + payload
                const synthetic = makeNamedMessageEvent(topicName, String(dataStr));
                handler?.(synthetic);
              } catch (e) {
                // eslint-disable-next-line no-console
                console.error("useSse handler error (named event)", e);
              }
            };
            esRef.current.addEventListener(topicName, listener as EventListener);
            listenersRef.current.set(topicName, listener as EventListener);
          } catch (e) {
            // eslint-disable-next-line no-console
            console.warn("failed to register SSE named listener", topicName, e);
          }
        }
      }
    }

    function scheduleReconnect() {
      if (retryTimerRef.current) return;
      const wait = Math.min(backoffRef.current, 30_000);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        backoffRef.current = Math.min(backoffRef.current * 1.8, 30_000);
        connect();
      }, wait);
    }

    connect();

    return () => {
      closedByUs = true;
      // remove named listeners
      try {
        for (const [topic, fn] of listenersRef.current.entries()) {
          try {
            esRef.current?.removeEventListener(topic, fn);
          } catch {}
        }
      } catch {}
      listenersRef.current.clear();

      if (esRef.current) {
        try { esRef.current.close(); } catch {}
        esRef.current = null;
      }
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.enabled, cfg.withCredentials, cfg.token, JSON.stringify(cfg.topics ?? [])]);
}

export default useSse;
