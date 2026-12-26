import { Image } from 'expo-image';
import { useScrollToTop } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  useColorScheme, useWindowDimensions, type PressableProps, type ScrollViewInstance, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import RNSvg, { Circle, Line, Path, SvgXml } from 'react-native-svg';

import { GONE, photoLookup, photoUrl } from '@/lib/images';
import { comma, fmtTime, lang, loc, t } from '@/lib/i18n';

export const MARKER = '#E2FF1C';
const LIGHT = { page: '#ECEEF1', paper: '#FFFFFF', ink: '#000000', ink2: '#565C66', rule: '#CDD1D7', alert: '#C42A1F', ok: '#1B7A3B', amber: '#8A5A00', warn: '#D9480F' };
const DARK = { page: '#111316', paper: '#1B1E23', ink: '#F2F3F5', ink2: '#A2A8B2', rule: '#383D45', alert: '#FF7468', ok: '#5FD18E', amber: '#F2B54A', warn: '#FF922B' };
export type Colors = typeof LIGHT;
export function useColors(): Colors & { dark: boolean } {
  const dark = useColorScheme() === 'dark';
  return { ...(dark ? DARK : LIGHT), dark };
}

/**
 * Fonts. Tessera is the app's font (product owner, 2026-11-02; OFL, assets/fonts/tessera): one family for text and
 * headings, its figures tabular, so numbers line up. It has Latin letters only, and not all of them. Romanian ș ț
 * were added to our copy (scripts/tessera-romanian.py; many of the app's drivers are Romanian). Lithuanian į ų,
 * Latvian ģ ķ ļ ņ, Slovak ĺ and Vietnamese are still missing, so those languages keep Barlow (and Barlow Condensed
 * for headings), which has them, instead of letters from another font inside a word. Cyrillic, Greek,
 * Arabic and Devanagari come from the phone's own fonts with either; on the web a plain sans-serif is named after
 * them so the browser doesn't use a serif. The language is read when a screen draws (lib/lang.tsx draws the app
 * again on a change), so styles made at the top of a file must be made per language (see scan/[id].tsx).
 */
export const BARLOW_LANGS = new Set(['lt', 'lv', 'sk', 'vi']);
const barlow = () => BARLOW_LANGS.has(lang());
const web = (name: string, narrow = false) =>
  Platform.OS === 'web' ? `${name}, ${narrow ? '"Arial Narrow", "Roboto Condensed", ' : ''}system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif` : name;
export const F = {
  get body() { return web(barlow() ? 'Barlow_400Regular' : 'Tessera_400Regular'); },
  get medium() { return web(barlow() ? 'Barlow_500Medium' : 'Tessera_500Medium'); },
  get semi() { return web(barlow() ? 'Barlow_600SemiBold' : 'Tessera_600SemiBold'); },
  // Headings, buttons, plates and big numbers. Barlow Condensed is narrow; Tessera has one width, so its headings
  // are drawn about a tenth smaller (hs).
  get cond() { return barlow() ? web('BarlowCondensed_600SemiBold', true) : web('Tessera_600SemiBold'); },
  get condMed() { return barlow() ? web('BarlowCondensed_500Medium', true) : web('Tessera_500Medium'); },
  get condBold() { return barlow() ? web('BarlowCondensed_700Bold', true) : web('Tessera_700Bold'); },
};
/** A heading size (with F.cond, condMed, condBold): as is in Barlow Condensed, a tenth smaller in Tessera. */
export const hs = (n: number) => (barlow() ? n : Math.round(n * 0.9));

let measurer: HTMLSpanElement | null = null;
/**
 * Draws again once the web fonts have loaded, so labels sized by fitSize() are measured in the real font. Pass what it
 * returns to fitSize() (`fonts`): with the React Compiler, a size worked out from the same text and width is otherwise
 * kept from before the fonts loaded (a Danish tab name stayed too big for its tab: blind test, cause 4.2).
 */
