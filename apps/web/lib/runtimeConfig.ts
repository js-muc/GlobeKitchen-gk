export const API_BASE =
  process.env.NEXT_PUBLIC_CORE_API ??
  (() => {
    throw new Error("NEXT_PUBLIC_CORE_API is not set");
  })();
