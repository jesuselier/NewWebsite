import { FNG_PAGE } from "@/lib/hub/fng";
import { coinAmount, compactUsd, fundingHourly, fundingYearly, num, usdPrice } from "@/lib/hub/format";
import { PULSE_COINS } from "@/lib/hub/hyperliquid";
import type { FearGreedData, PulseData, SourceResult } from "@/lib/hub/types";
import FreshStrip from "./FreshStrip";
import { Change, Val } from "./Num";
import PanelShell from "./PanelShell";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no numbers are shown.";

/** The price strip at the top of the page: symbol, mark price and 24h change for the five coins. Never moves by itself. */
export function Ticker({ pulse, renderedAt }: { pulse: SourceResult<PulseData>; renderedAt: number }) {
  const coins = pulse.ok ? pulse.data.coins : PULSE_COINS.map((c) => ({ ...c, available: false as const }));
  return (
    <FreshStrip source="pulse" sourceLabel="Hyperliquid" asOf={pulse.ok ? pulse.asOf : null} renderedAt={renderedAt}>
      <ul className="tk-list">
        {coins.map((c) => (
          <li key={c.coin} className="tk-it">
            <span className="tk-sym">{c.coin}</span>
            {c.available ? (
              <>
                <Val value={c.markPx} className="tk-px">
                  {usdPrice(c.markPx)}
                </Val>
                <Change value={c.change24h} className="tk-chg" />
              </>
            ) : (
              <span className="tk-px num na">n/a</span>
            )}
          </li>
        ))}
      </ul>
    </FreshStrip>
  );
}

/** Panel A: the five coins on Hyperliquid and the totals of all listed core perpetual markets. */
export function PerpsPanel({ pulse, renderedAt }: { pulse: SourceResult<PulseData>; renderedAt: number }) {
  const data = pulse.ok ? pulse.data : null;
  const coins = data ? data.coins : PULSE_COINS.map((c) => ({ ...c, available: false as const }));
  return (
    <PanelShell
      id="perps"
      title="Perps on Hyperliquid"
      source="pulse"
      sourceLabel="Hyperliquid"
      asOf={pulse.ok ? pulse.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      className="c-perps"
    >
      <ul className="tiles">
        {coins.map((c) => (
          <li className="tile" key={c.coin}>
            <p className="t-head">
              <span className="lab">{c.coin}</span>
              <span className="t-name">{c.name}</span>
            </p>
            {c.available ? (
              <>
                <p className="t-val">
                  <Val value={c.markPx}>{usdPrice(c.markPx)}</Val>
                </p>
                <p className="t-chg">
                  <Change value={c.change24h} /> <span className="t-unit">24h</span>
                </p>
                <dl className="t-stats">
                  <div>
                    <dt>Funding</dt>
                    <dd>
                      <Val value={c.fundingHourly}>{fundingHourly(c.fundingHourly)}</Val>
                      <Val value={c.fundingAnnualized} className="mut">
                        {fundingYearly(c.fundingHourly)}
                      </Val>
                    </dd>
                  </div>
                  <div>
                    <dt>Open interest</dt>
                    <dd>
                      <Val value={c.openInterestUsd}>{compactUsd(c.openInterestUsd)}</Val>
                      <Val value={c.openInterestCoins} className="mut">
                        {`${coinAmount(c.openInterestCoins)} ${c.coin}`}
                      </Val>
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="t-na">{data ? "Unavailable on Hyperliquid right now" : ""}</p>
            )}
          </li>
        ))}
        <li className="tile tile-total">
          <p className="t-head">
            <span className="lab">All perps</span>
            <span className="t-name">Hyperliquid core markets</span>
          </p>
          {data ? (
            <dl className="t-stats t-totals">
              <div>
                <dt>Open interest</dt>
                <dd>
                  <Val value={data.totals.openInterestUsd} className="big">
                    {compactUsd(data.totals.openInterestUsd)}
                  </Val>
                </dd>
              </div>
              <div>
                <dt>24h volume</dt>
                <dd>
                  <Val value={data.totals.volume24hUsd} className="big">
                    {compactUsd(data.totals.volume24hUsd)}
                  </Val>
                </dd>
              </div>
              <div>
                <dt>Markets</dt>
                <dd>
                  <Val value={data.totals.listedMarkets}>{num(data.totals.listedMarkets)}</Val>
                </dd>
              </div>
            </dl>
          ) : null}
        </li>
      </ul>
    </PanelShell>
  );
}

/** Panel B: the Crypto Fear and Greed Index, with alternative.me's attribution right next to the number (their terms). */
export function FearGreed({ fng, renderedAt }: { fng: SourceResult<FearGreedData>; renderedAt: number }) {
  const d = fng.ok ? fng.data : null;
  return (
    <PanelShell
      id="fng"
      title="Fear and greed"
      source="fng"
      sourceLabel=""
      asOf={fng.ok ? fng.asOf : null}
      renderedAt={renderedAt}
      unavailableText="Unavailable. alternative.me did not answer, so no number is shown."
      absolute
      className="c-fng"
    >
      <div className="fg">
        <div className="fg-top">
          <p className="fg-val">{d ? <Val value={d.value}>{String(d.value)}</Val> : null}</p>
          <div className="fg-side">
            <p className="fg-word">{d ? d.label : ""}</p>
            <p className="fg-src">
              Data from{" "}
              <a href={FNG_PAGE} target="_blank" rel="noopener">
                alternative.me<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>
        </div>
        <div className="fg-meter">
          <div className="meter" role="img" aria-label={d ? `${d.value} on a scale from 0, extreme fear, to 100, extreme greed` : "No reading"}>
            <span className="meter-fill" style={{ width: `${d ? d.value : 0}%` }} />
          </div>
          <p className="meter-ticks" aria-hidden="true">
            <span>0</span>
            <span>50</span>
            <span>100</span>
          </p>
        </div>
        <dl className="fg-hist">
          {(
            [
              ["Yesterday", d?.yesterday],
              ["Last week", d?.weekAgo],
              ["Last month", d?.monthAgo],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{d ? <Val value={v ?? null}>{v == null ? "n/a" : String(v)}</Val> : null}</dd>
            </div>
          ))}
        </dl>
      </div>
    </PanelShell>
  );
}
