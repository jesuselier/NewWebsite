/** An entry points up in green, a sell down in red: the way it points says it without the color. */
export default function TradeMark({ buy, size = 14 }: { buy: boolean; size?: number }) {
  return <svg className={`td ${buy ? "up" : "dn"}`} viewBox="0 0 14 12" width={size} height={(size * 12) / 14} aria-hidden="true"><path d={buy ? "M7 1.500 13 10.500H1z" : "M7 10.500 1 1.500h12z"} /></svg>;
}

/** What the two marks on a chart say. */
export const TradeKey = () => <p className="td-key"><span><TradeMark buy />You bought</span><span><TradeMark buy={false} />You sold</span></p>;
