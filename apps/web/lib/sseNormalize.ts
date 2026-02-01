// apps/web/lib/sseNormalize.ts
// More defensive SSE event normalizer that searches nested envelopes for topic + payload.
// Returns { topic, payload, payloadDate, raw }

export type NormalizedSse = {
  topic: string | null;
  payload: any;
  payloadDate: string; // ISO-ish (string)
  raw: any;
};

function toIsoStringMaybe(v: any): string | null {
  if (!v) return null;
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v;
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toISOString();
    return v;
  }
  if (typeof v === "number") {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toISOString();
    return null;
  }
  return null;
}

function findTopicAndPayload(obj: any): { topic: string | null; payload: any } {
  if (!obj || typeof obj !== "object") return { topic: null, payload: obj };

  // direct candidates
  const directTopic = obj.type ?? obj.event ?? obj.topic ?? null;
  const directPayload = obj.payload ?? obj.data ?? obj;

  if (directTopic) {
    // If obj itself is the envelope, payload should be obj.payload or data or obj
    return { topic: String(directTopic), payload: obj.payload ?? obj.data ?? {} };
  }

  // If there's a top-level 'topic' field inside payload style: { topic: 'x', payload: {...} }
  if (obj.topic && (obj.payload ?? obj.data)) {
    return { topic: String(obj.topic), payload: obj.payload ?? obj.data };
  }

  // Check one level deeper: maybe obj.payload contains an envelope
  if (obj.payload && typeof obj.payload === "object") {
    const inner = obj.payload;
    const innerTopic = inner.type ?? inner.event ?? inner.topic ?? null;
    if (innerTopic) {
      return { topic: String(innerTopic), payload: inner.payload ?? inner.data ?? inner };
    }
    // some weird shapes: outer may have a 'topic' field but it's placed under another key
    // fallback: if inner.payload exists, return inner.payload as payload but keep topic null
    if (inner.payload && typeof inner.payload === "object") {
      return { topic: null, payload: inner };
    }
  }

  // Also check if obj.data is nested envelope
  if (obj.data && typeof obj.data === "object") {
    const inner = obj.data;
    const innerTopic = inner.type ?? inner.event ?? inner.topic ?? null;
    if (innerTopic) {
      return { topic: String(innerTopic), payload: inner.payload ?? inner.data ?? inner };
    }
  }

  // fallback: no topic found — return obj as payload
  return { topic: null, payload: obj };
}

export function normalizeSseEvent(rawData: string | any): NormalizedSse {
  try {
    const parsed = typeof rawData === "string" ? JSON.parse(rawData) : rawData;

    const { topic, payload } = findTopicAndPayload(parsed);

    // get timestamp candidate from payload or parsed envelope
    const rawTs =
      (payload && (payload.ts ?? payload.date)) ??
      (parsed && (parsed.ts ?? parsed.date)) ??
      null;

    const payloadDate = toIsoStringMaybe(rawTs) ?? new Date().toISOString();

    // If we returned a nested payload that itself still contains 'payload' marriage, try to unwrap once
    const finalPayload =
      payload && typeof payload === "object" && (payload.payload ?? payload.data)
        ? payload.payload ?? payload.data
        : payload;

    return {
      topic,
      payload: finalPayload,
      payloadDate,
      raw: parsed,
    };
  } catch (err) {
    return {
      topic: null,
      payload: rawData,
      payloadDate: new Date().toISOString(),
      raw: rawData,
    };
  }
}
