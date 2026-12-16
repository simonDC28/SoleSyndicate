import Wordmark from './Wordmark';
import { COPY } from './copy';

export default function Preloader({ counterRef, wordmarkRef, counterWrapRef }) {
  return (
    <div className="pt-preloader" data-preloader>
      <div className="pt-preloader-wordmark" ref={wordmarkRef}>
        <Wordmark text={COPY.wordmark} />
      </div>
      <div className="pt-counter" ref={counterWrapRef} aria-live="off">
        <span ref={counterRef}>00</span>%
      </div>
    </div>
  );
}
