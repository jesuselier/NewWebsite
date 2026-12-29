/** What stands where the numbers will be, until they are there. */
export default function Waiting({ failed, tall, what = "chain" }: { failed: boolean; tall: readonly number[]; what?: "chain" | "market" }) {
  return (
    <div className="mb-wait">
      <p role="status">{failed ? `The ${what} didn’t answer. Trying again.` : `Reading the ${what}`}</p>
      <div aria-hidden="true">{tall.map((h, i) => <i key={i} style={{ height: h }} />)}</div>
    </div>
  );
}
