// apps/web/app/(pos)/layout.tsx
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { makeApi } from "@/lib/apiClient";

export default function PosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  useEffect(() => {
    const api = makeApi();

    api
      .get("/auth/me")
      .catch(() => {
        router.replace("/login");
      });
  }, [router]);

  return <>{children}</>;
}
