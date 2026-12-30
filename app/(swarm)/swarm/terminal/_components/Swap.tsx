import { TILES } from "@/lib/hub/terminal";

const SIZES = [1, 5, 10, 25];

/** Its title bar: the two ways a trade can go. */
export const SwapHead = () => <><h2 className="sr-only">{TILES.swap.name}</h2><span className="tsw-way" aria-hidden="true"><i data-on="">Buy</i><i>Sell</i></span></>;

/** Where buying and selling will be (Jesus, Dec 30, 2026: "buy/sell you can have a coming soon teaser"): a picture of it, nothing in it can be pressed. */
export default function Swap({ name }: { name: string }) {
  return (
    <div className="tsw">
      <div aria-hidden="true">
        <p><b>0</b><span>TAO</span></p>
        <ul>{SIZES.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      <p className="tsw-go"><span className="sr-only">Buying and selling {name} from here: </span>Coming soon</p>
    </div>
  );
}
