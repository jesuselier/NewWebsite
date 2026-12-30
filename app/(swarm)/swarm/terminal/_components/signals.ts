"use client";

import { SIGNALS_URL } from "@/lib/hub/deskAsk";
import { POLL_MS, type SignalsView } from "@/lib/hub/signals";
import { useAnswer, type Answer } from "./answer";

export type Signals = Answer<SignalsView>;
const every = (): number => POLL_MS;
/** The signals as our server has them (api/hub/signals). */
export const useSignals = (on: boolean): Signals => useAnswer(SIGNALS_URL, on, every);
