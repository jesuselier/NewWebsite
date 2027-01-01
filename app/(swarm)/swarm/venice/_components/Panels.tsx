import { useMemo, useState } from "react";
import { etClock, usdPrice } from "@/lib/hub/format";
import { dayLabel, midnightOf, usd, utcDate } from "@/lib/hub/burns";
import { withLive } from "@/lib/hub/subnetCandles";
import { dayTicks } from "@/lib/hub/charts/gammaDays";
import { AI_TOKENS, BEFORE, MINT_POST, MINT_STEPS, REVENUE, SAID, VVV_RANGES, dateText, monthText, pct, short, tokenomics, txUrl, usdShort, vvvText, type Burn, type TokenMonth, type VeniceBar, type VeniceCharts, type VeniceMonth, type VeniceMonthly, type VeniceView, type VvvRange } from "@/lib/hub/venice";
import { CREDIT_USD, STATS_PAGE, pace, type PaidDay } from "@/lib/hub/venicePaid";
import HowTo, { ChartMore } from "../../hub/_components/charts/HowTo";
import Seg from "../../hub/_components/charts/Seg";
import TableView from "../../hub/_components/charts/TableView";
import CandleView from "../../subnets/_components/CandleView";
import { useSpan } from "../../subnets/_components/span";
import Bars, { Tip, type Col } from "./Bars";
import type { VeniceNow } from "./useVenice";

/** Bars drawn on phones: the newest 45 of the 90 (gamma.css hides the older ones). */
const PHONE = 45;

type Unit = "vvv" | "usd" | "n";
const UNITS: { value: Unit; label: string }[] = [
  { value: "vvv", label: "VVV" },
  { value: "usd", label: "Dollars" },
  { value: "n", label: "Burns" },
];

