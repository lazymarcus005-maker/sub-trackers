import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { useColorScheme } from 'react-native';
import { getLocalPreference, setLocalPreference } from '../storage/sqlite';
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
  buttonPrimaryText: '#FFFFFF',
  buttonDangerFill: '#B42318',
  buttonDangerText: '#FFFFFF',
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
  buttonPrimaryText: '#0B1F1B',
  buttonDangerFill: '#2B0806',
  buttonDangerText: '#FF8A80',
} as const;
export type Palette = { [K in keyof typeof light]: string };
const Context = createContext<{
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  resolvedScheme: 'light' | 'dark';
  colors: Palette;
}>({ mode: 'system', setMode: () => undefined, resolvedScheme: 'light', colors: light as Palette });
export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>('system');
  useEffect(() => {
    void getLocalPreference('theme')
      .then((value) => {
        if (value === 'light' || value === 'dark' || value === 'system') setMode(value);
      })
      .catch(() => undefined);
  }, []);
  const changeMode = useCallback((next: ThemeMode) => {
    setMode(next);
    void setLocalPreference('theme', next).catch(() => undefined);
  }, []);
  const resolvedScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  const colors = resolvedScheme === 'dark' ? (dark as Palette) : (light as Palette);
  return (
    <Context.Provider value={{ mode, setMode: changeMode, resolvedScheme, colors }}>
      {children}
    </Context.Provider>
  );
}
export const useTheme = () => useContext(Context);