export function useFontsReady(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    const fonts = Platform.OS === 'web' && typeof document !== 'undefined' ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined;
    let live = true;
    fonts?.ready.then(() => { if (live) set((n) => n + 1); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return n;
}

/**
 * The size at which a label fits `width` on the web: the whole text (one line), or its longest word (labels that may
 * wrap). Tessera is wide, so long words in some languages (German "Transporter", Danish "Gennemgang") would be cut
 * in narrow tabs. Phones shrink text themselves (adjustsFontSizeToFit), so there this returns the size unchanged.
 */
export function fitSize(text: string, family: string, size: number, width: number, { words = false, min = 10 }: { words?: boolean; min?: number; fonts?: number } = {}): number {
  if (Platform.OS !== 'web' || width <= 0 || typeof document === 'undefined') return size;
  const parts = words ? text.split(/\s+/) : [text];
  // Until the browser has loaded the font, it would measure the fallback (narrower on some systems) and the
  // screen isn't drawn again when the font arrives. So until then, a safe estimate: Tessera's letters are at most
  // about 0.62 of the size wide on average.
  const first = family.split(',')[0].trim();
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  const ready = !fonts || fonts.check(`100px ${first}`);
  if (!ready) {
    fonts!.load(`100px ${first}`).catch(() => {});
    const est = Math.max(...parts.map((w) => w.length * 0.62));
    return est > 0 ? Math.max(min, Math.min(size, Math.floor((width * 0.92 / est) * 2) / 2)) : size;
  }
  const m = theMeasurer();
  m.style.fontFamily = family;
  const widest = (px: number) => {
    m.style.fontSize = `${px}px`;
    return Math.max(0, ...parts.map((w) => { m.textContent = w; return m.getBoundingClientRect().width; }));
  };
  const room = width * 0.95; // a little to spare for rounding in line breaking
  let s = size;
  const atSize = widest(s);
  if (atSize <= room) return size;
  s = Math.max(min, Math.floor((size * room / atSize) * 2) / 2);
  while (s > min && widest(s) > room) s -= 0.5;
  return s;
}

/**
 * How wide a text is drawn on the web, in px (an estimate until the font has loaded, and on phones): the Data
 * table's headings make their columns wide enough (they were cut in Bulgarian, Croatian, Greek: blind test, cause 4.2).
 */
export function textWidth(text: string, family: string, px: number, _fonts?: number): number {
  const first = family.split(',')[0].trim();
  const fonts = Platform.OS === 'web' && typeof document !== 'undefined' ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined;
  if (Platform.OS !== 'web' || typeof document === 'undefined' || (fonts && !fonts.check(`100px ${first}`))) {
    fonts?.load(`100px ${first}`).catch(() => {});
    return text.length * px * 0.62;
  }
  const m = theMeasurer();
  m.style.fontFamily = family;
  m.style.fontSize = `${px}px`;
  m.textContent = text;
  return m.getBoundingClientRect().width;
}

// Measured with a hidden piece of text laid out by the browser itself, at the size it will be drawn: a canvas, or
// measuring large and scaling down, came out narrower than some browsers draw small text, and a long word then broke
// in the middle.
function theMeasurer(): HTMLSpanElement {
  if (!measurer) {
    // In a box of no size fixed to the screen, so it never makes the page wider. It used to sit at left -9999px, which
    // in Arabic and Persian (the page right to left) made the page 10,000 px wide to the left, and the app was drawn
    // off the screen (blind test, 26 Nov 2026, cause 4.1).
    const box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    Object.assign(box.style, { position: 'fixed', left: '0', top: '0', width: '0', height: '0', overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' });
    measurer = document.createElement('span');
    Object.assign(measurer.style, { position: 'absolute', left: '0', top: '0', whiteSpace: 'pre', lineHeight: '1', padding: '0', border: '0' });
    box.appendChild(measurer);
    document.body.appendChild(box);
  }
  return measurer;
}

type TV = 'h1' | 'h2' | 'h3' | 'body' | 'medium' | 'hint' | 'small' | 'big';
export function T({ v = 'body', style, color, children, ...rest }: { v?: TV; color?: string; style?: StyleProp<TextStyle>; children?: React.ReactNode; numberOfLines?: number; selectable?: boolean }) {
  const c = useColors();
  const base: Record<TV, TextStyle> = {
    h1: { fontFamily: F.cond, fontSize: hs(36), lineHeight: hs(38), color: c.ink, letterSpacing: -0.3 },
    h2: { fontFamily: F.cond, fontSize: hs(26), lineHeight: hs(29), color: c.ink },
    h3: { fontFamily: F.cond, fontSize: hs(21), lineHeight: hs(24), color: c.ink },
    big: { fontFamily: F.condBold, fontSize: hs(34), lineHeight: hs(36), color: c.ink, fontVariant: ['tabular-nums'] },
    body: { fontFamily: F.body, fontSize: 16, lineHeight: 23, color: c.ink },
    medium: { fontFamily: F.medium, fontSize: 16, lineHeight: 23, color: c.ink },
    hint: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: c.ink2 },
    small: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: c.ink2 },
  };
  return <Text {...rest} style={[base[v], color ? { color } : null, style]}>{children}</Text>;
}

export function Screen({ children, scroll = true, edges = ['top'], pad = true, style, scrollRef, wide }: {
  children: React.ReactNode; scroll?: boolean; edges?: Edge[]; pad?: boolean; style?: StyleProp<ViewStyle>; scrollRef?: React.Ref<ScrollViewInstance>;
  /** Tables: use the width of a computer screen. */
  wide?: boolean;
}) {
  const c = useColors();
  // Tapping the tab you're on scrolls its first page back to the top.
  const own = useRef<ScrollViewInstance | null>(null);
  useScrollToTop(own);
  const setRef = (r: ScrollViewInstance | null) => {
    own.current = r;
    if (typeof scrollRef === 'function') scrollRef(r);
    else if (scrollRef && typeof scrollRef === 'object') (scrollRef as React.RefObject<ScrollViewInstance | null>).current = r;
  };
  const inner = <View style={[{ gap: 14, paddingHorizontal: pad ? 16 : 0, paddingTop: 12, paddingBottom: 32, width: '100%', maxWidth: wide ? 1400 : 760, alignSelf: 'center' }, style]}>{children}</View>;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.page }}>
      {scroll ? <ScrollView ref={setRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

type BV = 'primary' | 'secondary' | 'link' | 'danger' | 'marker';
export function Button({ title, onPress, v = 'secondary', small, wide, disabled, loading, style, ...rest }: {
  title: string; onPress?: () => void; v?: BV; small?: boolean; wide?: boolean; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>;
} & Omit<PressableProps, 'style' | 'onPress'>) {
  const c = useColors();
  const bg = v === 'primary' ? c.ink : v === 'marker' ? MARKER : v === 'link' ? 'transparent' : c.paper;
  const fg = v === 'primary' ? c.paper : v === 'marker' ? '#000' : v === 'danger' ? c.alert : c.ink;
  const border = v === 'link' ? 'transparent' : v === 'danger' ? c.alert : v === 'marker' ? '#000' : c.ink;
  return (
    <Pressable accessibilityRole="button" disabled={disabled || loading} onPress={onPress} {...rest}
      style={({ pressed }) => [{
        minHeight: small ? 40 : wide ? 56 : 48, paddingHorizontal: small ? 12 : 18, paddingVertical: small ? 6 : 10,
        borderWidth: 2, borderColor: border, borderRadius: 4, backgroundColor: bg, alignItems: 'center', justifyContent: 'center',
        flexDirection: 'row', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.75 : 1, alignSelf: wide ? 'stretch' : 'flex-start',
      }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : null}
      <Text style={{ fontFamily: F.cond, fontSize: hs(small ? 17 : wide ? 23 : 20), color: fg, textDecorationLine: v === 'link' ? 'underline' : 'none' }}>{title}</Text>
    </Pressable>
  );
}

/**
 * A button that asks for a second tap before something that isn't undone easily (retire, remove, make free). The first
 * tap turns it into `armedTitle` with Cancel beside it, and it stays so until one of them is tapped: no time limit, so
 * a slow second tap never quietly does nothing (blind test, 27 Nov 2026; product owner: "fix the buttons, not wait
 * longer"). tests/confirm.test.mjs keeps timed confirmations out of the app.
 */
export function ConfirmButton({ title, armedTitle, onConfirm, cancelTitle, v = 'secondary', small, wide, loading, disabled, style }: {
  title: string; armedTitle: string; onConfirm: () => void; cancelTitle?: string; v?: BV; small?: boolean; wide?: boolean; loading?: boolean; disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [armed, setArmed] = useState(false);
  if (!armed) return <Button title={title} v={v} small={small} wide={wide} loading={loading} disabled={disabled} style={style} onPress={() => setArmed(true)} />;
  return (
    <Row>
      <Button title={armedTitle} v={v === 'link' || v === 'secondary' ? 'danger' : v} small={small} wide={wide} disabled={disabled} style={style} onPress={() => { setArmed(false); onConfirm(); }} />
      <Button title={cancelTitle || t('Cancel')} v="link" small onPress={() => setArmed(false)} />
    </Row>
  );
}

/**
 * The second way to do something, behind a small "More options" button: pick-ups ask for photos first and offer the
 * video there (product owner, 2026-12-23). `shown` keeps it open, for a video already on its way.
 */
export function MoreOptions({ children, shown }: { children: React.ReactNode; shown?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open && !shown) return <Button small title={t('More options')} onPress={() => setOpen(true)} />;
  return <View style={{ gap: 6 }}>{children}</View>;
}

/**
 * The frame of a box that holds information (a card, a list row): thin, light grey, rounder. What you tap to act
 * (buttons, tabs, chips, text boxes, choices) keeps its black frame; a warning keeps its colour and weight.
 */
export const frame = (c: { rule: string }, warn?: string | false | null) =>
  (warn ? { borderWidth: 2, borderColor: warn, borderRadius: 4 } : { borderWidth: 1, borderColor: c.rule, borderRadius: 8 });

export function Card({ children, style, dashed }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; dashed?: boolean }) {
  const c = useColors();
  return <View style={[{ backgroundColor: dashed ? 'transparent' : c.paper, ...frame(c), borderStyle: dashed ? 'dashed' : 'solid', padding: 16, gap: 10 }, style]}>{children}</View>;
}

export type PillV = 'default' | 'good' | 'bad' | 'solid' | 'amber' | 'muted';
export function Pill({ text, v = 'default' }: { text: string; v?: PillV }) {
  const c = useColors();
  const color = v === 'good' ? c.ok : v === 'bad' ? c.alert : v === 'amber' ? c.amber : v === 'muted' ? c.ink2 : v === 'solid' ? c.paper : c.ink;
  return (
    <View style={{ borderWidth: 1.5, borderColor: v === 'solid' ? c.ink : color, backgroundColor: v === 'solid' ? c.ink : 'transparent', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, flexShrink: 1, maxWidth: '100%' }}>
      <Text style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 17, color, flexShrink: 1 }}>{text}</Text>
    </View>
  );
}
export const Row = ({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) =>
  <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'center' }, style]}>{children}</View>;

