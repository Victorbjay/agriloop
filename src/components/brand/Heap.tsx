import { piece, random } from '@/components/brand/Texture';
import { materialById, type MaterialId } from '@/lib/materials';

const GROUND = 300;
const CENTRE = 400;
const SACK_HEIGHT = 66;

/** A mound: steep at the edges, rounded at the top. */
const profile = (u: number) => 1 - Math.abs(u) ** 1.7;

/** Fixed places inside the mound, so a growing heap keeps its pieces. */
function places(material: MaterialId) {
  const next = random(`heap-${material}`);
  const out: { u: number; t: number; angle: number; size: number; tone: number }[] = [];
  while (out.length < 900) {
    const u = next() * 2 - 1;
    const t = next();
    if (t > profile(u)) continue;
    out.push({ u, t, angle: Math.round(next() * 70 - 35), size: 0.6 + next() * 0.45, tone: next() });
  }
  return out;
}

/**
 * The seller's pile, drawn to rough scale beside a 50 kg sack. Volume grows with
 * weight, so height grows with its cube root.
 */
export function Heap({ material, kg, className }: { material: MaterialId; kg: number; className?: string }) {
  const { tones, name } = materialById(material);
  const height = SACK_HEIGHT * Math.cbrt(kg / 500);
  const half = height * 1.25;
  const count = Math.round(Math.min(900, (half * height) / 60));
  const steps = Array.from({ length: 41 }, (_, i) => i / 20 - 1);
  const outline = steps.map((u) => `${(CENTRE + u * half).toFixed(1)} ${(GROUND - profile(u) * height).toFixed(1)}`);
  // On big heaps the sack stands in front, so it stays in view on a phone.
  const sackX = Math.max(CENTRE - half - 46, 180);

  return (
    <svg viewBox="0 20 800 300" preserveAspectRatio="xMidYMax meet" className={className} role="img" aria-label={`A heap of ${name.toLowerCase()} beside a 50 kilogram sack`}>
      <ellipse cx={CENTRE} cy={GROUND} rx={half * 1.12} ry="9" fill="#00000033" />
      <path d={`M${outline.join(' L')}Z`} fill={tones[0]} />
      {/* Keyed by material so a new choice tips a fresh load onto the ground. */}
      <g key={material} className="heap-drop">
        {places(material)
          .slice(0, count)
          .map((p, i) => (
            <g
              key={i}
              transform={`translate(${(CENTRE + p.u * half).toFixed(1)} ${(GROUND - p.t * height).toFixed(1)}) rotate(${p.angle})`}
            >
              {piece(material, p.tone > 0.5 ? tones[1] : tones[2], p.size)}
            </g>
          ))}
      </g>
      <g transform={`translate(${sackX} ${GROUND})`}>
        <ellipse cy="0" rx="26" ry="5" fill="#00000033" />
        <path d={`M-19 0 C-25 -20 -22 -46 -13 -55 L-9 -${SACK_HEIGHT} L9 -${SACK_HEIGHT} L13 -55 C22 -46 25 -20 19 0Z`} fill="#e8dfc8" />
        <path d="M-12 -55 H12" stroke="#7d6f52" strokeWidth="3" />
        <text y="-24" textAnchor="middle" fontSize="12" fontWeight="700" fill="#4a3f2a">50 kg</text>
      </g>
    </svg>
  );
}
