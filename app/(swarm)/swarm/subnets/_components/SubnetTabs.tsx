/** The two ways a visitor can look at every subnet: its price, or its score, which is for members (the lock, subnets.css). */
export default function SubnetTabs({ base, here }: { base: string; here: "prices" | "scores" }) {
  const tabs = [
    { key: "prices", label: "Prices", href: base },
    { key: "scores", label: "Trade or Hold scores", href: `${base}/scores` },
  ] as const;
  return (
    <nav className="sn-tabs" aria-label="Subnet views">
      {tabs.map((t) => (
        <a key={t.key} href={t.href} aria-current={t.key === here ? "page" : undefined}>{t.label}{t.key === "scores" ? <i className="mo-lock" aria-label="For members" role="img" /> : null}</a>
      ))}
    </nav>
  );
}