export function Field({ label, hint, error, after, ...props }: {
  label: string; hint?: string; error?: string | null;
  /** Next to the box, on its right (a calendar or clock button). */
  after?: React.ReactNode;
} & TextInputProps) {
  const c = useColors();
  const box = (
    <TextInput placeholderTextColor={c.ink2} accessibilityLabel={label} {...props}
      style={[{ minHeight: 48, borderWidth: 2, borderColor: error ? c.alert : c.ink, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 10,
        fontFamily: F.body, fontSize: 18, color: c.ink, backgroundColor: c.paper }, after ? { flex: 1, minWidth: 0 } : null, props.style]} />
  );
  return (
    <View style={{ gap: 6 }}>
      <T v="medium">{label}{hint ? <T v="hint">{'  ' + hint}</T> : null}</T>
      {after ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'stretch' }}>{box}{after}</View> : box}
      {error ? <T v="hint" color={c.alert}>{error}</T> : null}
    </View>
  );
}

/**
 * Every password box of the app. Never capitalises, corrects or suggests: React Native starts every text box with a
 * capital letter unless told otherwise, and Samsung's keyboard (and others) honour that in password boxes on Android,
 * so a typed "abc12345" reached Firebase as "Abc12345" behind the dots: "Email or password is wrong" after a correct
 * password reset (tester, 7 Dec 2026). Android's password autofill is offered (`autoComplete`). The eye shows what was
 * typed; shown, Android gets its visible-password keyboard (no suggestions either). tests/password.test.mjs fails on a
 * `secureTextEntry` anywhere else.
 */
