"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Asks the server for the page again (router.refresh(): the cached page's data, no new endpoint and no source call
 * from the browser). Shown only on panels whose data is stale or unavailable.
 */
export default function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="refresh" onClick={() => start(() => router.refresh())} disabled={pending}>
      {pending ? "Refreshing" : "Refresh"}
    </button>
  );
}
