import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type ViewInstance, type ViewStyle } from 'react-native';
import Svg, { G, Polygon, Polyline } from 'react-native-svg';

import { ModelView, canShowModel } from '@/components/model3d';
import type { Mark, StageState } from '@/components/model3d/stage';
import { F, MARKER, T, useColors, hs } from '@/components/ui';
import type { Spec } from '@/lib/frames';
import { t } from '@/lib/i18n';
import { HOME_VIEW, VIEWS, WHOLE, behindBody, camera, pinch, vanMesh, yawTo, type Face3, type Line3, type Pos, type V3, type Zoom } from '@/lib/van3d';

export interface Dot { key: string; label: string; pos: Pos }

/** Mixes two #rrggbb colours: t = 0 gives a, 1 gives b. */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + ((1 << 24) + (ch(16) << 16) + (ch(8) << 8) + ch(0)).toString(16).slice(1);
}
const LIGHT_DIR: V3 = (() => { const v: V3 = [-0.35, 0.9, 0.45]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();
const centroid = (pts: V3[]): V3 => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0] as V3);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const isFace = (d: Line3 | Face3): d is Face3 => (d as Face3).kind !== undefined;

/**
 * The vehicle in 3D with a numbered dot on each damage. Drag sideways to turn it (up and down to tilt), or use the
 * view buttons; two fingers zoom. Tapping a dot selects it and shows `bubble` next to it. `focus` turns the vehicle to
 * face a dot.
 *
 * A measured vehicle (Spec.exact) shows its real 3D model (components/model3d) with its own `plate` on it, front and
 * rear, any other a drawing in its shape. The drawing is also what shows while the model loads (paler, so it reads as
 * loading), and what stays when it can't be shown (no connection, an old phone). Both have the same camera, so every
 * dot is in the same place.
 */