export function PasswordField({ isNew, ...props }: { label: string; hint?: string; error?: string | null; isNew?: boolean } & Omit<TextInputProps, 'secureTextEntry'>) {
  const c = useColors();
  const [show, setShow] = useState(false);
  const eye = (
    <Pressable accessibilityRole="button" accessibilityLabel={show ? t('Hide password') : t('Show password')} accessibilityState={{ selected: show }}
      testID="password-eye" onPress={() => setShow((x) => !x)} hitSlop={4}
      style={({ pressed }) => ({ width: 52, minHeight: 48, borderWidth: 2, borderColor: c.ink, borderRadius: 4, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <RNSvg width={26} height={26} viewBox="0 0 24 24">
        <Path d="M2 12 C5 6.5 8.5 5 12 5 C15.5 5 19 6.5 22 12 C19 17.5 15.5 19 12 19 C8.5 19 5 17.5 2 12 Z" stroke={c.ink} strokeWidth={2} fill="none" strokeLinejoin="round" />
        <Circle cx={12} cy={12} r={3.2} stroke={c.ink} strokeWidth={2} fill={show ? c.ink : 'none'} />
        {show ? null : <Line x1={4} y1={20} x2={20} y2={4} stroke={c.ink} strokeWidth={2} strokeLinecap="round" />}
      </RNSvg>
    </Pressable>
  );
  return (
    <Field {...props} after={eye} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} spellCheck={false}
      autoComplete={isNew ? 'new-password' : 'current-password'} textContentType={isNew ? 'newPassword' : 'password'} importantForAutofill="yes"
      keyboardType={show && Platform.OS === 'android' ? 'visible-password' : 'default'} />
  );
}

/** A search box that filters as the person types (Fleet, People), with ✕ to clear it. */
export function SearchBox({ value, onChange, placeholder, label, caps }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; caps?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderColor: c.ink, borderRadius: 4, backgroundColor: c.paper, paddingLeft: 2 }}>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {/* The hint over the empty box, on up to two lines: as the box's own placeholder it was cut off in German,
            Bulgarian, Czech and even English (blind test, cause 4.2). */}
        {!value ? <Text numberOfLines={2} aria-hidden style={{ position: 'absolute', left: 10, right: 6, fontFamily: F.body, fontSize: 16, lineHeight: 19, color: c.ink2, pointerEvents: 'none' }}>{placeholder}</Text> : null}
        <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} accessibilityHint={placeholder}
          autoCapitalize={caps ? 'characters' : 'words'} autoCorrect={false} returnKeyType="search"
          style={{ minHeight: 48, paddingHorizontal: 10, fontFamily: F.body, fontSize: 18, color: c.ink, outlineWidth: 0 }} />
      </View>
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Clear search')} onPress={() => onChange('')} style={{ paddingHorizontal: 14, minHeight: 48, justifyContent: 'center' }}>
          <T v="medium">✕</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * A page's big title with a line under it, and a button beside it. The button goes under the title when a word of the
 * title wouldn't fit whole beside it (Dutch "Wagenpark" broke into "Wagenpar / k", French "Données" too: blind QA of
 * cause 4, round 1).
 */
