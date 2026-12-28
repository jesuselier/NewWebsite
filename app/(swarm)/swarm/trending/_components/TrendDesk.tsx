"use client";

import type { TrendPage } from "@/lib/hub/trendPage";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import TrendBoard from "./TrendBoard";

export default function TrendDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<TrendPage>("trending");
  return data ? <TrendBoard page={data} base={base} /> : <Waiting failed={failed} tall={[600, 600]} />;
}
