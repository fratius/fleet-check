/**
 * A van's number plates on its 3D model: its own number (lib/plate.ts says what is where) on a flat plate where the
 * measured vehicle has them (`Look.model.plates`), front and rear, each on its holder.
 */
import * as THREE from 'three';

import type { Look } from '@/lib/exact/types';
import { PLATE, PLATE_PAINT, plateArt } from '@/lib/plate';

/** The plate's picture, or null when there's no number to show. `k`: picture points per millimetre. */
export function platePicture(number: string, k = 3): HTMLCanvasElement | null {
  const a = plateArt(number);
  if (!a) return null;
  const { w, h, top, tall, line, band, round, seal, sealY } = PLATE;
  const c = document.createElement('canvas');
  c.width = w * k; c.height = h * k;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(k, k);
  g.fillStyle = PLATE_PAINT.white; g.fillRect(0, 0, w, h);
  // The black line just inside the white edge, and the blue field inside the line.
  const edge = new Path2D(), r = round - 3.5;
  edge.moveTo(3.5 + r, 3.5); edge.arcTo(w - 3.5, 3.5, w - 3.5, h - 3.5, r); edge.arcTo(w - 3.5, h - 3.5, 3.5, h - 3.5, r); edge.arcTo(3.5, h - 3.5, 3.5, 3.5, r); edge.arcTo(3.5, 3.5, w - 3.5, 3.5, r); edge.closePath();
  g.save(); g.clip(edge); g.fillStyle = PLATE_PAINT.blue; g.fillRect(0, 0, band, h); g.restore();
  g.strokeStyle = PLATE_PAINT.black; g.lineWidth = 2.6; g.stroke(edge);
  // Twelve stars, and the country's letter where the number says it.
  g.fillStyle = PLATE_PAINT.stars;
  const mid = (band + 4) / 2, high = a.country ? 36 : h / 2;
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 6, x = mid + 13.5 * Math.sin(t), y = high - 13.5 * Math.cos(t);
    g.beginPath();
    for (let j = 0; j < 10; j++) { const q = (j * Math.PI) / 5, d = j % 2 ? 1.15 : 2.9; g.lineTo(x + d * Math.sin(q), y - d * Math.cos(q)); }
    g.fill();
  }
  const letters = (chars: typeof a.chars, x: number, y: number, sx: number, sy: number, color: string) => {
    g.save();
    g.translate(x, y); g.scale(sx, sy);
    g.strokeStyle = g.fillStyle = color; g.lineWidth = line; g.font = `700 ${tall * 1.36}px Arial, sans-serif`; g.textAlign = 'center';
    for (const q of chars) {
      g.save(); g.translate(q.x, 0); g.beginPath(); g.rect(0, 0, q.w, tall); g.clip();
      if (q.d) g.stroke(new Path2D(q.d)); else g.fillText(q.ch, q.w / 2, tall, q.w);
      g.restore();
    }
    g.restore();
  };
  if (a.country) { const d = plateArt(a.country)!.chars; letters(d, mid - d[0].w * 0.15, 72, 0.3, 0.3, PLATE_PAINT.white); }
  if (a.seal !== null) {
    const x = a.x + a.seal * a.squeeze, q = Math.min(1, a.squeeze * 1.1);
    g.fillStyle = PLATE_PAINT.seal; g.strokeStyle = PLATE_PAINT.edge; g.lineWidth = 1.2;
    g.beginPath(); g.arc(x, sealY, (seal / 2) * q, 0, 2 * Math.PI); g.fill(); g.stroke();
    g.beginPath(); g.arc(x, sealY, (seal / 2 - 6) * q, 0, 2 * Math.PI); g.stroke();
  }
  letters(a.chars, a.x, top, a.squeeze, 1, PLATE_PAINT.black);
  return c;
}

/** A flat rounded rectangle round the middle, in metres. */
function rounded(w: number, h: number, r: number): THREE.Shape {
  const x = w / 2, y = h / 2, s = new THREE.Shape();
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}

/** The plates as a group for the scene, and how to give its memory back; null when the van has no number. */
export function plates(number: string, at: Look['model']['plates'], sharp: number): { group: THREE.Group; free(): void } | null {
  const picture = platePicture(number);
  if (!picture) return null;
  const W = PLATE.w / 1000, H = PLATE.h / 1000, R = PLATE.round / 1000;
  const map = new THREE.CanvasTexture(picture);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = sharp;
  const face = new THREE.ShapeGeometry(rounded(W, H, R), 6), uv = face.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + 0.5, uv.getY(i) / H + 0.5);
  // A real plate throws light back: a little brighter than the paint round it, so the number reads well in the shade too.
  const paint = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0, emissive: '#FFFFFF', emissiveMap: map, emissiveIntensity: 0.2 });
  const black = new THREE.MeshStandardMaterial({ color: PLATE_PAINT.holder, roughness: 0.75, metalness: 0, envMapIntensity: 0.5 });
  const group = new THREE.Group(), backs: THREE.BufferGeometry[] = [];
  for (const p of at) {
    const n = new THREE.Vector3(...(p.n as [number, number, number])).normalize(), x = new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const one = new THREE.Group();
    one.matrixAutoUpdate = false;
    one.matrix.makeBasis(x, new THREE.Vector3().crossVectors(n, x), n).setPosition(p.at[0], p.at[1], p.at[2]);
    const back = new THREE.ExtrudeGeometry(rounded(W + 2 * p.rim, H + 2 * p.rim, Math.max(0.004, R + p.rim)), { depth: p.back, bevelEnabled: false, curveSegments: 6 });
    back.translate(0, 0, -p.back - 0.0012);
    backs.push(back);
    one.add(new THREE.Mesh(face, paint), new THREE.Mesh(back, black));
    group.add(one);
  }
  return { group, free() { map.dispose(); face.dispose(); paint.dispose(); black.dispose(); backs.forEach((b) => b.dispose()); } };
}
