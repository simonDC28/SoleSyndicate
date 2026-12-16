// Big pale brand wordmark, drawn as SVG text stretched to the full width (Geist, steel colour).
export default function Wordmark({ text }) {
  return (
    <svg
      className="pt-wordmark-svg"
      viewBox="0 0 1400 192"
      preserveAspectRatio="none"
      role="img"
      aria-label={text}
    >
      <text
        x="0"
        y="150"
        fontSize="190"
        fontWeight="400"
        fill="#99B6D2"
        textLength="1400"
        lengthAdjust="spacingAndGlyphs"
      >
        {text}
      </text>
    </svg>
  );
}
