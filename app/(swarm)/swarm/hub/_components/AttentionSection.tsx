import type { ReactNode } from "react";
import {
  CYCLE,
  CYCLE_ALT,
  CYCLE_HOW,
  CYCLE_NEXT,
  LAW_BY,
  LAW_HOW,
  ROUND_TRIP_TICKS,
  RUNS,
  RUN_UP_TICKS,
  SRC_LABEL,
  THE_LAW,
  cycleList,
  liveRuns,
  proofHow,
  proofRows,
  proofTable,
  proofTiles,
  wrap,
} from "@/lib/hub/attention";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import HowTo, { ChartMore } from "./charts/HowTo";
import { TableIcon } from "./charts/Icons";
import StatTiles from "./charts/StatTiles";
import TableView from "./charts/TableView";
import PanelShell from "./PanelShell";
import Section from "./Section";

// also what a read that no longer lists either perp shows (Hyperliquid delists perps): "no current mark", not "not read"
const PROOF_DOWN = "Unavailable. Hyperliquid has no current AXS or GALA mark, so no round trips are shown.";

/**
 * The Attention Cycle, the hub's last section: Jesus Martinez's thesis (his pinned X Article of Aug 7 2026) explained
 * with as few words as possible. The cycle (full): an inline SVG loop of the thesis spine's six moves, labels of at
 * most 6 words, its text equivalent an ordered list behind the list icon. The Law (half): the one quoted line,
 * verbatim, the only full sentence outside the disclosures. The 2021 proof (half): Activision against AXS and GALA,
 * every multiple with its round trip on the same tile (the canon's both-halves rule), then two small bar charts with
 * their own axes, the run up on a log scale and the round trip, which picture the tiles without repeating numbers.
 * The cycle and the Law are fixed facts (lib/hub/attention.ts): plain frames in the hub's panel classes, no freshness
 * state. The proof's AXS and GALA round trips run to their live Hyperliquid marks (the page's marks read, hub-marks-v3,
 * measured to its time, which the chips, the table and the info line show), so that panel is a PanelShell on the
 * marks' bands: muted with its age and Refresh when stale, Unavailable when too old or when neither mark could be read
 * (never a guessed price). The section shows no "Updated" stamp. The section title carries the aperture mark,
 * unchanged, at 28 px (charts-attention.css). Server component; nothing focusable but the disclosure buttons (and the
 * proof's Refresh button while its marks are not fresh).
 */
