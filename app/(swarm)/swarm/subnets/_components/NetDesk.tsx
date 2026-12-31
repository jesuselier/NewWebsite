"use client";

import type { NetTableView } from "@/lib/hub/netTable";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting from "../../_member/Waiting";
import NetTable from "./NetTable";

/** The members' table of every subnet, once its numbers are there (sources-desk.ts). */
export default function NetDesk({ base, first }: { base: string; first: "prices" | "score" }) {
  const { data, failed } = useDesk<NetTableView>("subnets");
  return data ? <NetTable page={data} base={base} first={first} /> : <><Title name="Subnets" /><Waiting failed={failed} tall={[900]} /></>;
}
