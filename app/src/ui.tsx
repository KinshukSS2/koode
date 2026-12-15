import Feather from '@expo/vector-icons/Feather';
import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleProp, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, useColors } from './theme';

// Makes room for the keyboard, so it never covers what's being typed or the button below it.
export const Screen = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior={Platform.OS === 'web' ? undefined : 'padding'}>{children}</KeyboardAvoidingView>
);
export function useKeyboardUp() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const on = [Keyboard.addListener('keyboardDidShow', () => setUp(true)), Keyboard.addListener('keyboardDidHide', () => setUp(false))];
    return () => on.forEach((x) => x.remove());
  }, []);
  return up;
}

export type Icon = keyof typeof Feather.glyphMap;

type TProps = { children: ReactNode; size?: number; w?: keyof typeof font; color?: string; style?: StyleProp<TextStyle>; lines?: number };
export function T({ children, size = 16, w = 'regular', color, style, lines }: TProps) {
  const c = useColors();
  return (
    <Text numberOfLines={lines} style={[{ fontFamily: font[w], fontSize: size, lineHeight: Math.round(size * (size > 24 ? 1.15 : 1.42)), color: color ?? c.ink }, style]}>
      {children}
    </Text>
  );
}

type BProps = { label: string; onPress: () => void; kind?: 'main' | 'soft' | 'text'; icon?: Icon; busy?: boolean; disabled?: boolean; color?: string; style?: StyleProp<ViewStyle> };
export function Button({ label, onPress, kind = 'main', icon, busy, disabled, color, style }: BProps) {
  const c = useColors();
  const fg = color ?? (kind === 'main' ? c.onAction : c.ink);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: kind === 'text' ? 44 : 52, borderRadius: 14, paddingHorizontal: kind === 'text' ? 8 : 18, flexDirection: 'row', gap: 9,
        alignItems: 'center', justifyContent: 'center', backgroundColor: kind === 'main' ? c.action : kind === 'soft' ? c.soft : 'transparent',
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
      }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon && <Feather name={icon} size={18} color={fg} />}
      <T w="bold" size={kind === 'text' ? 15 : 17} color={fg}>{label}</T>
    </Pressable>
  );
}

export function Field({ label, hint, style, ...p }: TextInputProps & { label: string; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T w="medium" size={15}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.dim} {...p}
        style={[{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, color: c.ink, paddingHorizontal: 16, fontSize: 18, fontFamily: font.medium }, style]} />
      {hint ? <T size={14} color={c.dim}>{hint}</T> : null}
    </View>
  );
}

export function Chip({ label, on, onPress, grow }: { label: string; on: boolean; onPress: () => void; grow?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={{ minHeight: 46, paddingHorizontal: 15, borderRadius: 14, justifyContent: 'center', alignItems: 'center', flexGrow: grow ? 1 : 0,
        backgroundColor: on ? c.field : c.soft, borderWidth: 1.5, borderColor: on ? c.onFieldDim : c.soft }}>
      <T w={on ? 'bold' : 'medium'} size={15} color={on ? c.onField : c.ink}>{label}</T>
    </Pressable>
  );
}

export function Stepper({ label, value, text, onStep, min, max }: { label: string; value: number; text?: string; onStep: (by: 1 | -1) => void; min?: number; max?: number }) {
  const c = useColors();
  const side = (by: 1 | -1, icon: Icon, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${by > 0 ? 'More' : 'Less'}, ${label}`} disabled={off} onPress={() => onStep(by)}
      style={({ pressed }) => ({ width: 44, height: 46, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : pressed ? 0.5 : 1 })}>
      <Feather name={icon} size={20} color={c.ink} />
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <T w="medium" size={15}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: c.soft, borderRadius: 14 }}>
        {side(-1, 'minus', min !== undefined && value <= min)}
        <T w="bold" size={18}>{text ?? value}</T>
        {side(1, 'plus', max !== undefined && value >= max)}
      </View>
    </View>
  );
}

export function Note({ children, tone = 'soft', icon }: { children: ReactNode; tone?: 'soft' | 'warn' | 'save'; icon?: Icon }) {
  const c = useColors();
  const fg = tone === 'warn' ? c.warn : tone === 'save' ? c.save : c.ink;
  return (
    <View style={{ flexDirection: 'row', gap: 10, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: tone === 'warn' ? c.warnSoft : tone === 'save' ? c.saveSoft : c.soft }}>
      {icon && <Feather name={icon} size={18} color={fg} style={{ marginTop: 2 }} />}
      <T size={15} color={fg} style={{ flex: 1 }}>{children}</T>
    </View>
  );
}
export const Problem = ({ text }: { text: string }) => (text ? <Note tone="warn" icon="alert-circle">{text}</Note> : null);

export function Tag({ children, light }: { children: string; light?: boolean }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: 7, borderWidth: 1, borderColor: light ? c.onFieldDim : c.line, paddingHorizontal: 7 }}>
      <T size={13} w="medium" color={light ? c.onFieldDim : c.dim}>{children}</T>
    </View>
  );
}

// The route as a line of stops. The viewer's own stop is filled in.
export function Route({ from, stops, light }: { from: string; stops: { name: string; who: string; mine: boolean }[]; light?: boolean }) {
  const c = useColors();
  const [ink, dim, back] = light ? [c.onField, c.onFieldDim, c.field] : [c.ink, c.dim, c.card];
  const mark = light ? '#FF7DA6' : c.action;
  const rows = [{ name: from, who: 'Meet here', mine: false, start: true }, ...stops.map((s) => ({ ...s, start: false }))];
  return (
    <View>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, minHeight: i < rows.length - 1 ? 42 : 24 }}>
          <View style={{ width: 16, alignItems: 'center' }}>
            <View style={{ width: 14, height: 14, marginTop: 5, borderWidth: 3, borderRadius: r.start ? 3 : 7, borderColor: r.start ? ink : mark, backgroundColor: r.mine ? mark : back }} />
            {i < rows.length - 1 && <View style={{ flex: 1, width: 3, backgroundColor: mark, marginBottom: -5 }} />}
          </View>
          <T w="bold" size={16} color={ink} style={{ flex: 1 }} lines={1}>{r.name}</T>
          <T size={15} color={dim}>{r.who}</T>
        </View>
      ))}
    </View>
  );
}

// A sheet that slides up for confirmations and short forms.
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const typing = useKeyboardUp();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Screen style={{ justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(12,4,24,0.6)' }} />
        <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: typing ? 20 : bottom + 20, gap: 14, maxHeight: typing ? '100%' : '85%', width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <T w="heavy" size={22}>{title}</T>
          {children}
        </View>
      </Screen>
    </Modal>
  );
}
