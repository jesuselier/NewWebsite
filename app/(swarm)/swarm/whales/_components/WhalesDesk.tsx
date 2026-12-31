"use client";

import type { NetRow } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting from "../../_member/Waiting";
import WhaleWatch from "./WhaleWatch";

export default function WhalesDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<{ whales: WhaleView; rows: NetRow[] }>("whales");
  return data ? <WhaleWatch view={data.whales} rows={data.rows} base={base} /> : <><Title name="Whale Watch" /><Waiting failed={failed} tall={[600, 600]} /></>;
}
