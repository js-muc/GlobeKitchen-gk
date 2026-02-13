"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    // Admin dashboard remains protected elsewhere.
    // Login page is disabled by design.
    router.replace("/dashboard");
  }, [router]);

  return null;
}
