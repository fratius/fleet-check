'use dom';
/**
 * The picture of a measured vehicle's 3D model (lib/exact): drawn with three.js. In the phone apps this file runs in a
 * web view (Expo DOM component, native part in every installed app: `@expo/dom-webview` comes with `expo`), in the web
 * app like any other component. It only draws: the turning, zooming, tapping and the camera's place are worked out by
 * components/van3d.tsx, the same as for the pictures it shows until then, so nothing moves when the model takes over.
 *
 * The model (GLB): metres, x from the front bumper back, y up, z across (+ = the left side); every node one part.
 */
import type { DOMProps } from 'expo/dom';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import type { Look } from '@/lib/exact/types';
import type { Shot } from '@/lib/van3d';

import { plates } from './plates';

/** A damage's dot, where it is in the picture. `approx`: placed by the panel's name only (a dashed edge). */
export interface Mark { key: string; no: string; x: number; y: number; on: boolean; approx: boolean }
/** `waiting`: no connection to load it with; it's tried again by itself. `failed`: it can't be shown on this device. */
export type StageState = 'loading' | 'ready' | 'waiting' | 'failed';
export interface StageProps {
  /** The web app's address ('' in the web app itself), the model's files under it, and the vehicle's length. */
  base: string; model: Look['model']; length: number;
  /** The van's number, for its plates ('' = none: no plates). */
  plate: string;
  w: number; h: number; shot: Shot; marks: Mark[];
  colors: { paper: string; dot: string; dotOn: string };
  onState: (s: StageState) => void | Promise<void>;
  dom?: DOMProps;
}

