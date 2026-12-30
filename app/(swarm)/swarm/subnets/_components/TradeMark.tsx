/** A purchase is a B in a green circle, a sale an S in a red one (Jesus, Dec 30, 2026: "the buys should be big B's that are green circle and sells big S's that have red circle"): the letter says it without the color. */
export default function TradeMark({ buy, size = 18 }: { buy: boolean; size?: number }) {
  return <svg className={`td ${buy ? "up" : "dn"}`} viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"><circle cx="10" cy="10" r="10" /><text x="10" y="14.7" textAnchor="middle">{buy ? "B" : "S"}</text></svg>;
}

/** On a chart they are this big. */
export const MARK_PX = 22;

/** What the two marks on a chart say. */
export const TradeKey = () => <p className="td-key"><span><TradeMark buy />You bought</span><span><TradeMark buy={false} />You sold</span></p>;
