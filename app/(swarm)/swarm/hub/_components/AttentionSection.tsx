import type { ReactNode } from "react";
import {
  CYCLE,
  CYCLE_ALT,
  CYCLE_HOW,
  CYCLE_NEXT,
  FORECAST_UNIT,
  GROUPS,
  LAW_BY,
  LAW_HOW,
  RUN_UP_UNIT,
  SRC_LABEL,
  THE_LAW,
  boomHow,
  boomTable,
  boomTiles,
  cycleList,
  forecastAnswer,
  forecastRows,
  proofAnswer,
  proofHow,
  proofTable,
  proofTiles,
  runUpRows,
  wrap,
} from "@/lib/hub/attention";
import AttentionForecast from "./charts/AttentionForecast";
import AttentionRunUp from "./charts/AttentionRunUp";
import HowTo, { ChartMore } from "./charts/HowTo";
import { TableIcon } from "./charts/Icons";
import StatTiles, { TileUnit } from "./charts/StatTiles";
import TableView from "./charts/TableView";
import Section from "./Section";

/**
 * The Attention Cycle, the hub's last section: Jesus Martinez's thesis (his pinned X Article of Aug 7 2026) explained
 * with as few words as possible, in the order the thesis argues it. The cycle (full): an inline SVG loop of its five
 * steps, labels of at most 6 words, its text equivalent an ordered list of the five behind the list icon (the hand-off
 * after it, unnumbered). The Law (half): the one
 * quoted line, verbatim, the only full sentence outside the disclosures. The pandemic gaming boom (half, beside the
 * Law): steps 1 to 3 in numbers, Activision in the 2019 hole, Newzoo's 2020 raise, Activision's 2021 multiple, as tiles,
 * then Newzoo's 2019 cut against its 2020 raise as a small chart. The 2021 proof (full, so its chart has room): each
 * multiple, start to 2021 peak, as tiles in two captioned groups (stocks, the safe expression; tokens, the levered
 * one) and one log scale bar chart of all six. Jesus, Dec 4 2026: the multiples only, so nothing here shows what came
 * after a peak. Every figure is a closed historical fact (lib/hub/attention.ts): plain frames in the hub's panel
 * classes, no freshness state, nothing read at run time, no "Updated" stamp. Both charts have hover, keyboard focus,
 * an info disclosure and a table view (ChartFigure, HowTo, TableView). The section title carries the aperture mark,
 * unchanged, at 28 px (charts-attention.css). Server component.
 */