export function PageHead({ title, hint, action }: { title: string; hint?: React.ReactNode; action?: React.ReactNode }) {
  const fonts = useFontsReady();
  const { width: win } = useWindowDimensions();
  const word = Math.max(0, ...title.split(/\s+/).map((w) => textWidth(w, F.cond, hs(36), fonts))) + 4;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: Math.min(word, win - 36) }}>
        <T v="h1">{title}</T>
        {hint}
      </View>
      {action}
    </View>
  );
}

export function Segmented<K extends string>({ options, value, onChange, label }: { options: [K, string][]; value: K; onChange: (k: K) => void; label?: string }) {
  const c = useColors();
  const fonts = useFontsReady();
  const [room, setRoom] = useState(0);
  // On the web, every choice keeps its words whole: drawn smaller (not below 11 px) until the longest word of each fits
  // its part, and no part is squeezed narrower than that word (Finnish "kuukautta" broke in the middle in Account:
  // blind QA of cause 4, round 1). Names of several words still wrap between words.
  const base = hs(17);
  const pad = 12 * 2 + 2;
  const word = (x: string, px: number) => Math.max(0, ...x.split(/\s+/).map((w) => textWidth(w, F.cond, px, fonts)));
  const need = (px: number) => options.reduce((sum, [, x]) => sum + word(x, px) + pad, 0);
  let size = base;
  if (Platform.OS === 'web' && room > 0) while (size > 11 && need(size) > room) size -= 0.5;
  const web = Platform.OS === 'web' && room > 0;
  return (
    <View style={{ width: '100%' }} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', borderWidth: 2, borderColor: c.ink, borderRadius: 4, overflow: 'hidden', alignSelf: 'flex-start', maxWidth: '100%' }}>
        {options.map(([k, x], i) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: k === value }} onPress={() => onChange(k)}
            style={{ paddingHorizontal: 12, minHeight: 40, flexShrink: 1, justifyContent: 'center', backgroundColor: k === value ? c.ink : c.paper, borderLeftWidth: i ? 2 : 0, borderColor: c.ink,
              ...(web ? { minWidth: Math.min(room / options.length, word(x, size) + pad + 1) } : null) }}>
            <Text style={{ fontFamily: F.cond, fontSize: size, textAlign: 'center', color: k === value ? c.paper : c.ink }}>{x}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Chip({ text, on, onPress }: { text: string; on?: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={{ borderWidth: 2, borderColor: c.ink, borderRadius: 999, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', backgroundColor: on ? c.ink : c.paper }}>
      <Text style={{ fontFamily: F.medium, fontSize: 15, color: on ? c.paper : c.ink }}>{text}</Text>
    </Pressable>
  );
}

/** A number plate. The plate is a van's name (lib/vans.ts), so `big` is the title of the van's page. */
export function Plate({ text, small, big }: { text: string; small?: boolean; big?: boolean }) {
  if (!text) return null;
  const z = big ? { border: 3, radius: 6, band: 16, font: 34, spacing: 2, padH: 12, padV: 3 }
    : small ? { border: 1.5, radius: 3, band: 7, font: 14, spacing: 0.8, padH: 6, padV: 0 }
      : { border: 2, radius: 4, band: 10, font: 17, spacing: 1.2, padH: 8, padV: 2 };
  return (
    // (From the left in Arabic and Persian too: a plate looks the same in every language.)
    <View accessibilityRole={big ? 'header' : undefined} style={{ direction: 'ltr', flexDirection: 'row', borderWidth: z.border, borderColor: '#000', borderRadius: z.radius, backgroundColor: '#fff', overflow: 'hidden', alignSelf: 'flex-start' }}>
      <View style={{ width: z.band, backgroundColor: '#1F4FB4' }} />
      <Text style={{ fontFamily: F.cond, fontSize: hs(z.font), letterSpacing: z.spacing, color: '#000', paddingHorizontal: z.padH, paddingVertical: z.padV }}>{text}</Text>
    </View>
  );
}

/** SvgXml in a clipping box, so drawings never spill outside their frame. */
export function Svg({ xml, width, height, style }: { xml: string; width: number; height: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width, height, overflow: 'hidden' }, style]}><SvgXml xml={xml} width={width} height={height} /></View>;
}

/** Shows a photo by local uri or storage path. */
export function Photo({ src, style, contentFit = 'cover' }: { src: { uri?: string; path?: string } | string | null | undefined; style?: StyleProp<ViewStyle>; contentFit?: 'cover' | 'contain' }) {
  const c = useColors();
  const [url, setUrl] = useState<string | null>(typeof src === 'object' && src?.uri ? src.uri : null);
  useEffect(() => { let live = true; photoLookup(src).then((u) => { if (live) setUrl(u); }); return () => { live = false; }; }, [src]);
  return (
    <View style={[{ backgroundColor: c.dark ? '#000' : '#16181C', overflow: 'hidden', borderRadius: 3 }, style]}>
      {url === GONE ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 4 }}><T v="small" color="#9aa0a6" style={{ textAlign: 'center' }}>{t('Photo deleted')}</T></View>
        : url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit={contentFit} transition={150} /> : <ActivityIndicator style={{ flex: 1 }} color="#888" />}
    </View>
  );
}

