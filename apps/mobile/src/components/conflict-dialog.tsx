import { Modal, Text, View } from 'react-native';
import { useTheme } from '../theme/theme';
import { useI18n } from '../i18n/i18n';
import { Button, Card, Label } from './ui';
export function ConflictResolutionModal({
  visible,
  localValue,
  serverValue,
  onResolve,
  onReview,
}: {
  visible: boolean;
  localValue: string;
  serverValue: string;
  onResolve: (choice: 'keep_mine' | 'use_server') => void;
  onReview: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onReview}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0008' }}>
        <Card style={{ backgroundColor: colors.surface }}>
          <Label>{t('conflict')}</Label>
          <Text style={{ color: colors.text }}>Local: {localValue}</Text>
          <Text style={{ color: colors.text }}>Server: {serverValue}</Text>
          <Button title={t('review')} variant="secondary" onPress={onReview} />
          <Button title={t('keepMine')} onPress={() => onResolve('keep_mine')} />
          <Button
            title={t('useServer')}
            variant="secondary"
            onPress={() => onResolve('use_server')}
          />
        </Card>
      </View>
    </Modal>
  );
}
