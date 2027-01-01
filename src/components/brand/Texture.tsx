import { materialById, type MaterialId } from '@/lib/materials';

/** Small seeded generator so server and browser draw the identical pile. */
export function random(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** One piece of the material, centred on 0,0. */
export function piece(material: MaterialId, fill: string, s: number) {
  switch (material) {
    case 'rice_husk':
      return <ellipse rx={r1(9 * s)} ry={r1(2.6 * s)} fill={fill} />;
    case 'cassava_peels':
      return <path d={`M${r1(-16 * s)} 0 Q0 ${r1(-17 * s)} ${r1(16 * s)} ${r1(-2 * s)} Q0 ${r1(-7 * s)} ${r1(-16 * s)} 0Z`} fill={fill} />;
    case 'maize_stalks':
      return <rect x={r1(-28 * s)} y={r1(-3.5 * s)} width={r1(56 * s)} height={r1(7 * s)} rx={r1(2 * s)} fill={fill} />;
    case 'palm_kernel_shells':
      return <path d={`M${r1(-10 * s)} ${r1(2 * s)} L${r1(-3 * s)} ${r1(-9 * s)} L${r1(9 * s)} ${r1(-4 * s)} L${r1(7 * s)} ${r1(7 * s)} L${r1(-4 * s)} ${r1(8 * s)}Z`} fill={fill} />;
    case 'cocoa_pods':
      return (
        <g fill={fill}>
          <ellipse rx={r1(19 * s)} ry={r1(10 * s)} />
          <path d={`M${r1(-17 * s)} 0 H${r1(17 * s)} M${r1(-13 * s)} ${r1(-5 * s)} H${r1(13 * s)} M${r1(-13 * s)} ${r1(5 * s)} H${r1(13 * s)}`} stroke="#00000040" strokeWidth={r1(1.4 * s)} />
        </g>
      );
    case 'poultry_manure':
      return <circle r={r1(4.5 * s)} fill={fill} />;
    case 'cow_dung':
      return <ellipse rx={r1(13 * s)} ry={r1(9 * s)} fill={fill} />;
    case 'sawdust':
      return <rect x={r1(-3 * s)} y={r1(-1.8 * s)} width={r1(6 * s)} height={r1(3.6 * s)} fill={fill} />;
  }
}

const COUNT: Record<MaterialId, number> = {
  rice_husk: 230, cassava_peels: 110, maize_stalks: 60, palm_kernel_shells: 140,
  cocoa_pods: 60, poultry_manure: 240, cow_dung: 90, sawdust: 320,
};

/** The material seen from above: the product's picture, drawn rather than photographed. */
export function Texture({ material, seed = '', className }: { material: MaterialId; seed?: string; className?: string }) {
  const { tones, name } = materialById(material);
  const next = random(material + seed);
  return (
    <svg viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label={`Illustration of ${name.toLowerCase()}`}>
      <rect width="320" height="240" fill={tones[0]} />
      {Array.from({ length: COUNT[material] }, (_, i) => (
        <g key={i} transform={`translate(${r1(next() * 320)} ${r1(next() * 240)}) rotate(${Math.round(next() * 360)})`}>
          {piece(material, tones[next() > 0.5 ? 1 : 2], 0.7 + next() * 0.7)}
        </g>
      ))}
    </svg>
  );
}