/** A photo that opens full screen when tapped, so the proof can be checked closely. */
export function ZoomPhoto({ src, style, caption, contentFit, thumb }: {
  src: Parameters<typeof Photo>[0]['src']; style?: StyleProp<ViewStyle>; caption?: string; contentFit?: 'cover' | 'contain';
  /** What to show before it's opened, instead of the photo (for example a crop of it). */
  thumb?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={caption ? t('Open photo: {caption}', { caption }) : t('Open photo')} onPress={() => setOpen(true)}>
        {thumb || <Photo src={src} style={style} contentFit={contentFit} />}
      </Pressable>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={['portrait', 'landscape']}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
          <Photo src={src} style={{ flex: 1, backgroundColor: '#000', borderRadius: 0 }} contentFit="contain" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
            <Text style={{ flex: 1, color: '#fff', fontFamily: F.body, fontSize: 15 }} numberOfLines={2}>{caption || ''}</Text>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ borderWidth: 2, borderColor: '#fff', borderRadius: 4, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.cond, fontSize: hs(20) }}>{t('Close')}</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

export function Notice({ text, tone = 'default' }: { text: string; tone?: 'default' | 'bad' }) {
  const c = useColors();
  return <View style={{ ...frame(c, tone === 'bad' && c.alert), padding: 12, backgroundColor: c.paper }}><T color={tone === 'bad' ? c.alert : undefined}>{text}</T></View>;
}

