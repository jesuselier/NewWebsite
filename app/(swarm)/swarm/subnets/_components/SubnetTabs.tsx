/** The two ways to look at every subnet: its price, or its score, which is for members (a lock beside it until then, subnets.css). `phone`: only under the bar at a
    phone's foot, where the members' own row of pages is not. */
export default function SubnetTabs({ base, here, member, phone }: { base: string; here: "prices" | "scores"; member?: boolean; phone?: boolean }) {
  const tabs = [
    { key: "prices", label: "Prices", href: base },
    { key: "scores", label: "Trade or Hold scores", href: `${base}/scores` },
  ] as const;
  return (
    <nav className={phone ? "sn-tabs on-phone" : "sn-tabs"} aria-label="Subnet views">
      {tabs.map((t) => (
        <a key={t.key} href={t.href} aria-current={t.key === here ? "page" : undefined}>{t.label}{t.key === "scores" && !member ? <i className="mo-lock" aria-label="For members" role="img" /> : null}</a>
      ))}
    </nav>
  );
}
