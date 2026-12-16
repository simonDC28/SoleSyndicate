import Words from './Words';
import { COPY } from './copy';

// The two buttons are for signed-in members only.
export default function HeroCopy({ onShop, onSell, signedIn = false }) {
  return (
    <div className="pt-hero-copy" data-hero-copy>
      <div className="pt-hero-col">
        <div className="pt-badge" data-intro="badge">
          <span className="pt-badge-square" />
          <span className="pt-small pt-trim">{COPY.badge}</span>
        </div>
        <h1 className="pt-h1 pt-trim" aria-label={COPY.headline.join(' ')} data-intro="headline">
          {COPY.headline.map((line) => (
            <span key={line} className="pt-h1-line" aria-hidden="true">
              <Words text={line} className="pt-word" />
            </span>
          ))}
        </h1>
      </div>

      <div
        className={`pt-hero-buttons ${signedIn ? '' : 'is-hidden'}`}
        data-intro="buttons"
        aria-hidden={!signedIn}
      >
        <button type="button" className="pt-btn pt-btn-light" onClick={onShop}>
          <span className="pt-small pt-trim">{COPY.shop}</span>
        </button>
        <button type="button" className="pt-btn pt-btn-outline" onClick={onSell}>
          <span className="pt-small pt-small-strong pt-trim">{COPY.sell}</span>
        </button>
      </div>

      <p className="pt-lead pt-body pt-trim" data-intro="lead">
        {COPY.lead}
      </p>
    </div>
  );
}