export function Stat({ value, label }: { value: string; label: string }) {
  return <View style={{ flex: 1, minWidth: 0, padding: 12, gap: 2 }}><T v="big">{value}</T><T v="small">{label}</T></View>;
}
export function Stats({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ flexDirection: 'row', ...frame(c), backgroundColor: c.paper }}>{children}</View>;
}

export const secs = (ms: number | null | undefined) => (ms == null ? '–' : (ms / 1000).toFixed(1) + ' s');
export const mmss = (ms: number | null | undefined) => { const s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** Dollars with enough decimals to tell small per-image costs apart: $0.0077, $0.155, $0.31, $2.40. */
export function usd(v: number | null | undefined) {
  if (v == null || !isFinite(v)) return '–';
  let s = v.toFixed(v < 0.01 ? 4 : v < 1 ? 3 : 2);
  if (v < 1) s = s.replace(/0+$/, '');
  const dec = s.split('.')[1] || '';
  return '$' + (dec.length < 2 ? Number(s).toFixed(2) : s);
}
export function fmtWhen(ms?: number | null) {
  if (!ms) return '';
  const d = new Date(ms);
  return d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + comma() + fmtTime(ms);
}
export const cap = (s: string | null | undefined) => { const t = String(s || ''); return t.charAt(0).toUpperCase() + t.slice(1); };

function TabCell({ label, n, on, first, count, onPress }: { label: string; n: number | null; on: boolean; first: boolean; count: number; onPress: () => void }) {
  const c = useColors();
  const [measured, setW] = useState(0);
  // The cell's width as laid out, but never more than its share of the window: a page that lays the switch out
  // while it is still loading may report no width or a stale one, and isn't laid out again.
  const { width: win } = useWindowDimensions();
  const w = Math.min(measured > 0 ? measured : Infinity, (Math.min(win, 1400) - 36) / Math.max(1, count));
  const fonts = useFontsReady();
  // Long names (in some languages) wrap, and the count goes under the name; a single long word is drawn smaller.
  // On the web, when the name and the count don't fit side by side, the name gets the whole line, so the count
  // doesn't take room from it and break a word.
  const base = hs(18);
  const sideBySide = !n || fitSize(`${label} ${n}`, F.cond, base, w - 14, { fonts }) === base;
  const size = fitSize(label, F.cond, base, w - 12, { words: true, min: TAB_MIN, fonts });
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      // alignContent: a name on one line sits in the middle also when a tab next to it has two lines and the row is
      // taller (the names were at the top in Arabic: blind QA of cause 4, round 1).
      style={{ flex: 1, minHeight: 48, paddingHorizontal: 4, paddingVertical: 4, alignItems: 'center', alignContent: 'center', justifyContent: 'center', flexDirection: 'row', flexWrap: 'wrap', columnGap: 6,
        backgroundColor: on ? c.ink : c.paper, borderLeftWidth: first ? 0 : 2, borderColor: c.ink }}>
      <Text numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.7}
        style={{ fontFamily: F.cond, fontSize: size, lineHeight: Math.round(size * 1.12), textAlign: 'center', flexShrink: 1, color: on ? c.paper : c.ink, ...(sideBySide ? null : { flexBasis: '100%' }) }}>{label}</Text>
      {n ? <Text style={{ fontFamily: F.condBold, fontSize: hs(17), color: on ? c.paper : c.ink2, fontVariant: ['tabular-nums'] }}>{n}</Text> : null}
    </Pressable>
  );
}

