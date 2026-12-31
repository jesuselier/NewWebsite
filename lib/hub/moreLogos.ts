/**
 * The large coins that have no file among the crypto Bubbles' own, by the id the Bubbles know them by: they
 * take the Tier List's file, `<MORE_LOGO_DIR>/<id>.webp`. Written by scripts/refresh-tier-logos.mjs, never by hand.
 */
export const MORE_LOGO_DIR = "/swarm/coins/tl-v1";
export const MORE_LOGOS: ReadonlySet<string> = new Set(`
tether usd-coin figure-heloc usds ethena-usde dai ripple-usd tether-gold
blackrock-usd-institutional-digital-liquidity-fund global-dollar hashnote-usyc
spiko-amundi-overnight-swap-fund-eur paypal-usd ondo-us-dollar-yield usd1-wlfi united-stables falcon-finance
open-usd pax-gold usdd bfusd usdgo sofiusd superstate-short-duration-us-government-securities-fund-ustb gho
societe-generale-forge-eurcv janus-henderson-anemoy-aaa-clo-fund euro-coin usual-usd magma-finance true-usd
eutbl kinesis-gold ousg ylds safo apxusd midas-fasanara-global-open onyc first-digital-usd
tradable-na-rent-financing-platform-sstn frax usa usx nest-blackopal-liquidstone-ii-vault
spiko-us-t-bills-money-market-fund tradable-apac-diversified-finance-provider-sstn nvidia-bstocks
re-protocol-reusd kinesis-silver fidelity-digital-interest-token nvidia-xstock gusd cash-4
tradable-latam-fintech-sstn crvusd kamino jpysc astherus-usdf apyusd instadapp spacex-bstocks-tokenized-stock
tradable-latam-middle-market-lender-sstl circle-internet-group-bstock theo-short-duration-us-treasury-fund
rollbit-coin tradable-singapore-fintech-ssl-2 alpha-bulgaria-warrants 3jane-usd3 sonic-3 telcoin-2
securitize-tokenized-aaa-clo-fund tradable-na-third-party-online-merchant-sstn swissborg microstrategy-xstock
axycoin useless-3 celium compound-governance-token meteora debridge chain-2 trust-wallet-token zama
tradable-singapore-fintech-ssl unity-usd origintrail bc-token circle-xstock basic-attention-token
spiko-amundi-overnight-swap-fund-gbp jito-governance-token allunity-chf axie-infinity diem neo agora-dollar
ecash sosovalue vaulta strategy-pp-variable-xstock frax-usd avant-usd comedian sp500-xstock
tradable-eu-latam-pos-financing-sstl decentraland yzy spacex-xstocks usd-infra ozapay safepal ultima
the-sandbox stp-network edgex jpycoin tradable-north-america-pos-lender-sstn golem convex-finance cow-protocol
nasdaq-xstock saturn-dollar syrup build-on na-post-settlement-legal-financing-receivables
apollo-diversified-credit-securitize-fund numa-x elrond-erd-2 tagger zksync wink eigenlayer prometeus
felix-feusd cygnus-finance-global-usd pharos-network vaneck-treasury-fund goldfish-gold aioz-network zencash
pons non-playable-coin aerodrome-finance gmx 1inch victoria-vr pleasing-gold doublezero
alphabet-bstocks-tokenized-stock nxm bitget-wrapped-btc
`.trim().split(/\s+/));
