import { useId } from 'react';

const BOLT = '55.6,18 30,54.8 47.6,54.8 41.2,82 70,43.6 52.4,43.6 62.8,18';

/** Zero+'s logo: a blue lightning bolt outlined in yellow on black (matches electron/icon.cjs). */
export function BrandMark({ size = 26 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" shapeRendering="geometricPrecision">
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" y1="0.18" x2="0" y2="0.82">
          <stop offset="0" stopColor="#46aaff" />
          <stop offset="1" stopColor="#1469ff" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="22" fill="#08090c" />
      <polygon points={BOLT} fill={`url(#${id}-fill)`} stroke="#ffd23f" strokeWidth="4.5" strokeLinejoin="round" />
    </svg>
  );
}
