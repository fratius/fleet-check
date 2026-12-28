/**
 * A vehicle for each of the app's 3D models (src/lib/looks/registry.ts), by the model's id: its class, make and model, and
 * what else its record needs to say. tests/model3d.test.mjs and tests/frames.test.mjs try every one of them.
 */
export const VEHICLES = {
  'sprinter-rwd': ['large_van', 'Mercedes-Benz', 'Sprinter'], sprinter: ['large_van', 'Mercedes-Benz', 'eSprinter'], 'sprinter-long': ['large_van_long', 'Mercedes-Benz', 'Sprinter'],
  transit: ['large_van', 'Ford', 'Transit'], 'transit-long': ['large_van_long', 'Ford', 'Transit'], crafter: ['large_van', 'VW', 'Crafter'], 'crafter-long': ['large_van_long', 'VW', 'Crafter'],
  'ducato-l2': ['large_van', 'Fiat', 'Ducato L2H2'], ducato: ['large_van', 'Fiat', 'Ducato'], 'ducato-long': ['large_van_long', 'Fiat', 'Ducato'],
  master: ['large_van', 'Renault', 'Master L2H2'], 'master-long': ['large_van', 'Renault', 'Master'], 'master-l4': ['large_van_long', 'Renault', 'Master'],
  vito: ['midsize_van', 'Mercedes-Benz', 'Vito'], custom: ['midsize_van', 'Ford', 'Transit Custom'], 'custom-long': ['midsize_van', 'Ford', 'Transit Custom L2'],
  t6: ['midsize_van', 'VW', 'Transporter'], 't6-long': ['midsize_van', 'VW', 'Transporter L2'], trafic: ['midsize_van', 'Renault', 'Trafic'], 'trafic-long': ['midsize_van', 'Renault', 'Trafic L2'],
  expert: ['midsize_van', 'Peugeot', 'Expert'], 'expert-long': ['midsize_van', 'Peugeot', 'Expert L3'],
  caddy: ['compact_van', 'VW', 'Caddy'], 'caddy-long': ['compact_van', 'VW', 'Caddy Maxi'], berlingo: ['compact_van', 'Citroën', 'Berlingo'], 'berlingo-long': ['compact_van', 'Citroën', 'Berlingo XL'],
  kangoo: ['compact_van', 'Renault', 'Kangoo'], 'kangoo-long': ['compact_van', 'Renault', 'Kangoo L2'],
  daily: ['large_van', 'Iveco', 'Daily'], 'daily-long': ['large_van_long', 'Iveco', 'Daily'], connect: ['compact_van', 'Ford', 'Transit Connect'], 'connect-long': ['compact_van', 'Ford', 'Transit Connect L2'],
  transporter: ['midsize_van', 'VW', 'Transporter', { modelYear: 2025 }], 'transporter-long': ['midsize_van', 'VW', 'Transporter L2', { modelYear: 2026 }], buzz: ['midsize_van', 'VW', 'ID. Buzz Cargo'],
  edv: ['step_van', 'Rivian', 'EDV 500'], 'edv-long': ['step_van', 'Rivian', 'EDV 700'], transitbox: ['box_truck', 'Ford', 'Transit'], dailybox: ['box_truck', 'Iveco', 'Daily'],
  amarok: ['pickup', 'VW', 'Amarok'], golf: ['car', 'VW', 'Golf'], ignis: ['car', 'Suzuki', 'Ignis'], 'q3-sportback': ['suv', 'Audi', 'Q3 Sportback'],
};