/** Burned by day: what sales burned each UTC day, today's so far last, and a flag on the day of the month's burn. */
export function Days({ bars }: { bars: readonly VeniceBar[] }) {
  const [unit, setUnit] = useState<Unit>("vvv");
  const n = bars.length;
  const value = (b: VeniceBar) => (unit === "vvv" ? b.vvv : unit === "usd" ? b.usd : b.n);
  const text = (v: number) => (unit === "usd" ? usdShort(v) : short(v));
  const wide = dayTicks(n, 8);
  const phone = dayTicks(Math.min(n, PHONE), 3).map((i) => i + Math.max(0, n - PHONE));
  const cols = bars.map((b, i): Col => {
    const day = dayLabel(midnightOf(b.d));
    return {
      key: b.d,
      parts: [{ v: value(b), tone: "hi" }],
      flag: b.big ? `${short(b.big)} monthly burn` : undefined,
      x: wide.includes(i) ? day : undefined,
      xPhone: phone.includes(i) ? day : undefined,
      far: i < n - PHONE,
      open: b.open,
      tip: (
        <Tip
          v={`${vvvText(b.vvv)} VVV`}
          n={b.open ? `${day} so far` : day}
          rows={[["Worth", usd(b.usd)], ["Burns", vvvText(b.n)], ...(b.big ? ([["Monthly burn", `${vvvText(b.big)} VVV`]] as const) : [])]}
        />
      ),
    };
  });
  return (
    <section className="panel full" aria-labelledby="ve-days">
      <header className="p-head">
        <h2 className="p-title" id="ve-days">
          Burned by day
        </h2>
        <p className="p-meta">
          <span>From sales, UTC days</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <div className="ctrls">
            <Seg label="Show the burns in" options={UNITS} value={unit} onChange={setUnit} />
          </div>
          <Bars cols={cols} tick={text} className="vb-days" />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "A bar", text: "VVV burned that UTC day because people paid for Venice: $2, $5 or $10 of VVV for each new paid plan, and $5 for every $100 of credits." },
                  { term: "Burns", text: "How many of those burns the chain saw that day." },
                  { term: "Dollars", text: "Each day's VVV at that day's closing price." },
                  { term: "Monthly burn", text: "Once a month Venice also burns VVV bought with part of its revenue. It has a flag of its own, so it doesn't flatten the bars." },
                ]}
              />
            }
            table={
              <TableView
                caption="VVV burned by UTC day"
                columns={[{ label: "UTC day" }, { label: "VVV", numeric: true }, { label: "Dollars", numeric: true }, { label: "Burns", numeric: true }, { label: "Monthly burn", numeric: true }]}
                rows={[...bars].reverse().map((b) => [b.open ? `${dayLabel(midnightOf(b.d))} so far` : dayLabel(midnightOf(b.d)), vvvText(b.vvv), usd(b.usd), vvvText(b.n), b.big ? vvvText(b.big) : ""])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

/** Revenue as a yearly pace, each time Venice has said it. */
export function Revenue() {
  const last = REVENUE[REVENUE.length - 1];
  const first = REVENUE[0];
  const cols = REVENUE.map((r): Col => {
    const words = `${r.over ? "Over " : ""}${usdShort(r.usd)}`;
    const day = dayLabel(midnightOf(r.d));
    return { key: r.d, parts: [{ v: r.usd, tone: "hi" }], top: `${usdShort(r.usd)}${r.over ? "+" : ""}`, x: day, xPhone: day, tip: <Tip v={`${words} a year`} n={dateText(r.d)} /> };
  });
  return (
    <section className="panel" aria-labelledby="ve-rev">
      <header className="p-head">
        <h2 className="p-title" id="ve-rev">
          Revenue a year
        </h2>
        <p className="p-meta">
          <span>As Venice says</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="vp-big">
            <b>{usdShort(last.usd)}</b>
            <span>
              up {(last.usd / first.usd).toFixed(1)}x since {monthText(first.d.slice(0, 7)).split(" ")[0]}
            </span>
          </p>
          <Bars cols={cols} tick={usdShort} className="vb-few" />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "Revenue a year", text: "The run rate: what Venice would take in over a year at that day's pace. These are the company's own numbers, not read from the chain." },
                  { term: "A plus sign", text: "Venice said it was over that number." },
                ]}
              />
            }
            table={
              <TableView
                caption="Venice's revenue a year, as it has said it"
                columns={[{ label: "Date" }, { label: "Revenue a year", numeric: true }, { label: "Said by", numeric: true }]}
                rows={REVENUE.map((r) => [dateText(r.d), `${r.over ? "Over " : ""}${usdShort(r.usd)}`, { text: r.by, href: r.href }])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

const short3 = (m: string) => monthText(m).split(" ")[0];

/** Dollars burned each month: from sales, and the month's burn. */
export function Months({ months, usdNow }: { months: readonly VeniceMonth[]; usdNow: number }) {
  // the month now takes in what has been burned since the page was made
  const was = months.reduce((s, m) => s + m.sales + m.big, 0);
  const last = months[months.length - 1];
  const cur = last.sales + last.big + Math.max(0, usdNow - was);
  const cols = months.map((m): Col => {
    const sales = m.sales + (m.open ? Math.max(0, usdNow - was) : 0);
    const all = sales + m.big;
    return {
      key: m.m,
      parts: [
        { v: sales, tone: "hi" },
        { v: m.big, tone: "lo" },
      ],
      top: m.open || all === Math.max(...months.map((x) => x.sales + x.big)) ? usdShort(all) : undefined,
      x: short3(m.m),
      xPhone: short3(m.m).slice(0, 1),
      open: m.open,
      tip: <Tip v={usd(all)} n={m.open ? `${monthText(m.m)} so far` : monthText(m.m)} rows={[["From sales", usd(sales)], ["Monthly burn", usd(m.big)], ["VVV", vvvText(m.vvv)]]} />,
    };
  });
  return (
    <section className="panel" aria-labelledby="ve-months">
      <header className="p-head">
        <h2 className="p-title" id="ve-months">
          Burned by month
        </h2>
        <p className="p-meta">
          <span>
            <i className="vk hi" />
            Sales
          </span>
          <span>
            <i className="vk lo" />
            Monthly burn
          </span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="vp-big">
            <b>{usdShort(cur)}</b>
            <span>
              in {monthText(last.m)}
              {last.open ? " so far" : ""}
            </span>
          </p>
          <Bars cols={cols} tick={usdShort} className="vb-months" />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "Sales", text: "VVV burned for new paid plans and credits." },
                  { term: "Monthly burn", text: "VVV Venice bought with part of the month's revenue and burned in one go." },
                  { term: "Dollars", text: "What the VVV was worth on the day it was burned." },
                ]}
              />
            }
            table={
              <TableView
                caption="VVV burned by month, in dollars"
                columns={[{ label: "Month" }, { label: "Sales", numeric: true }, { label: "Monthly burn", numeric: true }, { label: "VVV", numeric: true }, { label: "Burns", numeric: true }]}
                rows={[...months].reverse().map((m) => [m.open ? `${monthText(m.m)} so far` : monthText(m.m), usd(m.sales), usd(m.big), vvvText(m.vvv), vvvText(m.n)])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

/** The newest month Venice has told about, at a glance; the burns made so far are counted on the chain. */
export function Said({ sales }: { sales: number }) {
  const { m, items } = SAID[0];
  const tiles = [...items.slice(0, 3), { v: short(sales), k: "Burns so far" }, ...items.slice(3)];
  return (
    <section className="panel full" aria-labelledby="ve-said">
      <header className="p-head">
        <h2 className="p-title" id="ve-said">
          {monthText(m)} in Venice
        </h2>
        <p className="p-meta">
          <span>As Venice says</span>
        </p>
      </header>
      <div className="p-body">
        <dl className="c-body vp-tiles vp-said">
          {tiles.map((t) => (
            <div key={t.k}>
              <dt>{t.k}</dt>
              <dd>{t.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

type Look = "rate" | "inflation" | "supply";
const LOOKS: { value: Look; label: string }[] = [
  { value: "rate", label: "Emissions" },
  { value: "inflation", label: "Inflation" },
  { value: "supply", label: "Supply" },
];

/** VVV's tokenomics from its launch to the end of next year: the rate new VVV is made at, inflation, and the supply. */
export function Tokenomics({ view }: { view: VeniceView }) {
  const [look, setLook] = useState<Look>("rate");
  const { months: all, steps } = useMemo(() => tokenomics(view), [view]);
  const months = look === "supply" ? all.filter((m) => !m.next) : all;
  const text = (m: TokenMonth) => (look === "rate" ? short(m.rate) : look === "inflation" ? pct(m.inflation) : short(m.made - m.burned));
  const first = all.findIndex((m) => m.next);
  const of = (m: TokenMonth) => (look === "rate" ? m.rate : m.inflation);
  const peak = all.reduce((p, m, i) => (of(m) > of(all[p]) ? i : p), 0);
  const cuts = MINT_STEPS.filter((s) => s.d <= steps[0].d).length - 1;
  const [now, last] = [steps[0], steps[steps.length - 1]];
  const cols = months.map((m, i): Col => {
    const [y, k] = m.m.split("-");
    const x = i === 0 || k === "01" ? y : k === "07" ? "Jul" : undefined;
    return {
      key: m.m,
      parts: look === "supply" ? [{ v: m.made - m.burned, tone: "mute" }, { v: m.burned, tone: "hi" }] : [{ v: look === "rate" ? of(m) : of(m) * 100, tone: "mute" }],
      top: look !== "supply" && (i === peak || m.open || i === months.length - 1) ? text(m) : undefined,
      flag: look !== "supply" && i === first ? "Announced" : undefined,
      x,
      xPhone: x,
      next: m.next,
      tip: (
        <Tip
          v={look === "rate" ? `${short(m.rate)} new a year` : look === "inflation" ? `${pct(m.inflation)} inflation` : `${short(m.made - m.burned)} VVV left`}
          n={`${monthText(m.m)}${m.next ? ", announced" : m.open ? " so far" : ""}`}
          rows={look === "supply" ? [["Made", short(m.made)], ["Burned", short(m.burned)]] : look === "rate" ? [["Inflation", pct(m.inflation)]] : [["Emissions", short(m.rate)]]}
        />
      ),
    };
  });
  return (
    <section className="panel full" aria-labelledby="ve-token">
      <header className="p-head">
        <h2 className="p-title" id="ve-token">
          VVV tokenomics
        </h2>
        <p className="p-meta">
          <span>
            <i className="vk mute" />
            {look === "supply" ? "Left" : "New a year"}
          </span>
          <span>
            <i className={look === "supply" ? "vk hi" : "vk next"} />
            {look === "supply" ? "Burned" : "Announced"}
          </span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="vp-big">
            <b>{pct(now.inflation)}</b>
            <span>inflation{steps.length > 1 ? `, ${pct(last.inflation)} from ${dayLabel(midnightOf(last.d))}` : ""}</span>
          </p>
          <div className="ctrls">
            <Seg label="Show" options={LOOKS} value={look} onChange={setLook} />
          </div>
          <Bars cols={cols} tick={(v) => (look === "inflation" ? `${v}%` : short(v))} least={1} className="vb-months vb-token" />
          <div className="vt-box">
            <table className="vt">
              <caption className="sr-only">VVV now and after each announced cut</caption>
              <thead>
                <tr>
                  <td />
                  {steps.map((s, i) => (
                    <th key={s.d} scope="col">
                      {i ? dayLabel(midnightOf(s.d)) : "Now"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {([["Emissions", (s) => short(s.rate)], ["Inflation", (s) => pct(s.inflation)], ["After burns", (s) => pct(s.net)]] as [string, (s: (typeof steps)[number]) => string][]).map(([k, of]) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    {steps.map((s) => (
                      <td key={s.d}>{of(s)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "Emissions", text: `New VVV a year. People who stake VVV earn it. It has been cut ${cuts} times since launch.` },
                  { term: "Inflation", text: "Emissions as a share of all VVV left." },
                  { term: "After burns", text: `The same, less burns at the pace of the last 30 days: ${vvvText(view.aDay)} VVV a day. Under zero, there is less VVV every year.` },
                  {
                    term: "Announced",
                    text: (
                      <a href={MINT_POST} target="_blank" rel="noopener">
                        The 2027 cuts, from Venice on X
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ),
                  },
                  { term: "Burned", text: `Most of it is the ${short(BEFORE)} of Mar 12, 2025, mostly launch tokens nobody claimed.` },
                ]}
              />
            }
            table={
              <TableView
                caption="VVV tokenomics by month, 2027 as announced"
                columns={[{ label: "Month" }, { label: "Emissions", numeric: true }, { label: "Inflation", numeric: true }, { label: "Made", numeric: true }, { label: "Burned", numeric: true }, { label: "Left", numeric: true }]}
                rows={[...all].reverse().map((m) => [`${monthText(m.m)}${m.open ? " so far" : ""}`, short(m.rate), pct(m.inflation), ...(m.next ? ["", "", ""] : [short(m.made), short(m.burned), short(m.made - m.burned)])])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

/** AI tokens Venice served each day, from its own chart. */
export function Usage() {
  const { from, t } = AI_TOKENS;
  const days = t.map((v, i) => ({ d: utcDate(midnightOf(from) + i * 86_400_000), v }));
  const last = days[days.length - 1];
  const text = (v: number) => `${(v / 100).toFixed(2)}T`;
  const cols = days.map(({ d, v }): Col => {
    const day = dayLabel(midnightOf(d));
    const month = d.endsWith("-01") ? day.split(" ")[0] : undefined;
    return { key: d, parts: [{ v, tone: "hi" }], x: month, xPhone: month, tip: <Tip v={`${text(v)} AI tokens`} n={day} /> };
  });
  return (
    <section className="panel full" aria-labelledby="ve-usage">
      <header className="p-head">
        <h2 className="p-title" id="ve-usage">
          AI tokens a day
        </h2>
        <p className="p-meta">
          <span>As Venice says</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="vp-big">
            <b>{(last.v / 100).toFixed(1)}T</b>
            <span>
              on {dayLabel(midnightOf(last.d))}, up {Math.round(last.v / t[0])}x since {dayLabel(midnightOf(from)).split(" ")[0]}
            </span>
          </p>
          <Bars cols={cols} tick={(v) => (v ? `${v / 100}T` : "0")} least={1} className="vb-months vb-usage" />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "AI tokens", text: "The pieces of words AI models read and write. More of them a day means people use Venice more. They are not VVV." },
                  { term: "The numbers", text: "Read off Venice's own chart, each day to about 0.01 trillion." },
                ]}
              />
            }
            table={<TableView caption="AI tokens Venice served by day" columns={[{ label: "Day" }, { label: "AI tokens", numeric: true }]} rows={[...days].reverse().map((x) => [dateText(x.d), text(x.v)])} />}
          />
        </div>
      </div>
    </section>
  );
}

/** New paid plans, or credits, a whole UTC day a bar: the last week's pace over it, and where the count comes from. */
function Paid({ id, title, days, of, big, tick, text, unit, how, caption }: { id: string; title: string; days: readonly PaidDay[]; of: (x: PaidDay) => number; big: (v: number) => string; tick: (v: number) => string; text: (v: number) => string; unit: string; how: { term: string; text: string }[]; caption: string }) {
  const n = days.length;
  const { now, change } = pace(days.map(of));
  const wide = dayTicks(n, 5);
  const phone = dayTicks(Math.min(n, PHONE), 3).map((i) => i + Math.max(0, n - PHONE));
  const cols = days.map((x, i): Col => {
    const day = dayLabel(midnightOf(x.d));
    return { key: x.d, parts: [{ v: of(x), tone: "hi" }], x: wide.includes(i) ? day : undefined, xPhone: phone.includes(i) ? day : undefined, far: i < n - PHONE, tip: <Tip v={`${text(of(x))} ${unit}`} n={day} /> };
  });
  return (
    <section className="panel" aria-labelledby={id}>
      <header className="p-head">
        <h2 className="p-title" id={id}>
          {title}
        </h2>
        <p className="p-meta">
          <a href={STATS_PAGE} target="_blank" rel="noopener">
            From VeniceStats
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="vp-big">
            <b>{big(now)}</b>
            <span>
              a day this week, {change} in {n} days
            </span>
          </p>
          <Bars cols={cols} tick={tick} className="vb-months vb-paid" />
          <ChartMore
            how={<HowTo items={[...how, { term: "The big number", text: `The average of the last 7 days. The change compares it with the first 7 of these ${n} days.` }, { term: "VeniceStats", text: "A community site, not run by Venice. It counts these from the burns on Base, and our own count of those burns matches." }]} />}
            table={<TableView caption={caption} columns={[{ label: "UTC day" }, { label: title.replace(" a day", ""), numeric: true }]} rows={[...days].reverse().map((x) => [dateText(x.d), text(of(x))])} />}
          />
        </div>
      </div>
    </section>
  );
}

export const Plans = ({ days }: { days: readonly PaidDay[] }) => (
  <Paid
    id="ve-plans"
    title="New paid plans a day"
    days={days}
    of={(x) => x.plans}
    big={vvvText}
    tick={short}
    text={vvvText}
    unit="new plans"
    how={[{ term: "A new paid plan", text: "Somebody starts Pro, Pro+ or Max. Each one burns some VVV, which is how it can be counted. Renewals are not in here." }]}
    caption="New paid plans by UTC day"
  />
);

export const Credits = ({ days }: { days: readonly PaidDay[] }) => (
  <Paid
    id="ve-credits"
    title="AI credits bought a day"
    days={days}
    of={(x) => x.credits * CREDIT_USD}
    big={usdShort}
    tick={usdShort}
    text={usd}
    unit="of credits"
    how={[{ term: "AI credits", text: "Money paid up front to use Venice's AI models. Every $100 burns $5 of VVV, so they are counted in steps of $100." }]}
    caption="AI credits bought by UTC day"
  />
);

/** New VVV against burned VVV, month by month. */
export function Supply({ months }: { months: readonly VeniceMonth[] }) {
  const cols = months.map((m): Col => ({
    key: m.m,
    pair: true,
    parts: [
      { v: m.vvv, tone: "hi" },
      { v: m.made, tone: "mute" },
    ],
    x: short3(m.m),
    xPhone: short3(m.m).slice(0, 1),
    open: m.open,
    tip: <Tip v={`${Math.round((m.vvv / m.made) * 100)}% burned`} n={m.open ? `${monthText(m.m)} so far` : monthText(m.m)} rows={[["New VVV", vvvText(m.made)], ["Burned", vvvText(m.vvv)]]} />,
  }));
  return (
    <section className="panel" aria-labelledby="ve-supply">
      <header className="p-head">
        <h2 className="p-title" id="ve-supply">
          New VVV and burned
        </h2>
        <p className="p-meta">
          <span>
            <i className="vk mute" />
            New
          </span>
          <span>
            <i className="vk hi" />
            Burned
          </span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <Bars cols={cols} tick={short} className="vb-months vb-tall" />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "New", text: "VVV made that month. People who stake VVV earn it." },
                  { term: "Burned", text: "All VVV burned that month. When it passes New, there is less VVV every month." },
                ]}
              />
            }
            table={
              <TableView
                caption="New VVV and burned VVV by month"
                columns={[{ label: "Month" }, { label: "New", numeric: true }, { label: "Burned", numeric: true }, { label: "Share burned", numeric: true }]}
                rows={[...months].reverse().map((m) => [m.open ? `${monthText(m.m)} so far` : monthText(m.m), vvvText(m.made), vvvText(m.vvv), `${Math.round((m.vvv / m.made) * 100)}%`])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

/** The newest burns as they come in, and every monthly burn, each with its transaction. */
export function Ledger({ feed, monthly, price }: { feed: readonly Burn[]; monthly: readonly VeniceMonthly[]; price: number }) {
  const [tab, setTab] = useState<"new" | "month">("month");
  const [picked, setPicked] = useState(false);
  // the newest burns come from the browser's own look at the chain: until then, the monthly ones
  const now = picked ? tab : feed.length ? "new" : "month";
  return (
    <section className="panel" aria-labelledby="ve-ledger">
      <header className="p-head">
        <h2 className="p-title" id="ve-ledger">
          Latest burns
        </h2>
      </header>
      <div className="p-body">
        <div className="c-body">
          <div className="ctrls">
            <Seg
              label="Which burns"
              options={[
                { value: "new", label: "Newest", disabled: !feed.length },
                { value: "month", label: "Monthly" },
              ]}
              value={now}
              onChange={(v) => {
                setTab(v);
                setPicked(true);
              }}
            />
          </div>
          <ul className="vl">
            {now === "new"
              ? feed.map((b) => (
                  <li key={b.tx}>
                    <a href={txUrl(b.tx)} target="_blank" rel="noopener">
                      <span>{etClock(b.ts, true)}</span>
                      <b>{vvvText(b.vvv, b.vvv < 100 ? 3 : 0)} VVV</b>
                      <span>{usd(b.vvv * price)}</span>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))
              : monthly.slice(0, 8).map((b) => (
                  <li key={b.d}>
                    <a href={b.tx ? txUrl(b.tx) : undefined} target="_blank" rel="noopener">
                      <span>{dateText(b.d)}</span>
                      <b>{vvvText(b.vvv)} VVV</b>
                      <span>{usd(b.usd)}</span>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** VVV's price in candlesticks, with what exists, what is staked and DIEM. */
export function Price({ view, now, charts }: { view: VeniceView; now: VeniceNow; charts: VeniceCharts }) {
  const [range, setRange] = useSpan<VvvRange>("vvv", "90d", VVV_RANGES.map((r) => r.key));
  const step = VVV_RANGES.find((r) => r.key === range)!.step;
  // the open candle's end: the page's own time until the browser has the price now
  const at = now.on ? Math.max(view.head.ts, now.feed[0]?.ts ?? 0) : view.head.ts;
  const candles = useMemo(() => withLive(charts[range], step, at, now.price), [charts, range, step, at, now.price]);
  const left = view.head.supply - view.head.zero;
  const tiles = [
    { k: "Price", v: usdPrice(now.price) },
    { k: "VVV left", v: short(left) },
    ...(view.head.staked ? [{ k: "Staked", v: `${Math.round((view.head.staked / left) * 100)}%` }] : []),
    ...(view.head.diem ? [{ k: "DIEM made", v: vvvText(view.head.diem) }] : []),
  ];
  return (
    <section className="panel full" aria-labelledby="ve-price">
      <header className="p-head">
        <h2 className="p-title" id="ve-price">
          VVV price
        </h2>
      </header>
      <div className="p-body">
        <div className="c-body sn">
          <dl className="vp-tiles">
            {tiles.map((t) => (
              <div key={t.k}>
                <dt>{t.k}</dt>
                <dd>{t.v}</dd>
              </div>
            ))}
          </dl>
          <CandleView name="VVV" ranges={VVV_RANGES} range={range} onRange={setRange} candles={candles} open={null} p={usdPrice} full={usdPrice} amount={usd} />
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "Price", text: "Hyperliquid's price for VVV." },
                  { term: "VVV left", text: `All VVV ever made, less everything burned: the ${vvvText(view.head.zero - BEFORE)} on this page and the ${short(BEFORE)} burned on Mar 12, 2025, mostly launch tokens nobody claimed.` },
                  { term: "Staked", text: "VVV locked in Venice's staking contract, as a share of what is left." },
                  { term: "DIEM made", text: "Venice's second token. Each one gives $1 of AI credit a day, and it is made by locking staked VVV." },
                ]}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}
