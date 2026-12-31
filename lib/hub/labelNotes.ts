// What the labels of a subnet's quick look mean, one tap away (Term.tsx, Dec 29, 2026). Pure.
export const NOTES = {
  cap: "The price times every token there is. It says how big the subnet is.",
  vol: "Everything bought and sold in the past day. A normal day is the middle one of its last 30.",
  in1: "What people put into the token in the past day, minus what they took out.",
  in7: "What people put into the token in the past week, minus what they took out.",
  score: "Out of 100, on what matters if you hold the token for years. 60 or more is a long-term hold, under 40 is one to trade. Red is a serious risk, whatever the points say.",
  whales: "What wallets that moved $100,000 or more bought in the past week, minus what they sold.",
  emissions: "Emissions are the new TAO Bittensor pays out. 2x its size: it gets twice what its market cap alone would bring.",
  code: "When the team last changed its public code.",
  posts: "Points for a team that posts on X and a busy Discord channel. A month of silence on X is a red flag.",
} as const;
