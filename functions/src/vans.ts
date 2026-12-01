/**
 * What a van is called: its number plate (the app's src/lib/vans.ts holds the same rule). A DSP runs tens of the
 * same model, so the plate tells them apart (product owner, 2026-11-02). Vans saved without a plate go by their name.
 * Records the server writes keep this in vehicleName, so notifications, the Data tab and Excel show the plate.
 */
export function vanName(v: { plate?: string | null; name?: string | null } | null | undefined): string {
  if (!v) return '';
  return String(v.plate || '').trim() || String(v.name || '').trim();
}

/** World manufacturer codes of the demo company's makes. */
const WMI: Record<string, string> = { 'Mercedes-Benz': 'W1V', Ford: 'WF0', Rivian: '7FC', Volkswagen: 'WV1', Fiat: 'ZFA', Renault: 'VF1', 'Citroën': 'VF7' };
/** Model-year letters of a VIN's 10th place. */
const VIN_YEAR: Record<number, string> = { 2022: 'N', 2023: 'P', 2024: 'R', 2025: 'S', 2026: 'T' };

/**
 * A made-up VIN for the demo company's van number n: 17 characters like a real one (maker, model, check digit, model
 * year, plant, serial), without I, O or Q. They had 16, so a demo van's Vehicle section couldn't be saved (blind test,
 * 26 Nov 2026, fix plan 6.5).
 */
export function demoVin(make: string, n: number): string {
  const year = VIN_YEAR[2022 + (n % 3)];
  return `${WMI[make] || 'WDB'}9${String(7000 + ((n * 137) % 3000)).padStart(4, '0')}0${year}A${String(431208 + ((n * 911) % 560000)).padStart(6, '0')}`;
}
