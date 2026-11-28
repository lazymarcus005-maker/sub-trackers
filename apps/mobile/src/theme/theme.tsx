import { createContext, useContext, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
export type ThemeMode = 'light' | 'dark' | 'system';
const light = {
  primary: '#183E38',
  accent: '#168575',
  accentText: '#0B6256',
  background: '#F5F7F6',
  surface: '#FFFFFF',
  text: '#182723',
  muted: '#52635D',
  border: '#DDE5E1',
  danger: '#B42318',
  success: '#176B48',
  warning: '#805500',
  warningSurface: '#FFF3D8',
  successSurface: '#E8F5EE',
  heroText: '#FFFFFF',
  heroSurface: '#183E38',
} as const;
const dark = {
  primary: '#D5EEE6',
  accent: '#55B7A5',
  accentText: '#70D1BD',
  background: '#111916',
  surface: '#1B2521',
  text: '#EDF4F0',
  muted: '#B0BDB6',
  border: '#35443D',
  danger: '#FF8A80',
  success: '#83D3A8',
  warning: '#F4C76B',
  warningSurface: '#3A3020',
  successSurface: '#1C3529',
  heroText: '#FFFFFF',
  heroSurface: '#244A40',
} as const;
export type Palette = { [K in keyof typeof light]: string };
const Context = createContext<{
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  colors: Palette;
}>({ mode: 'system', setMode: () => undefined, colors: light as Palette });
export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>('system');
  const colors =
    mode === 'dark' || (mode === 'system' && system === 'dark')
      ? (dark as Palette)
      : (light as Palette);
  return <Context.Provider value={{ mode, setMode, colors }}>{children}</Context.Provider>;
}
export const useTheme = () => useContext(Context);
