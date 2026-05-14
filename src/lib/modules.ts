export const MODULES = {
  THEORYSM: { label: 'Standard Model', color: '#60a5fa', order: 1, blurb: 'QFT, gauge theories, QED/QCD, electroweak, Higgs, flavor.' },
  NUCLEAR: { label: 'Nuclear', color: '#fb923c', order: 2, blurb: 'Shell model, SEMF, collective modes, pairing, giant resonances.' },
  DETECTORS: { label: 'Detectors', color: '#34d399', order: 3, blurb: 'Bethe-Bloch, calorimetry, photodetectors, RICH, gas detectors.' },
  NEWPHYSICS: { label: 'Beyond SM', color: '#a78bfa', order: 4, blurb: 'SUSY, axions, neutrino mass, DM candidates, leptogenesis.' },
  APPLICATIONS: { label: 'Applications', color: '#fbbf24', order: 5, blurb: 'Reactors, fusion, medical physics, quantum sensing.' },
} as const;

export type ModuleKey = keyof typeof MODULES;

export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

export function moduleOf(key: string) {
  return MODULES[key as ModuleKey];
}
