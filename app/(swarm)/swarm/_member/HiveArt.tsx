import HiveField from "./HiveField";

/** The six cells round the core, on the logo's own grid (public/brand/swarm/logo/swarm-mark.svg). */
const RING = [[39, 0], [19.5, 33.775], [-19.5, 33.775], [-39, 0], [-19.5, -33.775], [19.5, -33.775]].map(([x, y]) => `M${x} ${y - 20}l17.32 10v20l-17.32 10-17.32-10v-20z`).join("");

/**
 * The swarm over a page's name: Swarm's honeycomb in Bittensor's black and white, TAO in the core, a subnet on every tile
 * (HiveField.tsx). The plain drawing is what stands without it. It lies over the top of its box, 212 of the box's own --u high.
 */
export default function HiveArt() {
  return (
    <>
      <div className="mp-mark" aria-hidden="true">
        <i className="mp-comb" />
        <i className="mp-comb mp-lit" />
        <svg viewBox="-75 -75 150 150" focusable="false">
          <path className="mp-ring" d={RING} />
          <path className="mp-core" d="M0-16.5 14.29-8.25v16.5L0 16.5-14.29 8.25v-16.5z" />
          <path className="mp-tao" transform="scale(.115) translate(-128 -128)" d="M58 80C58 66 70 55 84 55H197C197 69 185 80 171 80ZM115 80C130 80 142 92 142 107V180C142 192 148 199 158 200 152 203 147 203 143 203 127 203 115 191 115 176Z" />
        </svg>
      </div>
      <HiveField />
    </>
  );
}
