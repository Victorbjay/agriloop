/** Material facts used for textures and guidance. Prices are indicative only. */

export type MaterialId =
  | 'cassava_peels'
  | 'rice_husk'
  | 'maize_stalks'
  | 'palm_kernel_shells'
  | 'cocoa_pods'
  | 'poultry_manure'
  | 'cow_dung'
  | 'sawdust';

export interface Material {
  id: MaterialId;
  name: string;
  pricePerKg: number;
  /** Ground colour and two piece colours used to draw the texture. */
  tones: [string, string, string];
  usedFor: string;
  uses: string[];
}

export const MATERIALS: Material[] = [
  { id: 'cassava_peels', name: 'Cassava peels', pricePerKg: 45, tones: ['#8a6a48', '#e9dcc0', '#b8946a'], usedFor: 'animal feed and biogas', uses: ['Dried and milled into livestock feed', 'Digested into cooking gas', 'Fermented into ethanol'] },
  { id: 'rice_husk', name: 'Rice husk', pricePerKg: 30, tones: ['#b58e45', '#ead391', '#cfae63'], usedFor: 'briquettes and building blocks', uses: ['Pressed into fuel briquettes', 'Burned for boiler heat', 'Ash mixed into cement blocks'] },
  { id: 'maize_stalks', name: 'Maize stalks', pricePerKg: 25, tones: ['#6f7a35', '#d4c96f', '#a9a84b'], usedFor: 'fodder and compost', uses: ['Chopped into dry-season fodder', 'Composted back into soil', 'Pulped for packaging board'] },
  { id: 'palm_kernel_shells', name: 'Palm kernel shells', pricePerKg: 90, tones: ['#2b1a10', '#7a4a26', '#a06a3a'], usedFor: 'industrial boiler fuel', uses: ['Replaces coal or diesel in boilers', 'Turned into activated carbon', 'Used as road and yard fill'] },
  { id: 'cocoa_pods', name: 'Cocoa pods', pricePerKg: 35, tones: ['#4a2616', '#b9621f', '#d99a2b'], usedFor: 'potash and fertiliser', uses: ['Ash processed into potash for soap', 'Composted into organic fertiliser', 'Dried into feed supplement'] },
  { id: 'poultry_manure', name: 'Poultry manure', pricePerKg: 55, tones: ['#5d5446', '#a79c86', '#ddd5c2'], usedFor: 'organic fertiliser', uses: ['Pelletised fertiliser', 'Biogas feedstock', 'Fish pond fertiliser'] },
  { id: 'cow_dung', name: 'Cow dung', pricePerKg: 20, tones: ['#3c3a22', '#6b6436', '#948a4c'], usedFor: 'biogas and soil', uses: ['Digested into biogas', 'Composted into manure', 'Dried into cooking fuel'] },
  { id: 'sawdust', name: 'Sawdust', pricePerKg: 28, tones: ['#c89a66', '#f0d3a6', '#a8763f'], usedFor: 'briquettes and bedding', uses: ['Poultry house bedding', 'Fuel briquettes', 'Mushroom growing substrate'] },
];

export const materialById = (id: string): Material => MATERIALS.find((m) => m.id === id) ?? MATERIALS[0];

/** Listings can carry other waste types; those get a neutral texture. */
export const textureFor = (wasteType: string): MaterialId =>
  MATERIALS.find((m) => m.id === wasteType)?.id ?? 'sawdust';

// Older records can lack a number; showing that beats crashing the page.
export const naira = (n: number) =>
  Number.isFinite(Number(n)) ? `₦${Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 })}` : 'price not given';

export const weight = (kg: number) => {
  const n = Number(kg);
  if (!Number.isFinite(n)) return 'weight not given';
  return n >= 1000 ? `${(n / 1000).toLocaleString('en-NG', { maximumFractionDigits: 1 })} t` : `${n.toLocaleString('en-NG')} kg`;
};
