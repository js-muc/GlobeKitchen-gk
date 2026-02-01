// apps/web/lib/date.ts

/**
 * Local YYYY-MM-DD (works across timezones in a stable way).
 */
export function todayYmd(): string {
  return new Date().toLocaleDateString("en-CA");
}
