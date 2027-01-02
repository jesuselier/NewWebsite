"use client";

import { compactUsd, moveTone, signedPct } from "@/lib/hub/format";
import { changeNow, priceText, SPANS, type OverviewItem } from "@/lib/hub/subnetView";
import Logo from "../../subnets/_components/Logo";
import Shape from "../../subnets/_components/Shape";
import { useNow } from "../../subnets/_components/useNow";

/** One of the biggest subnets: its price, changes and market cap move with the live feed, as the price above them does. */
export default function SubnetRow({ x, href, taoUsd, at }: { x: OverviewItem; href: string; taoUsd: number; at: number }) {
  const now = useNow(x.n, { tao: x.px, taoUsd, at });
  const then = x.px === null ? null : x.px * taoUsd;
  return (
    <tr>
      <th scope="row">
        <a href={href}>
          <Logo netuid={x.n} name={x.name} logo={x.logo} size={36} />
          <span>{x.name}</span>
        </a>
      </th>
      <td className="sp-px">{now.usd === null ? "" : priceText(now.usd, "usd")}</td>
      {SPANS.map((s, i) => {
        const c = changeNow(x.usd.sp[i]?.[2], then, now.usd);
        return <td key={s} className={`sp-c${i}`}>{c === null ? null : <b className={moveTone(c, 1)}>{signedPct(c, 1)}</b>}</td>;
      })}
      <td className="sp-cap">{x.cap === null || !then || now.usd === null ? "" : compactUsd((x.cap * taoUsd * now.usd) / then)}</td>
      <td className="sp-sh">{x.usd.shape ? <Shape shape={x.usd.shape} label={`${x.name}, the last 30 days`} /> : null}</td>
    </tr>
  );
}
