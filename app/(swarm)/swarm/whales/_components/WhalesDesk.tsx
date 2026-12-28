"use client";

import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import WhaleWatch from "./WhaleWatch";

export default function WhalesDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<{ whales: WhaleView }>("whales");
  return data ? <WhaleWatch view={data.whales} base={base} /> : <Waiting failed={failed} tall={[600, 600]} />;
}
