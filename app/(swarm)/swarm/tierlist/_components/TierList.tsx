/**
 * The tier list's HTML, which engine.js fills and runs (its ids and classes are the engine's own names). One thing at a
 * time: the coins to tap, the six tiers, then what to do with the list, which shows once a coin is ranked. Everything
 * else is in the More menu. A server component; React never changes any of it.
 */

const CATEGORIES = [
  { id: "top-marketcap", label: "Top 20" },
  { id: "subnets", label: "Subnets" },
  { id: "ai", label: "AI" },
  { id: "rwa", label: "RWA" },
  { id: "gaming", label: "Gaming" },
  { id: "meme", label: "Meme" },
] as const;

/** The names as the engine first shows them (engine.js TIER_LABELS). */
const TIERS = [
  { tier: "S", name: "GENERATIONAL" },
  { tier: "A", name: "STRONG BAG" },
  { tier: "B", name: "SOLID" },
  { tier: "C", name: "RETHINK" },
  { tier: "D", name: "TRIM IT" },
  { tier: "F", name: "EXIT NOW" },
] as const;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const CLOSE = "m6 6 12 12M18 6 6 18";

export default function TierList() {
  return (
    <>
      <section className="tl-top" aria-labelledby="tl-h1">
        <h1 id="tl-h1">Crypto Tier List</h1>
        <p className="tl-sub">Tap a coin, then pick its tier.</p>
        <noscript>
          <p className="tl-sub">Turn on JavaScript to use it.</p>
        </noscript>
        <div id="modeBanner" className="tl-banner" role="status" hidden>
          <span id="modeBannerText" />
          <button id="modeBannerCta" className="tl-btn" type="button" hidden>
            Make your own
          </button>
        </div>
        <div className="tl-add">
          <div className="search-wrapper">
            <Icon d="M11 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm5 11.5 4.5 4.5" />
            <input
              type="text"
              id="coinInput"
              placeholder="Search any coin or subnet"
              autoComplete="off"
              spellCheck={false}
              aria-label="Search for a coin or subnet to add"
              aria-autocomplete="list"
              role="combobox"
              aria-expanded="false"
              aria-controls="searchResults"
            />
            <button id="addCoinBtn" type="button" aria-label="Add the coin you typed">
              Add
            </button>
            <div id="searchResults" className="search-results" role="listbox" aria-label="Search results" />
          </div>
          <div className="tl-chips" role="group" aria-label="Coins by category">
            {CATEGORIES.map((c, i) => (
              <button key={c.id} className="tl-chip" type="button" data-category={c.id} aria-pressed={i === 0}>
                {c.label}
              </button>
            ))}
            <button id="catalogAddAll" className="tl-all" type="button">
              Add all
            </button>
          </div>
          <div id="catalogGrid" className="catalog-grid" />
        </div>
      </section>

      <div className="tl-work">
        <section className="tl-board" id="tierBoard" aria-label="Your tier list" tabIndex={-1}>
          {TIERS.map((t) => (
            <div key={t.tier} className={`tier-row tier-${t.tier.toLowerCase()}`} data-tier={t.tier} role="region" aria-label={`${t.tier} tier`}>
              <div className="tier-label">
                <span className="tier-letter">{t.tier}</span>
                <span className="tier-name">{t.name}</span>
                <span className="tier-count" data-tier={t.tier} hidden />
              </div>
              <div className="tier-content empty" data-tier={t.tier} role="group" aria-label={`${t.tier} tier coins`} />
            </div>
          ))}
          <div className="tl-act">
            <button id="exportBtn" className="tl-btn tl-main" type="button">
              <span>Save picture</span>
            </button>
            <button id="shareBtn" className="tl-btn" type="button">
              <span>Post on X</span>
            </button>
            <button id="copyLinkBtn" className="tl-btn" type="button">
              <span>Copy link</span>
            </button>
            <div className="menu-wrap">
              <button id="moreBtn" className="tl-btn tl-more" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="moreMenu" aria-label="More">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="5.5" cy="12" r="1.7" />
                  <circle cx="12" cy="12" r="1.7" />
                  <circle cx="18.5" cy="12" r="1.7" />
                </svg>
              </button>
              <div id="moreMenu" className="tl-menu" hidden>
                <button id="submitBtn" className="menu-item" type="button">
                  <span>Ask Jesus to rank them</span>
                </button>
                <button id="degenToggle" className="menu-item" type="button" aria-pressed="false">
                  Degen names
                </button>
                <button id="helpBtn" className="menu-item" type="button">
                  How it works
                </button>
                <button id="clearBtn" className="menu-item" type="button">
                  Unrank every coin
                </button>
                <button id="resetBtn" className="menu-item menu-item-danger" type="button">
                  Start over
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="tray-col">
          <section id="tray" className="tray" aria-labelledby="coinPoolTitle">
            <div className="tray-head">
              <h2 id="coinPoolTitle">Unranked</h2>
              <span id="poolCount" className="count-pill">
                0
              </span>
              <button id="trayToggle" className="tl-x" type="button" aria-expanded="true" aria-controls="coinContainer" aria-label="Hide unranked coins">
                <Icon d="m6 9 6 6 6-6" />
              </button>
            </div>
            <div id="coinContainer" className="coin-grid" aria-label="Unranked coins" />
          </section>
        </div>
      </div>

      <div id="tierPicker" className="tier-picker" role="dialog" aria-modal="false" aria-labelledby="tierPickerTitle" hidden>
        <div className="tp-head">
          {/* the engine sets its picture */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img id="tierPickerLogo" className="tp-logo" alt="" width={40} height={40} />
          <div className="tp-id">
            <strong id="tierPickerTitle" />
            <span id="tierPickerName" />
          </div>
          <button id="tierPickerClose" className="tl-x" type="button" aria-label="Close">
            <Icon d={CLOSE} />
          </button>
        </div>
        <div className="tp-tiers" role="group" aria-label="Move to a tier">
          {TIERS.map((t) => (
            <button key={t.tier} type="button" className={`pick tier-${t.tier.toLowerCase()}`} data-tier={t.tier}>
              <span className="pick-letter">{t.tier}</span>
            </button>
          ))}
        </div>
        <div className="tp-foot">
          <button id="tierPickerPool" className="tl-btn" type="button">
            Unrank
          </button>
          <button id="tierPickerRemove" className="tl-btn tl-danger" type="button">
            Remove coin
          </button>
        </div>
      </div>

      <div id="toastStack" aria-live="polite" aria-atomic="false" />

      <div id="helpModal" className="help-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="helpModalTitle" aria-hidden="true">
        <div className="help-modal">
          <button className="tl-x help-close" type="button" aria-label="Close" data-close-help="">
            <Icon d={CLOSE} />
          </button>
          <h2 id="helpModalTitle">How it works</h2>
          <ol className="help-steps">
            <li>Tap the coins you want. They wait in Unranked.</li>
            <li>Tap a coin and pick its tier, or drag it there. On a phone, press and hold to drag.</li>
            <li>Click a tier&apos;s name to change it.</li>
            <li>Save the picture or copy the link. Your list stays in this browser.</li>
          </ol>
        </div>
      </div>
    </>
  );
}
