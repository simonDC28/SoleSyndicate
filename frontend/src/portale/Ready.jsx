import Words from './Words';
import Wordmark from './Wordmark';
import ShoeModel from './ShoeModel';
import sambaModel from '../assets/portale/samba.glb?url';
import { ASSETS } from './assets';
import { COPY } from './copy';

export default function Ready({ shoeImage, onMore, onStart }) {
  return (
    <section className="pt-ready" data-ready-section aria-label="Everything ready">
      <div className="pt-ready-wordmark" data-ready="wordmark">
        <Wordmark text={COPY.wordmark} />
      </div>

      <div className="pt-ready-card" data-ready="card">
        <div className="pt-ready-float" data-ready="float">
          <ShoeModel
            model={sambaModel}
            poster={shoeImage}
            alt="Adidas Samba sneaker"
            className="pt-ready-stage"
            stageProps={{ 'data-ready': 'tilt' }}
          />
        </div>
      </div>

      <h2 className="pt-h2" aria-label={`${COPY.readyTop} ${COPY.readyBottom}`}>
        <span className="pt-h2-line pt-h2-top" aria-hidden="true" data-ready="line1">
          <Words text={COPY.readyTop} className="pt-word" />
        </span>
        <span className="pt-h2-line pt-h2-bottom" aria-hidden="true" data-ready="line2">
          <Words text={COPY.readyBottom} className="pt-word" />
        </span>
      </h2>

      <button type="button" className="pt-more" data-ready="more" onClick={onMore}>
        <img src={ASSETS.iconPlus} alt="" width="23" height="23" />
        <span className="pt-ui pt-trim">{COPY.more}</span>
      </button>

      <p className="pt-ready-text pt-body pt-trim" data-ready="text">
        {COPY.readyText}
      </p>

      <button type="button" className="pt-btn pt-btn-dark pt-ready-button" data-ready="button" onClick={onStart}>
        <span className="pt-small pt-trim">{COPY.readyButton}</span>
      </button>

      <div className="pt-scroll-hint pt-body pt-trim" data-ready="scroll">
        {COPY.scroll}
      </div>
    </section>
  );
}
