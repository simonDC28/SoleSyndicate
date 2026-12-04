import pinImage from '../assets/placeholder.png';

// Red map pin used wherever a location is shown (replaces the pin emoji).
export default function LocationPin({ size = 14 }) {
  return (
    <img
      src={pinImage}
      alt=""
      aria-hidden="true"
      className="loc-pin"
      width={size}
      height={size}
    />
  );
}