export default function AttentionSection({ marks, renderedAt }: { marks: SourceResult<MarksData>; renderedAt: number }) {
  const read = marks.ok ? marks : null;
  // a run's perp missing from a good read (delisted, or its row unreadable) drops that run until it is back: logged
  for (const run of read ? RUNS : []) {
    if (run.perp && read && !read.data.coins.some((c) => c.coin === run.perp)) console.warn(`[hub] attention: the marks read has no ${run.perp} mark`);
  }
  const rows = proofRows(liveRuns(read ? read.data.coins : null, read ? read.asOf : null));
  // the panel's time is the marks read's, while at least one live round trip came from it
  const proofAsOf = read && rows.some((r) => r.run.after.at !== undefined) ? read.asOf : null;
  return (
    <Section
      id="attention"
      title={
        <span className="ac-h">
          {/* the segment mark, a small vector file in its own colours (never recoloured): next/image adds nothing */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ac-mark" src="/brand/swarm/ac-mark-small.svg" alt="" width={28} height={28} />
          <span>The Attention Cycle</span>
        </span>
      }
      updated={null}
    >
      <Panel id="ac-cycle" title="The cycle" src={SRC_LABEL.cycle} width="full" className="ac-cyc">
        <figure className="c-body" aria-labelledby="ac-cycle-t">
          <div className="ac-fig">
            <CycleSvg d={ring({ r: 130, nr: 17, fl: 15, fe: 13, lw: 260 })} v="w" />
            <CycleSvg d={ring({ r: 96, nr: 15, fl: 14, fe: 12, lw: 168 })} v="m" />
            <CycleSvg d={column()} v="n" />
          </div>
          <ChartMore
            how={<HowTo items={CYCLE_HOW} />}
            table={
              <details className="tv ac-list">
                <summary className="p-tool" aria-label="Show as list" title="Show as list">
                  <TableIcon />
                </summary>
                <ol className="ac-ol">
                  {cycleList().map((it) => (
                    <li key={it.term}>
                      <b>{it.term}</b> {it.text}
                    </li>
                  ))}
                </ol>
              </details>
            }
          />
        </figure>
      </Panel>
      <Panel id="ac-law" title="The Law" width="half" className="ac-lawp">
        <div className="c-body">
          <figure className="ac-q">
            <blockquote className="ac-law">{THE_LAW}</blockquote>
            <figcaption className="ac-by">
              {LAW_BY.name}, <cite>{LAW_BY.work}</cite>, {LAW_BY.date}
            </figcaption>
          </figure>
          <ChartMore how={<HowTo items={LAW_HOW} />} />
        </div>
      </Panel>
      <PanelShell
        id="ac-proof"
        title="The 2021 proof"
        src={SRC_LABEL.proof}
        source="marks"
        asOf={proofAsOf}
        renderedAt={renderedAt}
        unavailableText={PROOF_DOWN}
        className="c-chart half ac-proof"
      >
        <figure className="c-body" aria-labelledby="ac-proof-t">
          <div className="c-top">
            <StatTiles items={proofTiles(rows)} />
          </div>
          <ProofBars rows={rows} />
          <ChartMore
            how={<HowTo items={proofHow(rows)} />}
            table={
              <TableView
                caption="The 2021 proof: each run up with its round trip"
                columns={[{ label: "Asset" }, { label: "Run up" }, { label: "Round trip" }]}
                rows={proofTable(rows)}
              />
            }
          />
        </figure>
      </PanelShell>
    </Section>
  );
}

/**
 * A static panel in the hub's panel classes (PanelShell's markup without the freshness machinery these fixed facts
 * do not need): the header (the bold title, id `${id}-t`; the source label), then the body, a size container whose
 * info and table disclosures put their icons in the header (hub.css "panel tools").
 */
function Panel(props: { id: string; title: string; src?: string; width: "full" | "half"; className: string; children: ReactNode }) {
  const t = `${props.id}-t`;
  return (
    <section className={`panel c-chart ${props.width} ${props.className}`} id={props.id} aria-labelledby={t}>
      <div className="p-head">
        <h3 className="p-title" id={t}>
          {props.title}
        </h3>
        {props.src ? <p className="p-meta ac-src">{props.src}</p> : null}
      </div>
      <div className="p-body">{props.children}</div>
    </section>
  );
}

/**
 * The 2021 proof's bars: two small charts, each titled and with its own axis, the run up on a log scale (1x, 100x,
 * 10,000x) and the round trip on 0 to -100%; side by side on a wide panel, one under the other on a phone. The bars
 * carry no numbers: the tiles above (and the table) give them, so nothing is said twice.
 */
function ProofBars({ rows }: { rows: ReturnType<typeof proofRows> }) {
  const pct = (f: number) => `${(f * 100).toFixed(1)}%`;
  const chart = (kind: "up" | "down", title: string, ticks: readonly string[]) => (
    <div className={`ac-blk ${kind}`}>
      <div className="ac-bh">
        <span className={`ac-sw ${kind}`} />
        {title}
      </div>
      {rows.map((r) => (
        <div className={`ac-row ${r.kind}`} key={r.id}>
          <span className="ac-nm">{r.name}</span>
          <span className={`ac-tr ${kind}`}>
            <span className={`ac-b ${kind}`} style={{ width: pct(kind === "up" ? r.upFrac : r.downFrac) }} />
          </span>
        </div>
      ))}
      <div className="ac-row ac-ticks">
        <span className={`ac-tk ${kind}`}>
          {ticks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </span>
      </div>
    </div>
  );
  // the tiles and the table carry the numbers for assistive tech; this is their picture
  return (
    <div className="ac-bars" aria-hidden="true">
      {chart("up", "Run up, log scale", RUN_UP_TICKS)}
      {chart("down", "Round trip", ROUND_TRIP_TICKS)}
    </div>
  );
}

// ---------- the cycle diagram: three server-drawn variants, one shown by the panel body's width ----------

type Txt = { x: number; y: number; a: "start" | "middle" | "end"; c: string; s: string; fs: number };
type Diagram = {
  w: number;
  h: number;
  nodes: { x: number; y: number; r: number; n: number; tone?: "up" | "down" }[];
  lines: { d: string; next?: boolean }[];
  heads: { d: string; next?: boolean }[];
  texts: Txt[];
};

// average glyph width in em, a safe upper bound for Hanken Grotesk (measured: 0.44 for a 600 label, 0.48 for a 400 line)
const LABEL_EM = 0.5;
const EX_EM = 0.5;

/** A step's text block: its label lines, then its 2021 line(s), with each line's offset from the block top. */
function block(label: string, ex: string, fl: number, fe: number, lw: number) {
  const ll = wrap(label, Math.floor(lw / (fl * LABEL_EM)));
  const el = ex ? wrap(ex, Math.floor(lw / (fe * EX_EM))) : [];
  const lhL = Math.round(fl * 1.25);
  const lhE = Math.round(fe * 1.36);
  const items = [
    ...ll.map((s, i) => ({ s, c: "ac-tl", fs: fl, dy: lhL * i + lhL * 0.78 })),
    ...el.map((s, i) => ({ s, c: "ac-te", fs: fe, dy: ll.length * lhL + 4 + lhE * i + lhE * 0.78 })),
  ];
  return { h: ll.length * lhL + (el.length ? 4 + el.length * lhE : 0), lhL, items };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** An arrowhead whose tip is at (x, y), pointing along the unit vector (ux, uy). */
function head(x: number, y: number, ux: number, uy: number): string {
  const bx = x - 8 * ux;
  const by = y - 8 * uy;
  return `M${r1(x)} ${r1(y)}L${r1(bx - 4.5 * uy)} ${r1(by + 4.5 * ux)}L${r1(bx + 4.5 * uy)} ${r1(by - 4.5 * ux)}Z`;
}

/**
 * The loop: six nodes on a circle, clockwise from the upper left (the 2021 sequence in order), labels outside it (the
 * top pair's labels end level with their nodes and the bottom pair's start there, so no line runs over an arc), and
 * the hand-off from the round trip back to the start in text colour, named in the middle.
 */
function ring(o: { r: number; nr: number; fl: number; fe: number; lw: number }): Diagram {
  const pad = 8;
  const gap = 12;
  const deg = [-120, -60, 0, 60, 120, 180];
  const blocks = CYCLE.map((s) => block(s.label, s.ex, o.fl, o.fe, o.lw));
  const s60 = Math.sin(Math.PI / 3);
  const lift = o.nr * 0.6;
  const top = Math.max(blocks[0].h, blocks[1].h) - lift;
  const bottom = Math.max(blocks[3].h, blocks[4].h) - lift;
  const cy = pad + Math.max(top, o.nr) + o.r * s60;
  const h = Math.ceil(cy + o.r * s60 + Math.max(bottom, o.nr) + pad);
  const w = 2 * (o.r + o.nr + gap + o.lw) + 2 * pad;
  const cx = w / 2;
  const at = (a: number) => ({ x: cx + o.r * Math.cos((a * Math.PI) / 180), y: cy + o.r * Math.sin((a * Math.PI) / 180) });
  const nodes = CYCLE.map((s, i) => ({ ...at(deg[i]), r: o.nr, n: s.n, tone: s.tone }));
  const texts: Txt[] = [];
  CYCLE.forEach((_, i) => {
    const p = nodes[i];
    const b = blocks[i];
    const right = p.x > cx + 1;
    const x = right ? p.x + o.nr + gap : p.x - o.nr - gap;
    const y0 = p.y < cy - 1 ? p.y + lift - b.h : p.y > cy + 1 ? p.y - lift : p.y - b.h / 2;
    for (const it of b.items) texts.push({ x: r1(x), y: r1(y0 + it.dy), a: right ? "start" : "end", c: it.c, s: it.s, fs: it.fs });
  });
  // the middle: where it goes next
  const mid = block(CYCLE_NEXT.label, CYCLE_NEXT.ex, o.fl, o.fe, 2 * (o.r - o.nr) - 30);
  for (const it of mid.items) texts.push({ x: r1(cx), y: r1(cy - mid.h / 2 + it.dy), a: "middle", c: it.c === "ac-tl" ? "ac-tn" : it.c, s: it.s, fs: it.fs });
  const lines: Diagram["lines"] = [];
  const heads: Diagram["heads"] = [];
  const d = (o.nr + 5) / o.r;
  for (let i = 0; i < 6; i++) {
    const a0 = (deg[i] * Math.PI) / 180 + d;
    const tip = (deg[(i + 1) % 6] + (i === 5 ? 360 : 0)) * (Math.PI / 180) - d;
    const a1 = tip - 6 / o.r;
    const p0 = { x: cx + o.r * Math.cos(a0), y: cy + o.r * Math.sin(a0) };
    const p1 = { x: cx + o.r * Math.cos(a1), y: cy + o.r * Math.sin(a1) };
    const pt = { x: cx + o.r * Math.cos(tip), y: cy + o.r * Math.sin(tip) };
    const next = i === 5;
    lines.push({ d: `M${r1(p0.x)} ${r1(p0.y)}A${o.r} ${o.r} 0 0 1 ${r1(p1.x)} ${r1(p1.y)}`, next });
    heads.push({ d: head(pt.x, pt.y, -Math.sin(tip), Math.cos(tip)), next });
  }
  return { w, h, nodes, lines, heads, texts };
}

/**
 * Phones: the same six steps down a column, an arrow between each, and the hand-off dropping from the round trip and
 * running back up the left edge into the first step.
 */
function column(): Diagram {
  const w = 272;
  const pad = 6;
  const nx = 44;
  const nr = 14;
  const fl = 14;
  const fe = 12.5;
  const lx = nx + nr + 12;
  const lw = w - lx - 4;
  const blocks = [...CYCLE.map((s) => block(s.label, s.ex, fl, fe, lw)), block(CYCLE_NEXT.label, CYCLE_NEXT.ex, fl, fe, lw)];
  const ys: number[] = [];
  let bottom = pad;
  blocks.forEach((b, i) => {
    const first = Math.max(pad + nr, pad + b.lhL / 2);
    const y = i === 0 ? first : Math.max(bottom + 18 + b.lhL / 2, ys[i - 1] + 2 * nr + 22);
    ys.push(y);
    bottom = y - b.lhL / 2 + b.h;
  });
  const h = Math.ceil(bottom + pad);
  const texts: Txt[] = [];
  blocks.forEach((b, i) => {
    for (const it of b.items) texts.push({ x: lx, y: r1(ys[i] - b.lhL / 2 + it.dy), a: "start", c: i === 6 && it.c === "ac-tl" ? "ac-tn" : it.c, s: it.s, fs: it.fs });
  });
  const nodes = CYCLE.map((s, i) => ({ x: nx, y: ys[i], r: nr, n: s.n, tone: s.tone }));
  const lines: Diagram["lines"] = [];
  const heads: Diagram["heads"] = [];
  for (let i = 0; i < 5; i++) {
    const tip = ys[i + 1] - nr - 4;
    lines.push({ d: `M${nx} ${r1(ys[i] + nr + 4)}V${r1(tip - 6)}` });
    heads.push({ d: head(nx, tip, 0, 1) });
  }
  // the hand-off: down from step 6 to its own label's line, left, up the edge, right into step 1
  const yn = ys[6];
  const lx0 = pad + 1;
  const k = 8;
  const tipX = nx - nr - 4;
  lines.push({
    d: `M${nx} ${r1(ys[5] + nr + 4)}V${r1(yn - k)}Q${nx} ${r1(yn)} ${nx - k} ${r1(yn)}H${lx0 + k}Q${lx0} ${r1(yn)} ${lx0} ${r1(yn - k)}V${r1(ys[0] + k)}Q${lx0} ${r1(ys[0])} ${lx0 + k} ${r1(ys[0])}H${tipX - 6}`,
    next: true,
  });
  heads.push({ d: head(tipX, ys[0], 1, 0), next: true });
  return { w, h, nodes, lines, heads, texts };
}

/** One variant of the diagram (w wide, m mid, n narrow); CSS shows the one that fits the panel body. */
function CycleSvg({ d, v }: { d: Diagram; v: "w" | "m" | "n" }) {
  return (
    <svg
      className={`ac-svg acv-${v}`}
      viewBox={`0 0 ${d.w} ${d.h}`}
      width={d.w}
      height={d.h}
      role="img"
      aria-label={CYCLE_ALT}
      focusable="false"
    >
      {d.lines.map((l, i) => (
        <path key={`l${i}`} className={l.next ? "ac-arc next" : "ac-arc"} d={l.d} />
      ))}
      {d.heads.map((l, i) => (
        <path key={`h${i}`} className={l.next ? "ac-head next" : "ac-head"} d={l.d} />
      ))}
      {d.nodes.map((n) => (
        <g key={n.n} className={n.tone ? `ac-node ${n.tone}` : "ac-node"}>
          <circle cx={r1(n.x)} cy={r1(n.y)} r={n.r} />
          <text x={r1(n.x)} y={r1(n.y)} dy="0.35em" textAnchor="middle">
            {n.n}
          </text>
        </g>
      ))}
      {d.texts.map((t, i) => (
        <text key={`t${i}`} className={t.c} x={t.x} y={t.y} textAnchor={t.a} fontSize={t.fs}>
          {t.s}
        </text>
      ))}
    </svg>
  );
}
