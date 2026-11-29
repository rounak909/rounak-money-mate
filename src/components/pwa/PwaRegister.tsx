"use client";

import { useEffect } from "react";

/**
 * Registers the lightweight Money Mate service worker on client mount when supported.
 */
export function PwaRegister() {
  useEffect(() => {
    try {
      if (
        typeof window === "undefined" ||
        typeof navigator === "undefined" ||
        !("serviceWorker" in navigator) ||
        !window.isSecureContext
      ) {
        return;
      }

      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Ignore registration issues in unsupported or restricted browsers.
        });
    } catch {
      // Guard against WebViews where accessing serviceWorker throws.
    }
  }, []);

  return null;
}
