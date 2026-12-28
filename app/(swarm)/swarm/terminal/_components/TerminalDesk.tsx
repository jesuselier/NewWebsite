"use client";

import type { TermView } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import Terminal from "./Terminal";

export default function TerminalDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<{ view: TermView; whales: WhaleView }>("terminal");
  return data ? <Terminal view={data.view} whales={data.whales} base={base} /> : <Waiting failed={failed} tall={[512, 512, 424, 424]} />;
}
