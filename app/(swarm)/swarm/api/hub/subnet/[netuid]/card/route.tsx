import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { monogram } from "@/lib/hub/bittensorScreener";
import { signedPct } from "@/lib/hub/format";
import { logoPng } from "@/lib/hub/sources-logo";
import { getSubnetOverview } from "@/lib/hub/sources-subnet-pages";
import { unpackShape } from "@/lib/hub/subnetCandles";
import { sameNameAsUs } from "@/lib/hub/subnetPages";
import { priceText, SPANS } from "@/lib/hub/subnetView";

// The picture X, Discord and the others show when a subnet's page is shared (Dec 27, 2026): its name, its price now, how
// it moved, 30 days of candles and the time they were read, so a picture kept for a week still says what it shows. The
// numbers are the page's own (every source cached), drawn on the server and kept 10 minutes at the CDN. Its fonts are the
// site's own two, as TTF (the renderer reads no WOFF2).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const W = 1200;
const H = 630;
const UP = "#35B4A7";
const DOWN = "#C25E53";
const font = (file: string) => readFile(join(process.cwd(), "lib/hub/fonts", file));

/** 30 daily candles over the picture's lower half. */
function candles(shape: string): string {
  const all = unpackShape(shape);
  const w = W / Math.max(1, all.length);
  const [top, high] = [22, 262];
  const y = (v: number) => (top + high - (v / 64) * high).toFixed(1);
  const marks = all.map((c, i) => {
    if (!c) return "";
    const [o, h, l, e] = c;
    const up = e >= o;
    const x = i * w + w / 2;
    const body = Math.max(3, (Math.abs(e - o) / 64) * high);
    return `<g fill="${up ? UP : DOWN}"><rect x="${(x - 1.5).toFixed(1)}" y="${y(h)}" width="3" height="${Math.max(3, ((h - l) / 64) * high).toFixed(1)}"/><rect x="${(x - w * 0.34).toFixed(1)}" y="${y(Math.max(o, e))}" width="${(w * 0.68).toFixed(1)}" height="${body.toFixed(1)}" rx="3"/></g>`;
  });
  return `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="306" viewBox="0 0 ${W} 306">${marks.join("")}</svg>`).toString("base64")}`;
}

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid } = await ctx.params;
  if (!/^[1-9]\d{0,4}$/.test(netuid)) return new Response(null, { status: 404 });
  const { items, taoUsd } = await getSubnetOverview();
  const x = items.find((s) => s.n === Number(netuid));
  if (!x || x.px === null || taoUsd === null) return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });
  const [logo, mark, display, body, bold] = await Promise.all([
    logoPng(x.n),
    readFile(join(process.cwd(), "public/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg")),
    font("bricolage-grotesque-800.ttf"),
    font("host-grotesk-500.ttf"),
    font("host-grotesk-700.ttf"),
  ]);
  const moves = SPANS.flatMap((k, i) => {
    const d = x.usd.sp[i]?.[2];
    return d === undefined ? [] : [{ label: { "1d": "24 hours", "7d": "7 days", "30d": "30 days" }[k], d }];
  });
  const when = new Date().toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  const nameSize = x.name.length > 22 ? 48 : x.name.length > 13 ? 64 : 84;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#0B0B0D", color: "#EEEBE4", fontFamily: "Host" }}>
        <div style={{ display: "flex", position: "absolute", top: 0, left: 0, width: W, height: H, background: `radial-gradient(circle at 78% 0%, ${(moves[0]?.d ?? 0) >= 0 ? "rgba(53,180,167,.26)" : "rgba(194,94,83,.26)"}, rgba(11,11,13,0) 62%)` }} />
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a picture, not a page */}
        <img src={candles(x.usd.shape)} width={W} height={306} style={{ position: "absolute", left: 0, bottom: 58 }} />
        <div style={{ display: "flex", position: "absolute", left: 56, right: 56, top: 44, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
              <img src={logo} width={92} height={92} style={{ borderRadius: 46, background: "#EEEBE4" }} />
            ) : (
              <div style={{ display: "flex", width: 92, height: 92, borderRadius: 46, background: "#815AAB", color: "#fff", alignItems: "center", justifyContent: "center", fontSize: 42, fontWeight: 700 }}>{monogram(x.name)}</div>
            )}
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 26 }}>
              <div style={{ display: "flex", maxWidth: 740, fontFamily: "Bricolage", fontWeight: 800, fontSize: nameSize, lineHeight: 1.05, letterSpacing: -1.5 }}>{x.name}</div>
              <div style={{ display: "flex", marginTop: 8, fontSize: 27, color: "#A9A59B" }}>{sameNameAsUs(x.name) ? `Bittensor subnet ${x.n}. Not the Swarm trading group` : `Bittensor subnet ${x.n}`}</div>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
          <img src={`data:image/svg+xml;base64,${mark.toString("base64")}`} width={204} height={62} />
        </div>
        <div style={{ display: "flex", position: "absolute", left: 56, right: 56, top: 172, alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontFamily: "Bricolage", fontWeight: 800, fontSize: 112, lineHeight: 1, letterSpacing: -4 }}>{priceText(x.px * taoUsd, "usd")}</div>
          <div style={{ display: "flex", marginBottom: 4 }}>
            {moves.map((m) => (
              <div key={m.label} style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", marginLeft: 40 }}>
                <div style={{ display: "flex", fontSize: 25, color: "#A9A59B" }}>{m.label}</div>
                <div style={{ display: "flex", marginTop: 4, fontSize: 38, fontWeight: 700, color: m.d >= 0 ? "#59D3C5" : "#EC8A7C" }}>{signedPct(m.d, 1)}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", position: "absolute", left: 56, right: 56, bottom: 20, justifyContent: "space-between", fontSize: 24, color: "#A9A59B" }}>
          <span>{`30 days, one candle a day. ${when} ET`}</span>
          <span style={{ fontWeight: 700, color: "#EEEBE4" }}>joinswarm.ai/subnets</span>
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: "Bricolage", data: display, weight: 800, style: "normal" },
        { name: "Host", data: body, weight: 500, style: "normal" },
        { name: "Host", data: bold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=3600", "X-Content-Type-Options": "nosniff" },
    },
  );
}
