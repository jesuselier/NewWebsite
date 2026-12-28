/** The two ways to look at every subnet: its price, or its score. */
export default function SubnetTabs({ base, here }: { base: string; here: "prices" | "scores" }) {
  const tabs = [
    { key: "prices", label: "Prices", href: base },
    { key: "scores", label: "Trade or hold scores", href: `${base}/scores` },
  ] as const;
  return (
    <nav className="sn-tabs" aria-label="Subnet views">
      {tabs.map((t) => (
        <a key={t.key} href={t.href} aria-current={t.key === here ? "page" : undefined}>{t.label}</a>
      ))}
    </nav>
  );
}
