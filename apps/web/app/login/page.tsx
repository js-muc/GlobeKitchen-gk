// apps/web/app/login/page.tsx
"use client";

import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { login as legacyLogin, parseError, setAuthToken, getAuthToken } from "@/lib/api";
import { useRouter } from "next/navigation";
import Image from "next/image";


// Schema (keeps original behaviour, small UX tightening)
const schema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(3, "Password is too short"),
});
type FormData = z.infer<typeof schema>;

// Approximate login response shape — keeps logic but avoids `any`
type LoginResponse = {
  token?: string | null;
  [key: string]: unknown;
};

// Preserve original dev fallback behaviour for API base
const RAW_BASE = (process.env.NEXT_PUBLIC_CORE_API as string) || "http://localhost:4000/api";
const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, "")
  : `${RAW_BASE.replace(/\/$/, "")}/api`;

/**
 * Call /auth/me with credentials included so cookie-based sessions are validated.
 * Throws on non-OK.
 */
async function fetchMeWithCredentials(): Promise<any> {
  const res = await fetch(`${API_BASE}/auth/me`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(body || `HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * POST /auth/login using credentials: include (cookie-first).
 * Returns parsed JSON when available (server may only set HttpOnly cookie and return no token).
 */
async function fetchLoginWithCredentials(email: string, password: string): Promise<LoginResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }

  // server sometimes returns JSON, sometimes only cookies — attempt parse
  const json = await res.json().catch(() => ({}));
  return json as LoginResponse;
}

export default function LoginPage() {
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: "admin@example.com", password: "admin123" },
  });

  const [serverError, setServerError] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [checking, setChecking] = useState(true);

  // If already authenticated (cookie or token), redirect — preserves original behaviour
  useEffect(() => {
    (async () => {
      try {
        await fetchMeWithCredentials();
        router.replace("/dashboard");
      } catch {
        // not logged in -> stay
      } finally {
        setChecking(false);
      }
    })();
  }, [router]);

  const onSubmit = async (values: FormData) => {
    setServerError(null);

    try {
      // 1) Try existing helper first (keeps original app logic where lib/api.login may return a token)
      let res: LoginResponse | null = null;
      try {
        // Call legacy helper; if it returns a token we use it.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const maybe = (await legacyLogin(values.email, values.password)) as any;
        res = maybe ?? null;
      } catch {
        // ignore and fallback
        res = null;
      }

      // 2) If legacy helper didn't return a token, do explicit credentials-based POST
      if (!res || !res.token) {
        const credResp = await fetchLoginWithCredentials(values.email, values.password);

        if (credResp && (credResp as LoginResponse).token) {
          // persist token for cross-origin calls if the backend returned it
          setAuthToken((credResp as LoginResponse).token!);
        }

        // Verify session (cookie or token). If cookie was set, this confirms login.
        await fetchMeWithCredentials();
      } else {
        // legacyLogin returned token; persist and do a defensive me-check with credentials included
        if (res.token) setAuthToken(res.token);
        try {
          await fetchMeWithCredentials();
        } catch {
          // ignore — token presence is acceptable even if me() with credentials fails
        }
      }

      // success -> go dashboard
      router.push("/dashboard");
    } catch (e: unknown) {
      const msg = parseError(e, "");

      if (
        msg.includes("invalid_credentials") ||
        msg.includes("Invalid credentials") ||
        msg.includes("401")
     ) {
       setServerError("Incorrect email or password. Please try again.");
      } else {
        setServerError("Unable to sign in right now. Please try again.");
      }
    }

  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      <div className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid w-full gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center">
          <section className="hidden md:block">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand/5 px-3 py-1 text-xs font-medium text-brand">
              <span className="h-2 w-2 rounded-full bg-brand" />
              Globe Organic Kitchen • Admin
            </div>
            <h1 className="mb-3 text-3xl font-semibold tracking-tight text-slate-900">
              Welcome back,
              <span className="block text-lg font-normal text-slate-500">
                manage your daily sales, stock and payroll in one place.
              </span>
            </h1>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>• Secure login with cookies / tokens.</li>
              <li>• Works with your existing GlobeKitchen backend.</li>
              <li>• Mobile-friendly dashboard for quick checks.</li>
            </ul>
          </section>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="w-full max-w-sm justify-self-center space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:max-w-md"
            aria-labelledby="loginTitle"
            aria-busy={isSubmitting || checking}
            noValidate
          >
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand/5 border border-brand/10">
                <Image
                 src="/logo.png"
                 alt="Globe Organic Kitchen"
                 width={40}
                 height={40}
                 priority
                />
              </div>

              <div>
                <p id="loginTitle" className="font-semibold leading-5">
                  Globe Organic Kitchen
                </p>
                <p className="text-xs text-gray-500 -mt-0.5">Admin Sign In</p>
              </div>
            </div>

            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand/60"
                aria-invalid={!!errors.email || undefined}
                disabled={isSubmitting || checking}
                {...register("email", {
                  onChange: () => setServerError(null),
                })}
                required
              />
              {errors.email && (
                <p className="mt-1 text-sm text-rose-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPw ? "text" : "password"}
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 pr-16 text-sm outline-none focus:ring-2 focus:ring-brand/60"
                  aria-invalid={!!errors.password || undefined}
                  disabled={isSubmitting || checking}
                  {...register("password", {
                    onChange: () => setServerError(null),
                  })}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                  aria-label={showPw ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  {showPw ? "Hide" : "Show"}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-sm text-rose-600">{errors.password.message}</p>
              )}
            </div>

            {serverError && (
              <div
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                role="alert"
              >
               {serverError}
              </div>
            )}


            <button
              type="submit"
              disabled={isSubmitting || checking}
              className="w-full rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              {isSubmitting ? "Signing in..." : checking ? "Checking session…" : "Sign in"}
            </button>

            <p className="text-center text-xs text-gray-500">
              Use your admin credentials. Cookies must be enabled.
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
