import dynamic from "next/dynamic";
import { part } from "@/lib/hub/newer";

// What the search (subnets/_components/Finder.tsx) opens for a pasted wallet: its window,
// loaded when it is needed.
const load = () => import("./WalletLook");
export const WalletLook = dynamic(() => part(load), { ssr: false });
/** What a wallet holds is for members; the page's look says who is signed in, the numbers' own routes who may read them. */
export const signedIn = (): boolean => typeof document !== "undefined" && document.documentElement.hasAttribute("data-in");
/** On its way as soon as a member opens a search. */
export const warmLook = (): void => {
  if (signedIn()) load().catch(() => undefined);
};