export function Van3D({ sp, plate, dots, selected, onSelect, bubble, focus, height = 340 }: {
  sp: Spec; plate?: string | null; dots: Dot[]; selected: string | null; onSelect: (key: string | null) => void;
  bubble?: React.ReactNode; focus?: { key: string; n: number } | null; height?: number;
}) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [view, setView] = useState<{ yaw: number; pitch: number }>(HOME_VIEW);
  const [zoom, setZoom] = useState<Zoom>(WHOLE);
  const live = useRef(view), liveZoom = useRef(zoom);
  useEffect(() => { live.current = view; liveZoom.current = zoom; }, [view, zoom]);
  const box = useRef<ViewInstance>(null);
  // The 3D model: loading, on (drawn, the drawing is gone), or off (this vehicle has none, or it can't be shown).
  const file = sp.exact && canShowModel() ? sp.exact.model.file : null;
  const [seen, setSeen] = useState<{ file: string | null; state: StageState }>({ file: null, state: 'loading' });
  const model = !file ? 'off' : seen.file !== file || seen.state === 'loading' ? 'loading' : seen.state === 'ready' ? 'on' : 'off';
  // The drawing fades away once the model is there. While it loads longer than a moment, the drawing is all there is.
  const [veil] = useState(() => new Animated.Value(1));
  const [faded, setFaded] = useState<string | null>(null);
  const [waited, setWaited] = useState<string | null>(null);
  const gone = model === 'on' && faded === file, slow = waited === file;
  useEffect(() => {
    if (model === 'on') {
      const fade = Animated.timing(veil, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' });
      fade.start(({ finished }) => { if (finished) setFaded(file); });
      return () => fade.stop();
    }
    veil.setValue(1);
    const wait = setTimeout(() => setWaited(file), 5000);
    return () => clearTimeout(wait);
  }, [model, file, veil]);
  const anim = useRef<number | null>(null);
  const mesh = useMemo(() => vanMesh(sp), [sp]);

  const animateTo = (yaw: number, pitch: number) => {
    if (anim.current != null) cancelAnimationFrame(anim.current);
    const from = live.current, dy = wrap(yaw - from.yaw), dp = pitch - from.pitch, near = liveZoom.current, t0 = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / 420), e = 1 - Math.pow(1 - t, 3);
      setView({ yaw: from.yaw + dy * e, pitch: from.pitch + dp * e });
      if (near.k > 1) setZoom(t < 1 ? { k: 1 + (near.k - 1) * (1 - e), x: near.x * (1 - e), y: near.y * (1 - e) } : WHOLE);
      anim.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => { if (anim.current != null) cancelAnimationFrame(anim.current); }, []);

  // Turn to a damage picked from the list.
  const focusKey = focus ? `${focus.key}#${focus.n}` : '';
  useEffect(() => {
    if (!focus) return;
    const d = dots.find((x) => x.key === focus.key);
    if (!d) return;
    const up = d.pos.n[1] > 0.7;
    animateTo(up ? live.current.yaw : yawTo(d.pos), up ? 1.1 : 0.22);
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The drawing area is inside the 2 px border.
  const cw = w - 4, ch = height - 4;
  const pan = useMemo(() => {
    // One finger turns (sideways first: up and down scrolls the page), two zoom and move the picture.
    let start = { yaw: 0, pitch: 0, dx: 0, dy: 0 }, corner: [number, number] | null = null;
    let held: { from: Zoom; gap: number; mid: [number, number] } | null = null;
    const pair = (e: GestureResponderEvent) => e.nativeEvent.touches.length === 2;
    const sideways = (g: { dx: number; dy: number }, d: number) => Math.abs(g.dx) > d && Math.abs(g.dx) > Math.abs(g.dy) * 1.2;
    const done = () => { held = null; };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: pair,
      onMoveShouldSetPanResponder: (e, g) => pair(e) || sideways(g, 6),
      onMoveShouldSetPanResponderCapture: (e, g) => pair(e) || sideways(g, 10),
      onPanResponderGrant: () => {
        if (anim.current != null) cancelAnimationFrame(anim.current);
        start = { ...live.current, dx: 0, dy: 0 };
        held = null; corner = null;
        box.current?.measure((_x, _y, _w, _h, px, py) => { corner = [px + 2, py + 2]; });
      },
      onPanResponderMove: (e, g) => {
        const t = e.nativeEvent.touches;
        if (t.length >= 2) {
          if (!corner) return;
          const now = { gap: Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY), mid: [(t[0].pageX + t[1].pageX) / 2 - corner[0], (t[0].pageY + t[1].pageY) / 2 - corner[1]] as [number, number] };
          if (held) setZoom(pinch(held.from, held, now, cw, ch)); else held = { from: liveZoom.current, ...now };
          return;
        }
        // One of the two fingers is lifted: the other goes on turning from here.
        if (held) { held = null; start = { ...live.current, dx: g.dx, dy: g.dy }; }
        setView({ yaw: start.yaw - (g.dx - start.dx) * 0.011, pitch: Math.max(0.02, Math.min(1.35, start.pitch + (g.dy - start.dy) * 0.006)) });
      },
      onPanResponderRelease: done,
      onPanResponderTerminate: done,
      onPanResponderTerminationRequest: () => false,
    });
  }, [cw, ch]);
  // A computer: two fingers on the trackpad, or the wheel with Ctrl held (the wheel alone scrolls the page).
  useEffect(() => {
    const el = Platform.OS === 'web' ? (box.current as unknown as HTMLElement | null) : null;
    if (!el?.addEventListener) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), mid: [number, number] = [e.clientX - r.left - 2, e.clientY - r.top - 2];
      setZoom((z) => pinch(z, { gap: 100, mid }, { gap: 100 * Math.exp(-e.deltaY * 0.01), mid }, cw, ch));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [cw, ch]);

  const cam = w ? camera(sp, view.yaw, view.pitch, cw, ch, zoom) : null;
  const ink = c.ink;
  const bodyBase = c.dark ? mix('#1B1E23', MARKER, 0.1) : mix('#FFFFFF', MARKER, 0.2);
  const shade = (n: V3, base: string) => {
    const k = Math.max(0, n[0] * LIGHT_DIR[0] + n[1] * LIGHT_DIR[1] + n[2] * LIGHT_DIR[2]);
    return mix(base, '#000000', (1 - (0.7 + 0.3 * k)) * (c.dark ? 0.6 : 0.55));
  };
  const fillOf = (f: Face3) => f.kind === 'glass' ? (c.dark ? '#0B0D10' : '#3A4250')
    : f.kind === 'wheel' ? '#16181C' : f.kind === 'light' ? (c.dark ? '#D9DDE3' : '#FFFFFF')
      : f.kind === 'dark' ? '#30343A' : shade(f.n, bodyBase);

  const drawn: React.ReactNode[] = [];
  const dotViews: React.ReactNode[] = [];
  const marks: Mark[] = [];
  const at: { x: number; y: number }[] = [];
  if (cam && !gone) {
    const P = (pts: V3[]) => pts.map((p) => { const [x, y] = cam.project(p); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ');
    // A soft shadow on the ground.
    drawn.push(<Polygon key="shadow" points={P([[-0.25, 0, sp.W / 2 + 0.18], [sp.L + 0.25, 0, sp.W / 2 + 0.18], [sp.L + 0.25, 0, -sp.W / 2 - 0.18], [-0.25, 0, -sp.W / 2 - 0.18]])}
      fill={ink} fillOpacity={c.dark ? 0.22 : 0.08} />);
    const visible = mesh.filter((f) => cam.facing(centroid(f.pts), f.n) > 0.01)
      .map((f) => ({ f, z: cam.project(centroid(f.pts))[2] })).sort((a, b) => b.z - a.z);
    for (const { f } of visible) {
      const parts: React.ReactNode[] = [<Polygon key="p" points={P(f.pts)} fill={fillOf(f)} stroke={ink} strokeWidth={1.3} strokeLinejoin="round" />];
      f.details.forEach((d, i) => {
        if (isFace(d)) {
          parts.push(<Polygon key={i} points={P(d.pts)} fill={fillOf(d)} stroke={d.kind === 'wheel' ? ink : ink} strokeWidth={d.kind === 'glass' ? 1 : 1.2} strokeOpacity={d.kind === 'glass' ? 0.6 : 1} />);
          d.details.forEach((dd, j) => { if (!isFace(dd)) parts.push(<Polyline key={`${i}-${j}`} points={P(dd.closed ? [...dd.pts, dd.pts[0]] : dd.pts)} fill="none" stroke="#9DA1A8" strokeWidth={1.2} />); });
        } else {
          parts.push(<Polyline key={i} points={P(d.closed ? [...d.pts, d.pts[0]] : d.pts)} fill="none" stroke={ink} strokeWidth={1} strokeOpacity={d.faint ? 0.35 : 0.7}
            strokeDasharray={d.dashed ? '4 4' : undefined} />);
        }
      });
      drawn.push(<G key={f.key}>{parts}</G>);
    }
  }
  if (cam) {
    for (const d of dots) {
      const lift: V3 = [d.pos.p[0] + d.pos.n[0] * 0.03, d.pos.p[1] + d.pos.n[1] * 0.03, d.pos.p[2] + d.pos.n[2] * 0.03];
      if (cam.facing(d.pos.p, d.pos.n) < 0.08 || (d.pos.mirror && behindBody(sp, d.pos.p, cam.eye))) continue;
      const [x, y] = cam.project(lift);
      const on = d.key === selected, size = on ? 32 : 26;
      if (x < 0 || y < 0 || x > cw || y > ch) continue; // zoomed in: outside the picture
      if (on) at.push({ x, y });
      // On the model the dots are part of its picture, so they turn with it; here they're only what is tapped and read out.
      const bare = gone;
      if (file) marks.push({ key: d.key, no: d.label, x, y, on, approx: d.pos.approx });
      dotViews.push(
        <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={t('Damage {no}', { no: d.label })} hitSlop={8} onPress={() => onSelect(on ? null : d.key)}
          style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
            zIndex: on ? 3 : 2, ...(bare ? null : { backgroundColor: on ? MARKER : c.alert, borderWidth: 2, borderColor: on ? '#000' : '#FFFFFF', borderStyle: d.pos.approx ? 'dashed' : 'solid' }) }}>
          {bare ? null : <Text style={{ fontFamily: F.cond, fontSize: hs(on ? 16 : 14), color: on ? '#000' : '#FFFFFF', lineHeight: on ? 18 : 16 }}>{d.label}</Text>}
        </Pressable>,
      );
    }
  }
  const sel = selected ? dots.find((d) => d.key === selected) : null;
  const anchor = at[0] || null;
  const bw = Math.min(310, cw - 12);
  // The bubble opens just below its dot and may hang over what's under the van; the page has room there.
  const bubbleStyle: ViewStyle | null = anchor && bubble ? {
    position: 'absolute', zIndex: 10, elevation: 10, width: bw, left: Math.max(6, Math.min(cw - bw - 6, anchor.x - bw / 2)), top: anchor.y + 20,
  } : null;

  return (
    <View style={{ gap: 8, zIndex: 5 }}>
      <View ref={box} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} {...pan.panHandlers}
        style={[{ height, backgroundColor: c.paper, borderWidth: 2, borderColor: ink, borderRadius: 4, overflow: 'visible', zIndex: 5 },
          Platform.OS === 'web' ? ({ touchAction: 'pan-y', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle) : null]}>
        {file && cam && model !== 'off' ? (
          <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: 2 }]}>
            <ModelView key={file} model={sp.exact!.model} length={sp.L} plate={plate || ''} w={cw} h={ch} shot={cam.shot} marks={marks}
              colors={{ paper: c.paper, dot: c.alert, dotOn: MARKER }} onState={(state) => setSeen({ file, state })} />
          </View>
        ) : null}
        <Pressable accessible={false} onPress={() => onSelect(null)} style={StyleSheet.absoluteFill}>
          {w && !gone ? (
            <Animated.View style={{ width: cw, height: ch, backgroundColor: c.paper, borderRadius: 2, opacity: veil }}>
              <Svg width={cw} height={ch} opacity={model === 'loading' && !slow ? 0.35 : 1}>{drawn}</Svg>
            </Animated.View>
          ) : null}
        </Pressable>
        {dotViews}
        {bubbleStyle ? <View style={bubbleStyle}>{bubble}</View> : null}
        {sel && !anchor && zoom.k === 1 ? (
          <View style={{ position: 'absolute', bottom: 8, left: 8, right: 8, alignItems: 'center' }} pointerEvents="none">
            <T v="small" style={{ backgroundColor: c.page, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 }}>{t('Damage {no} is on the other side. Turn the van.', { no: sel.label })}</T>
          </View>
        ) : null}
        {/* View buttons sit on top of the drawing, so a bubble hanging below a dot never covers them. */}
        <View style={{ position: 'absolute', top: 6, left: 6, right: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 4, zIndex: 4 }}>
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
            <Pressable key={k} accessibilityRole="button" onPress={() => animateTo(VIEWS[k].yaw, VIEWS[k].pitch)}
              style={{ paddingHorizontal: 9, paddingVertical: 5, borderWidth: 1.5, borderColor: c.rule, borderRadius: 4, backgroundColor: c.paper }}>
              <T v="small" color={ink}>{t(VIEWS[k].label)}</T>
            </Pressable>
          ))}
        </View>
        {(!dots.length || !sel) && zoom.k === 1 ? (
          <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: 6 }}>
            <T v="small">{dots.length ? t('Drag to turn. Tap a dot.') : t('Drag to turn.')}</T>
          </View>
        ) : null}
      </View>
    </View>
  );
}
