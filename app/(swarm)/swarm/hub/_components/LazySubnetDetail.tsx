"use client";

import { Component, Suspense, lazy, useEffect, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import type SubnetDetailView from "./SubnetDetail";

/**
 * A subnet's detail (SubnetDetail.tsx, with lib/hub/bittensorChart.ts), loaded on demand (Dec 20, 2026, speed audit).
 * The detail is never in the server HTML: it shows only once a reader opens a subnet (a screener row's Subnet button, a
 * subnet heatmap tile or bubble, a quick search choice), so its code is a chunk of its own instead of part of every
 * visit's first load. It is fetched before the first open: when the browser is idle once the screener or the subnet
 * heatmap comes within a screen of the view (usePrefetchNear), and at once when a press, a touch, a mouse or focus
 * reaches either (prefetchSubnetDetail) or the quick search opens. A detail opened with its code here is the detail
 * itself, with no Suspense round; one opened while the code is still on its way holds the hub's empty blocks in the
 * detail's box, under its id (a quick search lands its row by it), until it lands. A failed fetch (a dropped
 * connection, a deploy since the page loaded) says so in the detail's place, never taking the page down, and the next
 * open asks again.
 */
type Props = ComponentProps<typeof SubnetDetailView>;
type DetailModule = typeof import("./SubnetDetail");

let detailLoad: Promise<DetailModule> | null = null;
/** The detail's code once it is here. */
let loaded: DetailModule | null = null;
const loadDetail = () => {
  if (!detailLoad) {
    detailLoad = import("./SubnetDetail").then(
      (m) => {
        loaded = m;
        return m;
      },
      (e: unknown) => {
        detailLoad = null;
        throw e;
      },
    );
  }
  return detailLoad;
};
const Detail = { View: lazy(loadDetail) };

/** Fetches the detail's code now (a press, a touch, a mouse or focus on the screener or the subnet heatmap; the quick
 * search opening). */
export function prefetchSubnetDetail(): void {
  loadDetail().catch(() => {
    // asked again when a detail opens
  });
}

/**
 * Fetches the detail's code when the browser is idle once `ref`'s element (the screener's table, the subnet heatmap's
 * body) comes within a screen of the view: never on a visit that stays far from both (on a phone they are three and
 * four screens down), and before a reader who reaches them can tap.
 */
export function usePrefetchNear(ref: RefObject<Element | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || loaded || typeof IntersectionObserver !== "function") return;
    let idle = 0;
    let timer = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        // Safari has no requestIdleCallback: a short timeout instead
        if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(prefetchSubnetDetail, { timeout: 2000 });
        else timer = window.setTimeout(prefetchSubnetDetail, 300);
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, [ref]);
}

/** The detail's box while its code loads, or after it failed: the detail's own class, id and name. */
function Hold({ netuid, name, children }: { netuid: number; name: string; children?: ReactNode }) {
  return (
    <div className="scr-d" id={`scr-d-${netuid}`} role="region" aria-label={`SN${netuid} ${name}`} aria-busy={children ? undefined : "true"}>
      {children ?? (
        <div className="sh-wsk" aria-hidden="true">
          <div className="sh-wsk-t" />
          <div className="sh-wsk-x" />
        </div>
      )}
    </div>
  );
}

/** The detail's error boundary: its chunk failed. */
class DetailBoundary extends Component<{ netuid: number; name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // a fresh lazy view for the next open (React keeps a lazy's failure for good)
    Detail.View = lazy(loadDetail);
  }
  render() {
    return this.state.failed ? (
      <Hold netuid={this.props.netuid} name={this.props.name}>
        <p className="p-msg">Unavailable. Reload the page.</p>
      </Hold>
    ) : (
      this.props.children
    );
  }
}

/** SubnetDetail, its code loaded on demand; the same props. */
export default function SubnetDetail(props: Props) {
  const { netuid, name } = props.item;
  // chosen once per open, so the detail is never mounted twice: the code already here (the usual case, prefetched) is
  // the detail at once (a lazy view would show its fallback first, and React holds a fallback it showed for up to
  // 300 ms); else the lazy view, which holds the empty blocks until the code lands
  const [here] = useState(() => loaded);
  const View = here ? here.default : Detail.View;
  return (
    <DetailBoundary netuid={netuid} name={name}>
      <Suspense fallback={<Hold netuid={netuid} name={name} />}>
        <View {...props} />
      </Suspense>
    </DetailBoundary>
  );
}
