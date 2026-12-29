// What each subnet does in two words ("GPU rental"), next to its name in every list (Dec 29, 2026, from the clarity audit:
// a list of names says nothing to someone who does not know them yet). Written by hand from its own story
// (subnetPages.ts, subnetStories.ts) or, where there is none, from what its team wrote on the chain; a subnet that says
// nothing about itself has none. A number can change hands: a subnet that registered after TAGS_AT is another project
// until its words are looked at again. Pure.

/** The chain's block when the words were written. */
export const TAGS_AT = 9_818_000;

const TAGS: Record<number, string> = {
  1: "Algorithm contests", 2: "AI inference", 3: "Model training", 4: "Private GPUs", 6: "AI forecasting", 7: "Trading signals",
  8: "Prop trading", 9: "Model training", 10: "Inference tuning", 11: "AI agents", 12: "Shared computing", 13: "Social data",
  14: "Faster inference", 15: "Shopping agents", 16: "Online marketing", 17: "3D models", 18: "Weather forecasts", 19: "RPC provider",
  20: "Video AI", 21: "Ad forecasting", 22: "AI web search", 23: "AI safety", 24: "Computer rental", 25: "VPN",
  26: "AI agents", 27: "Private messaging", 28: "AI inference", 29: "Inference tuning", 30: "Lending risk", 31: "AI memory",
  32: "AI detection", 34: "AI routing", 35: "Live teaching", 36: "GPU rental", 37: "AI safety", 38: "Language models",
  39: "Trading app", 40: "Model compression", 41: "Prediction markets", 42: "3D print design", 43: "Route planning", 44: "AI agents",
  45: "Market research", 46: "AI inference", 47: "AI visibility", 48: "Quantum computing", 49: "Robotics", 50: "Price forecasts",
  51: "GPU rental", 52: "Training data", 53: "AI inference", 54: "Fraud testing", 55: "Genetic data", 56: "Model training",
  57: "AI agents", 58: "Robot AI", 60: "Code security", 61: "Cybersecurity", 62: "Coding agents", 63: "Code breaking",
  64: "AI inference", 65: "Model compression", 66: "Chat with AI", 67: "Deep research", 68: "Drug discovery", 69: "Media placement",
  70: "AI routing", 71: "Sales leads", 73: "Visual AI testing", 74: "Open source", 75: "Cloud storage", 76: "AI coding",
  77: "Crypto liquidity", 78: "Agent security", 79: "Trading contest", 80: "Robotics AI", 81: "Model training", 82: "Token locking",
  83: "Math problems", 84: "AI voice", 85: "Video upscaling", 86: "Server rental", 87: "Agent testing", 88: "Investing",
  89: "Trading signals", 90: "Private inference", 91: "Data forecasts", 92: "Decision models", 93: "Creator marketing", 94: "Private cloud",
  95: "AI inference", 96: "Verified inference", 97: "Model compression", 98: "Gaming AI", 99: "Model editing", 100: "AI research",
  101: "Social analysis", 102: "Model training", 103: "AI inference", 104: "Crypto research", 105: "File transfer", 106: "GPU rental",
  107: "Genomics", 108: "Chip design", 110: "Green computing", 111: "Science data", 112: "Robotics data", 113: "Agent browser",
  114: "AI agents", 115: "Creator tools", 116: "Physics AI", 117: "AI video", 118: "AI with memory", 119: "Training data",
  120: "Model training", 121: "Business agents", 122: "Mining guides", 123: "Trading signals", 124: "Drone AI", 125: "Model training",
  126: "AI video", 127: "Small AI models", 128: "GPU rental", 129: "Small AI models", 130: "CPU servers", 131: "Robot data",
  132: "AI inference", 133: "AI translation", 134: "Crypto tracing", 135: "GPU capacity", 136: "Adult AI", 137: "Faster inference",
  139: "Creative AI", 140: "Fraud detection", 141: "Model hosting", 142: "Medical imaging",
};

/** Its two words, or undefined: it has none, or the number holds a newer project. */
export const tagOf = (netuid: number, registeredAt: number): string | undefined => (registeredAt <= TAGS_AT ? TAGS[netuid] : undefined);