/** The studio the paint reflects: a bright room with soft boxes above and beside the vehicle. */
function studio(top: number): THREE.Scene {
  const s = new THREE.Scene(), f = (v: number) => v.toFixed(2);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying float h;void main(){float a=smoothstep(-.03,.10,h);vec3 low=vec3(0.40),up=mix(vec3(0.62),vec3(${f(top)}),smoothstep(.0,.9,h));gl_FragColor=vec4(mix(low,up,a),1.);}`,
  })));
  const card = (w: number, h: number, x: number, y: number, z: number, v: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  card(11, 2.2, 0, 7, 0, 5.5);
  for (const z of [7.5, -7.5]) card(12, 1.1, 0, 4.4, z, 4.2);
  for (const x of [-9, 9]) card(1.4, 6, x, 4, 0, 3.6);
  for (const z of [9, -9]) card(14, 0.55, 0, 1.25, z, 0.1);
  card(0.5, 9, -9.5, 1.2, 0, 0.12);
  return s;
}
/** Glass and lenses: see-through, but with the full reflection of the soft boxes. */
function clear(m: THREE.Material) {
  m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>',
      'vec3 env=reflectedLight.indirectSpecular;float mir=max(max(env.r,env.g),env.b);gl_FragColor=vec4(totalDiffuse*diffuseColor.a+env+totalEmissiveRadiance*.6,clamp(diffuseColor.a+mir*.8,0.,1.));');
  };
  m.customProgramCacheKey = () => 'clear';
}
/** Models already loaded in this page (the web app: going from van to van doesn't load them again). */
const loaded = new Map<string, Promise<THREE.Group>>();
function load(url: string): Promise<THREE.Group> {
  let p = loaded.get(url);
  if (!p) {
    p = (async () => {
      const stop = new AbortController(), late = setTimeout(() => stop.abort(), 60_000);
      try {
        const res = await fetch(url, { signal: stop.signal });
        if (!res.ok) throw new Error(`The model answered ${res.status}`);
        const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await res.arrayBuffer(), '');
        const done = new Set<THREE.Material>();
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const t = m.material as THREE.MeshStandardMaterial, glass = /^(glass|lens)(dark|red)?$/.test(t.name);
          if (!done.has(t)) {
            done.add(t);
            if (glass) clear(t);
            if (t.name === 'dark') t.envMapIntensity = 0.15;
            if (t.name.startsWith('lens')) t.envMapIntensity = 0.6;
          }
          if (glass) m.renderOrder = t.name.startsWith('lens') ? 3 : 2;
        });
        return scene;
      } finally { clearTimeout(late); }
    })();
    loaded.set(url, p);
    p.catch(() => loaded.delete(url)); // tried again next time
  }
  return p;
}

interface Scene { aim(s: Shot, w: number, h: number): void; name(plate: string): void; close(): void }
/** Sets the scene up on a canvas and tells how it goes: loading, ready (the first picture is drawn), waiting, failed. */
function open(canvas: HTMLCanvasElement, base: string, model: Look['model'], length: number, say: (s: StageState) => void): Scene {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.5, 60);
  const key = new THREE.DirectionalLight(0xffffff, model.light.key);
  key.position.set(-3, 8, 5);
  scene.add(key);
  let env: THREE.WebGLRenderTarget | null = null, body: THREE.Group | null = null, shown = false, gone = false, frame = 0;
  let now: { s: Shot; w: number; h: number } | null = null, tags: ReturnType<typeof plates> = null, again: ReturnType<typeof setTimeout> | undefined;
  const light = () => {
    env?.dispose();
    const pm = new THREE.PMREMGenerator(gl);
    env = pm.fromScene(studio(model.light.top), 0.012);
    pm.dispose();
    scene.environment = env.texture;
    scene.environmentIntensity = model.light.amb;
  };
  const paint = () => {
    frame = 0;
    if (gone || !now || !body) return;
    const { s, w, h } = now;
    cam.fov = s.fov; cam.aspect = w / h;
    cam.position.set(...s.eye);
    cam.lookAt(...s.at);
    cam.setViewOffset(s.full[0], s.full[1], s.off[0], s.off[1], w, h);
    gl.render(scene, cam);
    if (!shown) { shown = true; say('ready'); }
  };
  const draw = () => { if (!frame && !gone) frame = requestAnimationFrame(paint); };
  // The soft shadow on the ground, worked out from the model once.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.82 }));
  ground.rotation.x = -Math.PI / 2; ground.renderOrder = -1; ground.visible = false;
  ground.scale.set(model.ground[0], model.ground[1], 1); ground.position.set(length / 2, 0.002, 0);
  scene.add(ground);
  // The phone took the graphics memory back (another app): the picture shows until it's given again.
  const lost = (e: Event) => { e.preventDefault(); shown = false; say('loading'); };
  const back = () => { if (gone) return; light(); draw(); };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', back);
  light();
  // (Without its shadow the model still shows; with it, both appear together.)
  const shade = () => new THREE.TextureLoader().loadAsync(base + model.shadow).then((t) => { if (gone) { t.dispose(); return; } ground.material.map = t; ground.material.needsUpdate = true; ground.visible = true; }, () => {});
  const begin = () => {
    Promise.all([load(base + model.file), shade()]).then(([g]) => {
      if (gone) return;
      // A copy (its shapes and paints are shared): two vans of one model can be open at once in the web app.
      body = g.clone();
      scene.add(body);
      draw();
    }, (e) => {
      if (gone) return;
      // No answer (no connection, or too slow a one): again in a while, the page may stay open. Any other trouble stays.
      const later = e instanceof TypeError || (e as Error)?.name === 'AbortError';
      if (!later) console.warn('3D model not loaded', e);
      say(later ? 'waiting' : 'failed');
      if (later) again = setTimeout(begin, 8000);
    });
  };
  begin();
  return {
    aim(s, w, h) {
      if (!now || now.w !== w || now.h !== h) {
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3, Math.max(1, Math.sqrt(3e6 / Math.max(1, w * h)))));
        gl.setSize(w, h, false);
      }
      now = { s, w, h };
      draw();
    },
    name(plate) {
      if (tags) { scene.remove(tags.group); tags.free(); tags = null; }
      try { tags = plates(plate, model.plates, Math.min(8, gl.capabilities.getMaxAnisotropy())); } catch (e) { console.warn('No plates on the model', e); }
      if (tags) scene.add(tags.group);
      draw();
    },
    close() {
      gone = true;
      clearTimeout(again);
      cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
      if (body) scene.remove(body);
      tags?.free();
      ground.geometry.dispose(); ground.material.map?.dispose(); ground.material.dispose();
      env?.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}

export default function Stage({ base, model, length, plate, w, h, shot, marks, colors, onState }: StageProps) {
  const holder = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);
  const tell = useRef(onState);
  useEffect(() => { tell.current = onState; }, [onState]);
  // A canvas of its own each time: one that was given back can't be drawn on again.
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
    holder.current!.prepend(canvas);
    tell.current('loading');
    try { scene.current = open(canvas, base, model, length, (s) => tell.current(s)); } catch (e) { console.warn('No 3D on this device', e); tell.current('failed'); }
    return () => { scene.current?.close(); scene.current = null; canvas.remove(); };
  }, [base, model.file]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (w > 0 && h > 0) scene.current?.aim(shot, w, h); }, [shot, w, h]);
  useEffect(() => { scene.current?.name(plate); }, [plate, base, model.file]);
  return (
    <div ref={holder} aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden', background: colors.paper, touchAction: 'none', userSelect: 'none' }}>
      {marks.map((m) => {
        const size = m.on ? 32 : 26;
        return (
          <div key={m.key} style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, boxSizing: 'border-box', borderRadius: '50%', transform: `translate(${m.x - size / 2}px, ${m.y - size / 2}px)`, zIndex: m.on ? 3 : 2,
            background: m.on ? colors.dotOn : colors.dot, border: `2px ${m.approx ? 'dashed' : 'solid'} ${m.on ? '#000' : '#fff'}`, color: m.on ? '#000' : '#fff', boxShadow: '0 1px 5px rgba(0,0,0,.35)',
            font: `700 ${m.on ? 16 : 14}px/${size - 4}px system-ui, -apple-system, Roboto, Arial, sans-serif`, textAlign: 'center' }}>{m.no}</div>
        );
      })}
    </div>
  );
}
