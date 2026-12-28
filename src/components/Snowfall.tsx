import type { CSSProperties } from 'react';

// Deterministic positions prevent server/client hydration differences.
export default function Snowfall() {
  return (
    <div className="zx-snow" aria-hidden="true">
      {Array.from({ length: 30 }, (_, i) => (
        <span key={i} style={{
          '--snow-x': `${(i * 37 + 11) % 101}%`,
          '--snow-size': `${3 + (i * 7) % 5}px`,
          '--snow-duration': `${13 + (i * 3) % 11}s`,
          '--snow-delay': `-${(i * 7) % 23}s`,
          '--snow-drift': `${(i % 2 ? 1 : -1) * (20 + (i * 13) % 65)}px`,
        } as CSSProperties}/>
      ))}
    </div>
  );
}
