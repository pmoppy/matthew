import { eanModules } from '../lib/ean';

/** A scannable EAN-13: bars, with the digits underneath in the usual 1-6-6 groups. Always black on white. */
export function EanBars({ code, className = 'rk-ean' }: { code: string; className?: string }) {
  const m = eanModules(code);
  if (!m) return <span className="rk-ean-bad">{code}</span>;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  return (
    <svg className={className} viewBox="-9 0 113 66" role="img" aria-label={`EAN ${code}`}>
      <rect x="-9" y="0" width="113" height="66" fill="#fff" />
      {[...m].map((b, i) => (b === '1' ? <rect key={i} x={i} y="2" width="1" height={guard.has(i) ? 56 : 51} fill="#000" /> : null))}
      <g fontFamily="ui-monospace, monospace" fontSize="8" fill="#000" textAnchor="middle">
        <text x="-4.5" y="62">{code[0]}</text>
        <text x="24" y="62" letterSpacing="1.6">{code.slice(1, 7)}</text>
        <text x="70" y="62" letterSpacing="1.6">{code.slice(7)}</text>
      </g>
    </svg>
  );
}
