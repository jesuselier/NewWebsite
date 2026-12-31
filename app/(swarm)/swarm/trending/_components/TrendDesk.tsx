"use client";

import type { TrendDeskPage } from "@/lib/hub/trendPage";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting from "../../_member/Waiting";
import TrendBoard from "./TrendBoard";

export default function TrendDesk({ base, terminal }: { base: string; terminal: string }) {
  const { data, failed } = useDesk<TrendDeskPage>("trending");
  return data ? <TrendBoard page={data} base={base} terminal={terminal} /> : <><Title name="Trending" /><Waiting failed={failed} tall={[600, 600]} /></>;
}
