import { useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type ViewInstance, type ViewStyle } from 'react-native';

import { HoldPage } from '@/components/holdpage';
import { ModelView, canShowModel, stillUrl } from '@/components/model3d';
import type { Mark, StageState } from '@/components/model3d/stage';
import { F, MARKER, Svg, T, useColors, hs, frame } from '@/components/ui';
import type { Look, StillView } from '@/lib/exact/types';
import type { Spec } from '@/lib/frames';
import { t } from '@/lib/i18n';
import { PICTURES } from '@/lib/looks/pictures';
import { HOME_VIEW, STILLS, VIEWS, WHOLE, camera, onLook, pinch, plateOn, shows, stillNear, viewOf, type Pos, type V3, type Zoom } from '@/lib/van3d';

export interface Dot { key: string; label: string; pos: Pos }

/**
 * The pictures of these vehicles, kept ahead: they show without a connection too. The start picture and the one in the
 * Fleet list are part of the app on a phone; in the web app the start picture is a file like the others.
 */
const kept = new Set<string>();
export function keepPictures(looks: Look[]) {
  for (const look of looks) {
    if (kept.has(look.id)) continue;
    kept.add(look.id);
    const again = () => { kept.delete(look.id); };
    const start = Platform.OS === 'web' ? [(PICTURES[look.id] as unknown as { uri: string }).uri] : [];
    Image.prefetch([...start, ...(Object.keys(VIEWS) as StillView[]).map((k) => stillUrl(look.model.file, k))], 'disk').then((all) => { if (!all) again(); }, again);
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The vehicle's 3D model with its own `plate` on it, front and rear, and a numbered dot on each damage. Drag sideways to
 * turn it, up and down to tilt it, or use the view buttons; two fingers zoom. The page stays where it is meanwhile
 * (HoldPage). Tapping a dot selects it and shows `bubble` next to it. `focus` turns the vehicle to face a dot.
 *
 * Until the model is loaded a picture of it shows, from the same place, so nothing changes when the model takes over; it
 * is part of the app, so it's there at once. Where the model can't be shown (no connection, an old phone) the pictures
 * stay: the start view, and one for each view button. The dots are always where the picture shows them, and so is the
 * vehicle's own plate.
 */
export function Van3D({ sp, plate, dots, selected, onSelect, bubble, focus, height = 340 }: {
  sp: Spec; plate?: string | null; dots: Dot[]; selected: string | null; onSelect: (key: string | null) => void;
  bubble?: React.ReactNode; focus?: { key: string; n: number } | null; height?: number;
}) {
  const c = useColors(), look = sp.look;
  const [w, setW] = useState(0);
  const [view, setView] = useState<{ yaw: number; pitch: number }>(HOME_VIEW);
  const [zoom, setZoom] = useState<Zoom>(WHOLE);
  const live = useRef(view), liveZoom = useRef(zoom);
  useEffect(() => { live.current = view; liveZoom.current = zoom; }, [view, zoom]);
  const box = useRef<ViewInstance>(null);
  // The model: loading, on (drawn), or off (it can't be shown; `waiting`: not now, there's no connection).
  const file = look.model.file, [seen, setSeen] = useState<{ file: string | null; state: StageState }>({ file: null, state: 'loading' });
  const state: StageState = !canShowModel() ? 'failed' : seen.file === file ? seen.state : 'loading';
  const model = state === 'loading' ? 'loading' : state === 'ready' ? 'on' : 'off';
  // The picture over it fades away once the model is there.
  const [veil] = useState(() => new Animated.Value(1));
  const [faded, setFaded] = useState<string | null>(null);
  const gone = model === 'on' && faded === file;
  useEffect(() => {
    if (model !== 'on') { veil.setValue(1); return; }
    const fade = Animated.timing(veil, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' });
    fade.start(({ finished }) => { if (finished) setFaded(file); });
    return () => fade.stop();
  }, [model, file, veil]);
  // Which picture: the one nearest to where the van is turned to, once it's loaded (the start view always is).
  const near = stillNear(view.yaw, view.pitch);
  const [got, setGot] = useState<{ file: string; views: StillView[] }>({ file, views: [] });
  const have = (k: StillView) => k === 'home' || (got.file === file && got.views.includes(k));
  const [last, setLast] = useState<StillView>('home');
  const still = have(near) ? near : last;
  useEffect(() => { if (have(near) && last !== near) setLast(near); }, [near, got]); // eslint-disable-line react-hooks/exhaustive-deps
  // The plate on the picture (the start picture is there at once, but not before it: a plate alone would show).
  const [begun, setBegun] = useState<string | null>(null), tag = useMemo(() => (gone ? null : plateOn(sp, still, plate)), [gone, sp, still, plate]);
  const placed = useMemo(() => dots.map((d) => ({ ...d, pos: onLook(sp, d.pos) })), [dots, sp]);
  const anim = useRef<number | null>(null);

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
    const d = placed.find((x) => x.key === focus.key);
    if (!d) return;
    const to = viewOf(sp, d.pos, live.current.yaw);
    animateTo(to.yaw, to.pitch);
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The picture is inside the 2 px border.
  const cw = w - 4, ch = height - 4;
  const pan = useMemo(() => {
    // One finger turns and tilts, whichever way it goes (a tap may slip a little), two zoom and move the picture.
    let start = { yaw: 0, pitch: 0, dx: 0, dy: 0 }, corner: [number, number] | null = null;
    let held: { from: Zoom; gap: number; mid: [number, number] } | null = null;
    const pair = (e: GestureResponderEvent) => e.nativeEvent.touches.length === 2;
    const drags = (e: GestureResponderEvent, g: { dx: number; dy: number }) => pair(e) || Math.hypot(g.dx, g.dy) > 8;
    const done = () => { held = null; };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: pair,
      onMoveShouldSetPanResponderCapture: drags,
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
  // A computer: two fingers on the trackpad, or the wheel with Ctrl held (the wheel alone still scrolls the page).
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

  // The camera of what shows: the model turned as the finger turned it, or the picture's own.
  const from = model === 'on' ? view : STILLS[still];
  const cam = w ? camera(sp, from.yaw, from.pitch, cw, ch, zoom) : null;
  const turned = w ? camera(sp, view.yaw, view.pitch, cw, ch, zoom) : null;

  const dotViews: React.ReactNode[] = [];
  const marks: Mark[] = [];
  const at: { x: number; y: number }[] = [];
  if (cam) {
    for (const d of placed) {
      const lift: V3 = [d.pos.p[0] + d.pos.n[0] * 0.03, d.pos.p[1] + d.pos.n[1] * 0.03, d.pos.p[2] + d.pos.n[2] * 0.03];
      if (!shows(sp, d.pos, cam)) continue;
      const [x, y] = cam.project(lift);
      const on = d.key === selected, size = on ? 32 : 26;
      if (x < 0 || y < 0 || x > cw || y > ch) continue; // zoomed in: outside the picture
      if (on) at.push({ x, y });
      // On the model the dots are part of its picture, so they turn with it; here they're only what is tapped and read out.
      const bare = gone;
      marks.push({ key: d.key, no: d.label, x, y, on, approx: d.pos.approx });
      dotViews.push(
        <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={t('Damage {no}', { no: d.label })} hitSlop={8} onPress={() => onSelect(on ? null : d.key)}
          style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
            zIndex: on ? 3 : 2, ...(bare ? null : { backgroundColor: on ? MARKER : c.alert, borderWidth: 2, borderColor: on ? '#000' : '#FFFFFF', borderStyle: d.pos.approx ? 'dashed' : 'solid' }) }}>
          {bare ? null : <Text style={{ fontFamily: F.cond, fontSize: hs(on ? 16 : 14), color: on ? '#000' : '#FFFFFF', lineHeight: on ? 18 : 16 }}>{d.label}</Text>}
        </Pressable>,
      );
    }
  }
  /** Where a picture goes (or a part of it, `box`), so that the van in it is exactly where the model draws it. */
  const place = (k: StillView, box = look.still[k]) => {
    const q = camera(sp, STILLS[k].yaw, STILLS[k].pitch, cw, ch, zoom), [u0, v0, u1, v1] = box, [x0, y0] = q.place(u0, v1), [x1, y1] = q.place(u1, v0);
    return { position: 'absolute', left: x0, top: y0, width: x1 - x0, height: y1 - y0 } as const;
  };
  const tagAt = tag && w && (still !== 'home' || begun === look.id) ? place(still, tag.box) : null;
  const sel = selected ? dots.find((d) => d.key === selected) : null;
  const anchor = at[0] || null;
  const bw = Math.min(310, cw - 12);
  const hint = sel || zoom.k > 1 ? null : model === 'loading' ? t('Loading the 3D model…') : model === 'off' ? t('Pictures only: use the buttons to turn the van.') : dots.length ? t('Drag to turn. Tap a dot.') : t('Drag to turn.');
  // The bubble opens just below its dot and may hang over what's under the van; the page has room there.
  const bubbleStyle: ViewStyle | null = anchor && bubble ? {
    position: 'absolute', zIndex: 10, elevation: 10, width: bw, left: Math.max(6, Math.min(cw - bw - 6, anchor.x - bw / 2)), top: anchor.y + 20,
  } : null;

  const stage = (
    <View ref={box} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} {...pan.panHandlers}
      style={[{ height, backgroundColor: c.paper, ...frame(c) },
        Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle) : null]}>
      {turned && state !== 'failed' ? (
        <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: 2 }]}>
          <ModelView key={file} model={look.model} length={look.L} plate={plate || ''} w={cw} h={ch} shot={turned.shot} marks={marks}
            colors={{ paper: c.paper, dot: c.alert, dotOn: MARKER }} onState={(now) => setSeen({ file, state: now })} />
        </View>
      ) : null}
      <Pressable accessible={false} onPress={() => onSelect(null)} style={StyleSheet.absoluteFill}>
        {w && !gone ? (
          <Animated.View style={{ width: cw, height: ch, backgroundColor: c.paper, borderRadius: 2, overflow: 'hidden', opacity: veil }}>
            <Image source={PICTURES[look.id]} style={[place('home'), still === 'home' ? null : { opacity: 0 }]} contentFit="fill" priority="high" loading="eager" onLoad={() => setBegun(look.id)} />
            {(near === 'home' ? [still] : [still, near]).filter((k, i, all) => k !== 'home' && all.indexOf(k) === i).map((k) => (
              <Image key={k} source={{ uri: stillUrl(file, k) }} style={[place(k), still === k ? null : { opacity: 0 }]} contentFit="fill" loading="eager"
                onLoad={() => setGot((g) => (g.file === file ? { file, views: [...new Set([...g.views, k])] } : { file, views: [k] }))} />
            ))}
            {tag && tagAt ? <Svg xml={tag.xml} width={tagAt.width} height={tagAt.height} style={tagAt} /> : null}
          </Animated.View>
        ) : null}
      </Pressable>
      {dotViews}
      <View style={{ position: 'absolute', top: 6, left: 6, right: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 4, zIndex: 4 }}>
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
          <Pressable key={k} accessibilityRole="button" onPress={() => animateTo(VIEWS[k].yaw, VIEWS[k].pitch)}
            style={{ paddingHorizontal: 9, paddingVertical: 5, borderWidth: 1.5, borderColor: c.rule, borderRadius: 4, backgroundColor: c.paper }}>
            <T v="small" color={c.ink}>{t(VIEWS[k].label)}</T>
          </Pressable>
        ))}
      </View>
      {/* Under the van: that it's only a similar model, and what can be done here. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, bottom: 6, gap: 6 }}>
        {sel && !anchor && zoom.k === 1 ? (
          <T v="small" style={{ alignSelf: 'center', backgroundColor: c.page, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 }}>{t('Damage {no} is on the other side. Turn the van.', { no: sel.label })}</T>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
          {sp.like ? <T v="small" style={{ flexShrink: 1, backgroundColor: c.page, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 3 }}>{t('Similar model: {model}', { model: sp.like })}</T> : <View />}
          {hint ? <T v="small" style={{ flexShrink: 1, textAlign: 'right' }}>{hint}</T> : null}
        </View>
      </View>
    </View>
  );
  // The bubble is over the model but no part of it: a finger on it scrolls the page.
  return (
    <View style={{ zIndex: 5 }}>
      <HoldPage>{stage}</HoldPage>
      {bubbleStyle ? <View style={bubbleStyle}>{bubble}</View> : null}
    </View>
  );
}
