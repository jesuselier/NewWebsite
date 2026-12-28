/** What stands where the numbers will be, until they are there. */
export default function Waiting({ failed, tall }: { failed: boolean; tall: readonly number[] }) {
  return (
    <div className="mb-wait">
      <p role="status">{failed ? "The chain didn’t answer. Trying again." : "Reading the chain"}</p>
      <div aria-hidden="true">{tall.map((h, i) => <i key={i} style={{ height: h }} />)}</div>
    </div>
  );
}
