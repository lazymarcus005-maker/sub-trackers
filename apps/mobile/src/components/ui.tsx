import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Modal } from 'react-native';
import { getLocalDb } from '../storage/sqlite';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/theme';
import { useI18n } from '../i18n/i18n';
export function AppText({ children, ...props }: TextProps) {
  const { t } = useI18n();
  return <Text {...props}>{typeof children === 'string' ? t(children) : children}</Text>;
}
export function Page({
  title,
  children,
  right,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: width >= 768 ? 24 : 16,
          gap: 16,
          maxWidth: 1248,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t(title)}
          </Text>
          {right}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
export function Card({
  children,
  style,
  accessibilityLabel,
  accessibilityRole,
  onPress,
}: {
  children: ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'summary' | 'none';
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return onPress ? (
    <Pressable
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, minHeight: 44 },
        style,
      ]}
    >
      {children}
    </Pressable>
  ) : (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
    >
      {children}
    </View>
  );
}
export function Label({ children, style }: { children: ReactNode; style?: object }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Text style={[styles.label, { color: colors.text }, style]}>
      {typeof children === 'string' ? t(children) : children}
    </Text>
  );
}
export function Button({
  title,
  onPress,
  variant = 'primary',
  accessibilityLabel,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const bg =
    variant === 'primary'
      ? colors.accent
      : variant === 'danger'
        ? colors.buttonDangerFill
        : colors.surface;
  const fg =
    variant === 'secondary'
      ? colors.text
      : variant === 'danger'
        ? colors.buttonDangerText
        : colors.buttonPrimaryText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ? t(accessibilityLabel) : t(title)}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: colors.border,
          opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={{ color: fg, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
        {t(title)}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: colors.text }]}>{t(label)}</Text>
      <TextInput
        accessibilityLabel={t(label)}
        placeholderTextColor={colors.muted}
        {...props}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.border,
          },
          props.style,
        ]}
      />
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const fg =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'danger'
          ? colors.danger
          : colors.muted;
  return (
    <View style={[styles.badge, { borderColor: fg }]}>
      <Text style={{ color: fg, fontWeight: '700' }}>
        {tone === 'success' ? '✓' : tone === 'warning' ? '!' : tone === 'danger' ? '×' : '•'}{' '}
        {t(label)}
      </Text>
    </View>
  );
}
export function EmptyState({ title, action }: { title: string; action?: () => void }) {
  const { t } = useI18n();
  return (
    <Card>
      <Label style={{ fontSize: 18, fontWeight: '700' }}>{title}</Label>
      <Text>{t('empty')}</Text>
      {action ? <Button title={t('addFirst')} onPress={action} /> : null}
    </Card>
  );
}
export function OfflineBanner({
  offline,
  pending,
  onRetry,
}: {
  offline: boolean;
  pending: number;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [counts, setCounts] = useState({ pending, error: 0, conflict: 0 });
  useEffect(() => {
    let active = true;
    const read = async () => {
      try {
        const db = await getLocalDb();
        const row = await db.getFirstAsync<{
          pending: number | null;
          error: number | null;
          conflict: number | null;
        }>(
          "SELECT SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS error,SUM(CASE WHEN status='conflict' THEN 1 ELSE 0 END) AS conflict FROM mutation_outbox",
        );
        if (active)
          setCounts({
            pending: Number(row?.pending ?? pending),
            error: Number(row?.error ?? 0),
            conflict: Number(row?.conflict ?? 0),
          });
      } catch {
        /* The native database may not be initialized in previews. */
      }
    };
    void read();
    const timer = setInterval(() => void read(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pending]);
  if (!offline && !counts.pending && !counts.error && !counts.conflict) return null;
  const state = [
    offline ? t('offline') : '',
    counts.pending ? `${counts.pending} ${t('pending')}` : '',
    counts.error ? `${counts.error} ${t('syncErrors')}` : '',
    counts.conflict ? `${counts.conflict} ${t('conflictCount')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View
      accessibilityRole="alert"
      style={{
        padding: 12,
        borderRadius: 12,
        backgroundColor:
          counts.error || counts.conflict || offline
            ? colors.warningSurface
            : colors.successSurface,
      }}
    >
      <Text style={{ color: colors.text }}>{state}</Text>
      {onRetry && !offline && (counts.pending > 0 || counts.error > 0) ? (
        <Button title={t('retry')} variant="secondary" onPress={onRetry} />
      ) : null}
    </View>
  );
}
export function Skeleton() {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel="Loading"
      style={{ height: 100, borderRadius: 16, backgroundColor: colors.border }}
    />
  );
}
export function StatusBadge({ status }: { status: string }) {
  const lower = status.toLowerCase();
  const tone =
    lower.includes('paid') || lower.includes('active') || lower.includes('synced')
      ? 'success'
      : lower.includes('overdue') || lower.includes('pending')
        ? 'warning'
        : lower.includes('conflict') || lower.includes('error')
          ? 'danger'
          : 'neutral';
  return <Badge label={status} tone={tone} />;
}
export function ServiceInitialAvatar({ name }: { name: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={name}
      style={{
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: colors.successSurface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.primary, fontSize: 18, fontWeight: '700' }}>
        {Array.from(name.trim())[0] ?? '?'}
      </Text>
    </View>
  );
}
export function ScreenLoading() {
  return (
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <ActivityIndicator />
    </View>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '800' },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, gap: 12 },
  label: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    justifyContent: 'center',
    borderWidth: 1,
  },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderRadius: 99,
  },
});

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  onCancel,
  onConfirm,
  danger = false,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
  danger?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0008' }}>
        <Card style={{ backgroundColor: colors.surface }}>
          <Label>{title}</Label>
          <Text style={{ color: colors.text }}>{message}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Cancel" variant="secondary" onPress={onCancel} />
            <Button
              title={confirmLabel}
              variant={danger ? 'danger' : 'primary'}
              onPress={onConfirm}
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}
