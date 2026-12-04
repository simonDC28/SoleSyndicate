import { Fragment } from 'react';

// Splits a line into inline-block word spans so GSAP can reveal them one by one.
export default function Words({ text, className }) {
  const words = text.split(' ');
  return words.map((word, i) => (
    <Fragment key={i}>
      <span data-word className={className}>
        {word}
      </span>
      {i < words.length - 1 ? ' ' : null}
    </Fragment>
  ));
}