/** A page in parts (a van's Damage, Details, Drivers): one full-width switch. */
/** The smallest a tab's name is drawn: smaller than this and the tabs go on two rows (blind test, cause 4.2). */
const TAB_MIN = 12;
export function Tabs<K extends string>({ value, onChange, items }: { value: K; onChange: (k: K) => void; items: [K, string, number | null][] }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const { width: win } = useWindowDimensions();
  const fonts = useFontsReady();
  // As many tabs in a row as fit with every name at TAB_MIN or more ("Transporter", "Combustibil, spălare" were
  // drawn at 10 px with five in a row); the others go on the next row.
  const W = w > 0 ? w : Math.min(win, 1400) - 36;
  let per = items.length;
  while (per > 2 && items.some(([, label]) => fitSize(label, F.cond, hs(18), W / per - 12, { words: true, min: 1, fonts }) < TAB_MIN)) per--;
  // Rows as even as they can be (five tabs: three and two, not four and one).
  per = Math.ceil(items.length / Math.ceil(items.length / per));
  const rows: [K, string, number | null][][] = [];
  for (let i = 0; i < items.length; i += per) rows.push(items.slice(i, i + per));
  return (
    <View accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ borderWidth: 2, borderColor: c.ink, borderRadius: 4, overflow: 'hidden', marginTop: 4 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', borderTopWidth: r ? 2 : 0, borderColor: c.ink }}>
          {row.map(([k, label, n], i) => <TabCell key={k} label={label} n={n} on={k === value} first={!i} count={per} onPress={() => onChange(k)} />)}
        </View>
      ))}
    </View>
  );
}