export default function AttentionSection() {
  const list = cycleList();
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
                <div className="ac-lv">
                  <ol className="ac-ol">
                    {list.steps.map((it) => (
                      <li key={it.term}>
                        <b>{it.term}</b> {it.text}
                      </li>
                    ))}
                  </ol>
                  {/* the hand-off back to step 1: its own line after the five steps, not a sixth */}
                  <p className="ac-next">
                    <b>{list.next.term}</b> {list.next.text}
                  </p>
                </div>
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
      <Panel id="ac-boom" title="The pandemic gaming boom" src={SRC_LABEL.boom} width="half" className="ac-boom">
        <figure className="c-body" aria-labelledby="ac-boom-t">
          <div className="c-top">
            <StatTiles
              items={boomTiles().map((t) => ({
                label: t.label,
                value: t.pre ? (
                  <>
                    <TileUnit>{t.pre}</TileUnit> {t.value}
                  </>
                ) : (
                  t.value
                ),
                sub: t.sub,
              }))}
            />
          </div>
          <div className="c-bar">
            <p className="c-unit">{FORECAST_UNIT}</p>
          </div>
          <AttentionForecast rows={forecastRows()} title="Newzoo games market forecasts, 2019 and 2020" summary={forecastAnswer()} />
          <ChartMore
            how={<HowTo items={boomHow()} />}
            table={
              <TableView
                caption="The pandemic gaming boom, 2019 to 2021"
                columns={[{ label: "When" }, { label: "What" }, { label: "Figure" }]}
                rows={boomTable()}
              />
            }
          />
        </figure>
      </Panel>
      <Panel id="ac-proof" title="The 2021 proof" src={SRC_LABEL.proof} width="full" className="ac-proof">
        <figure className="c-body" aria-labelledby="ac-proof-t">
          <div className="c-top ac-groups">
            {GROUPS.map((g) => (
              <div className="ac-grp" key={g.group}>
                <h4 className="ac-gh">
                  <span className={`lk lk-rect k-${g.key}`} aria-hidden="true" />
                  {g.caption}
                </h4>
                <StatTiles items={proofTiles(g.group)} />
              </div>
            ))}
          </div>
          <div className="c-bar">
            <p className="c-unit">{RUN_UP_UNIT}</p>
          </div>
          <AttentionRunUp rows={runUpRows()} title="The 2021 proof" summary={proofAnswer()} />
          <ChartMore
            how={<HowTo items={proofHow()} />}
            table={
              <TableView
                caption="The 2021 proof: each run's start, peak and multiple"
                columns={[{ label: "Asset" }, { label: "Group" }, { label: "From" }, { label: "To" }, { label: "Multiple", numeric: true }]}
                rows={proofTable()}
              />
            }
          />
        </figure>
      </Panel>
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

// ---------- the cycle diagram: three server-drawn variants, one shown by the panel body's width ----------

type Txt = { x: number; y: number; a: "start" | "middle" | "end"; c: string; s: string; fs: number };
type Diagram = {
  w: number;
  h: number;
  nodes: { x: number; y: number; r: number; n: number; tone?: "up" }[];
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
const rad = (a: number) => (a * Math.PI) / 180;

/** An arrowhead whose tip is at (x, y), pointing along the unit vector (ux, uy). */
function head(x: number, y: number, ux: number, uy: number): string {
  const bx = x - 8 * ux;
  const by = y - 8 * uy;
  return `M${r1(x)} ${r1(y)}L${r1(bx - 4.5 * uy)} ${r1(by + 4.5 * ux)}L${r1(bx + 4.5 * uy)} ${r1(by - 4.5 * ux)}Z`;
}

/**
 * The loop: the five steps evenly round a circle (72 degrees apart), clockwise from the top, in the 2021 order. The
 * top step's label sits centred above it; the upper side steps' labels end level with their nodes and the lower ones'
 * start there, each outward on its own side, so no line runs over an arc or another label. The hand-off from the last
 * step back to the first is in text colour, named in the middle.
 */
function ring(o: { r: number; nr: number; fl: number; fe: number; lw: number }): Diagram {
  const pad = 8;
  const gap = 12;
  const above = 8;
  const n = CYCLE.length;
  const deg = CYCLE.map((_, i) => -90 + (360 / n) * i);
  const dir = deg.map((a) => ({ c: Math.cos(rad(a)), s: Math.sin(rad(a)) }));
  const blocks = CYCLE.map((s) => block(s.label, s.ex, o.fl, o.fe, o.lw));
  const lift = o.nr * 0.6;
  const isTop = (i: number) => Math.abs(dir[i].c) < 1e-6 && dir[i].s < 0;
  // how far the drawing reaches above and below the centre, and to each side
  let up = o.r + o.nr;
  let down = o.r + o.nr;
  let side = o.r + o.nr;
  dir.forEach((u, i) => {
    const b = blocks[i];
    if (isTop(i)) {
      up = Math.max(up, o.r + o.nr + above + b.h);
      side = Math.max(side, o.lw / 2);
    } else {
      if (u.s < 0) up = Math.max(up, -o.r * u.s - lift + b.h);
      else down = Math.max(down, o.r * u.s - lift + b.h);
      side = Math.max(side, o.r * Math.abs(u.c) + o.nr + gap + o.lw);
    }
  });
  const w = Math.ceil(2 * (side + pad));
  const cx = w / 2;
  const cy = pad + up;
  const h = Math.ceil(cy + down + pad);
  const nodes = CYCLE.map((s, i) => ({ x: cx + o.r * dir[i].c, y: cy + o.r * dir[i].s, r: o.nr, n: s.n, tone: s.tone }));
  const texts: Txt[] = [];
  CYCLE.forEach((_, i) => {
    const p = nodes[i];
    const b = blocks[i];
    if (isTop(i)) {
      const y0 = p.y - o.nr - above - b.h;
      for (const it of b.items) texts.push({ x: r1(p.x), y: r1(y0 + it.dy), a: "middle", c: it.c, s: it.s, fs: it.fs });
      return;
    }
    const right = dir[i].c > 0;
    const x = right ? p.x + o.nr + gap : p.x - o.nr - gap;
    const y0 = dir[i].s < 0 ? p.y + lift - b.h : p.y - lift;
    for (const it of b.items) texts.push({ x: r1(x), y: r1(y0 + it.dy), a: right ? "start" : "end", c: it.c, s: it.s, fs: it.fs });
  });
  // the middle: where it goes next
  const mid = block(CYCLE_NEXT.label, CYCLE_NEXT.ex, o.fl, o.fe, 2 * (o.r - o.nr) - 30);
  for (const it of mid.items) texts.push({ x: r1(cx), y: r1(cy - mid.h / 2 + it.dy), a: "middle", c: it.c === "ac-tl" ? "ac-tn" : it.c, s: it.s, fs: it.fs });
  const lines: Diagram["lines"] = [];
  const heads: Diagram["heads"] = [];
  const d = (o.nr + 5) / o.r;
  for (let i = 0; i < n; i++) {
    const a0 = rad(deg[i]) + d;
    const tip = rad(i === n - 1 ? deg[0] + 360 : deg[i + 1]) - d;
    const a1 = tip - 6 / o.r;
    const p0 = { x: cx + o.r * Math.cos(a0), y: cy + o.r * Math.sin(a0) };
    const p1 = { x: cx + o.r * Math.cos(a1), y: cy + o.r * Math.sin(a1) };
    const pt = { x: cx + o.r * Math.cos(tip), y: cy + o.r * Math.sin(tip) };
    const next = i === n - 1;
    lines.push({ d: `M${r1(p0.x)} ${r1(p0.y)}A${o.r} ${o.r} 0 0 1 ${r1(p1.x)} ${r1(p1.y)}`, next });
    heads.push({ d: head(pt.x, pt.y, -Math.sin(tip), Math.cos(tip)), next });
  }
  return { w, h, nodes, lines, heads, texts };
}

/**
 * Phones: the same five steps down a column, an arrow between each, and the hand-off dropping from the last step and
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
  const n = CYCLE.length;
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
    for (const it of b.items) texts.push({ x: lx, y: r1(ys[i] - b.lhL / 2 + it.dy), a: "start", c: i === n && it.c === "ac-tl" ? "ac-tn" : it.c, s: it.s, fs: it.fs });
  });
  const nodes = CYCLE.map((s, i) => ({ x: nx, y: ys[i], r: nr, n: s.n, tone: s.tone }));
  const lines: Diagram["lines"] = [];
  const heads: Diagram["heads"] = [];
  for (let i = 0; i < n - 1; i++) {
    const tip = ys[i + 1] - nr - 4;
    lines.push({ d: `M${nx} ${r1(ys[i] + nr + 4)}V${r1(tip - 6)}` });
    heads.push({ d: head(nx, tip, 0, 1) });
  }
  // the hand-off: down from the last step to its own label's line, left, up the edge, right into step 1
  const yn = ys[n];
  const lx0 = pad + 1;
  const k = 8;
  const tipX = nx - nr - 4;
  lines.push({
    d: `M${nx} ${r1(ys[n - 1] + nr + 4)}V${r1(yn - k)}Q${nx} ${r1(yn)} ${nx - k} ${r1(yn)}H${lx0 + k}Q${lx0} ${r1(yn)} ${lx0} ${r1(yn - k)}V${r1(ys[0] + k)}Q${lx0} ${r1(ys[0])} ${lx0 + k} ${r1(ys[0])}H${tipX - 6}`,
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
