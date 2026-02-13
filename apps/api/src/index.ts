// apps/api/src/index.ts
import express from "express";
import cors, { type CorsOptions } from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import morgan from "morgan";

// Routers (we import JS paths because runtime uses ESM .js output).
import routes from "./routes/index.js";
import * as dailySalesRouter from "./routes/dailySales.js";
import shiftsRouter from "./routes/shifts.js";
import fieldDispatchPrintRouter from "./routes/field-dispatch.print.js";




// Swagger/OpenAPI
import * as swaggerUi from "swagger-ui-express";
import { openapiSpec } from "./docs/openapi.js";

// Config
import { ENV } from "./config/env.js";

const app = express();

app.use((req, _res, next) => {
  console.log("INCOMING:", req.method, req.url);
  next();
});


/* =========================
   Core & Security Middlewares
========================= */
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy:
      process.env.NODE_ENV === "production" ? undefined : false,
    crossOriginEmbedderPolicy: false,
  })
);
app.disable("x-powered-by");

/* =========================
   CORS
========================= */
/**
 * ENSURE ENV.CORS_ORIGINS is normalized to an array.
 * Accept either: ['https://a.com'] or 'https://a.com,https://b.com'
 */
function normalizeOrigins(input: any): string[] {
  if (!input) return [];
  if (Array.isArray(input)) return input.filter(Boolean).map(String);
  if (typeof input === "string") {
    return input
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

const DEV_DEFAULT_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://192.168.50.20:3000",
];

const envOrigins = normalizeOrigins(ENV.CORS_ORIGINS);
const allowlist = Array.from(new Set([...envOrigins, ...DEV_DEFAULT_ORIGINS]));

const corsOptions: CorsOptions = {
  credentials: true,
  origin(origin, cb) {
    // allow non-browser / same-origin requests (no origin)
    if (!origin) return cb(null, true);
    if (allowlist.includes(origin)) return cb(null, true);
    console.warn(
      `[CORS] blocked origin: ${origin} (allowed: ${allowlist.join(", ")})`,
    );
    return cb(new Error("CORS: origin not allowed"));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Origin",
    "Accept",
    "Content-Type",
    "Authorization",
    "X-Requested-With",
  ],
  // Some environments prefer 200, 204 is ok for modern clients
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
// global preflight handler
app.options("*", cors(corsOptions));




/* =========================
   Logging
========================= */
app.use(
  morgan(":method :url :status :res[content-length] - :response-time ms", {
    skip: (req) => req.url === "/health" || req.url === "/api/health",
  }),
);

/* =========================
   Body & Cookies
========================= */
// Slightly higher limit for bulk payloads; adjust if you expect larger files.
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cookieParser());
app.use(compression());

/* =========================
   Health
========================= */
const healthHandler: express.RequestHandler = (_req, res) =>
  res.json({ ok: true, service: "api", ts: new Date().toISOString() });

app.get("/health", healthHandler);
app.get("/api/health", healthHandler);

/* =========================
   Daily Sales namespace
   NOTE: keep order — dailySalesRouter is primary.
   We only mount the explicit '/api/daily-sales/shifts' alias if
   dailySalesRouter does not already expose /shifts routes internally.
========================= */

/**
 * Inspect an Express Router to see if it contains any route layer
 * paths that start with a given prefix (e.g., '/shifts').
 *
 * This function is intentionally defensive — Express Router internal
 * shapes vary by version (layer.route, layer.name === 'router', layer.regexp).
 */
function routerContainsPrefix(router: any, prefix: string): boolean {
  if (!router || !Array.isArray(router.stack)) return false;
  for (const layer of router.stack) {
    // route-level entries: layer.route.path (string or array)
    if (layer && layer.route && layer.route.path) {
      const p = layer.route.path;
      if (typeof p === "string" && p.startsWith(prefix)) return true;
      if (Array.isArray(p) && p.some((pp) => typeof pp === "string" && pp.startsWith(prefix)))
        return true;
    }
    // nested router: the regexp may include the mount path
    if (layer && layer.name === "router" && layer.regexp) {
      try {
        const re = String(layer.regexp);
        if (re.includes(prefix)) return true;
      } catch {
        // ignore
      }
    }
    // older Express versions may store path on layer.handle?.stack or layer?.path
    if (layer && layer.path && typeof layer.path === "string" && layer.path.startsWith(prefix))
      return true;
  }
  return false;
}

const dailySalesHandler: any = (dailySalesRouter as any)?.default ?? dailySalesRouter;

app.use("/api/daily-sales", dailySalesHandler);

// Only mount the explicit compatibility alias if dailySalesRouter doesn't already cover it
if (!routerContainsPrefix(dailySalesRouter as any, "/shifts")) {
  const shiftsHandler: any = (shiftsRouter as any)?.default ?? shiftsRouter;
  app.use("/api/daily-sales/shifts", shiftsHandler);
} else {
  console.info("dailySalesRouter already exposes '/shifts' — skipping duplicate alias mount.");
}

/* =========================
   OpenAPI (raw + UI)
========================= */
app.get("/api/openapi.json", (_req, res) => res.json(openapiSpec));
app.get("/api/docs-json", (_req, res) => res.json(openapiSpec));

app.use(
  "/api/docs",
  swaggerUi.serve,
  swaggerUi.setup(openapiSpec, {
    explorer: true,
    customSiteTitle: "GlobeKitchen API Docs",
  }),
);

/* =========================
   Application routes
   - This mounts other /api routes (auth, users, etc.)
========================= */
const routesHandler: any = (routes as any)?.default ?? routes;
// ✅ PUBLIC FIELD DISPATCH PRINT FIRST
app.use("/api/field-dispatch", fieldDispatchPrintRouter);

// 🔐 EVERYTHING ELSE
app.use("/api", routesHandler);


/* =========================
   404 fallback
========================= */
app.use((req, res) => {
  res.status(404).json({ error: "Not Found", path: req.url });
});

/* =========================
   Error Handling
========================= */
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    // body parser JSON parse errors
    if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
      return res
        .status(400)
        .json({ error: "invalid_json", detail: err.message ?? "Bad JSON" });
    }

    // CORS blocked origin
    if (err?.message && /CORS: origin not allowed/i.test(err.message)) {
      return res.status(403).json({
        error: "cors_blocked_origin",
        detail:
          process.env.NODE_ENV === "production"
            ? undefined
            : `Origin not allowed by server CORS. Allowed: ${allowlist.join(", ")}`,
      });
    }

    // fallback internal error
    return res.status(500).json({
      error: "internal_error",
      detail:
        process.env.NODE_ENV === "production"
          ? undefined
          : err?.message || String(err),
    });
  },
);

export default app;
