import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../src/api/client';
import { RecurringForm } from '../../../src/components/recurring-form';
import { Button, Card, Page, Skeleton } from '../../../src/components/ui';
import { useI18n } from '../../../src/i18n/i18n';
export default function EditRecurring() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const q = useQuery({
    queryKey: ['recurring', id],
    queryFn: () => api<Record<string, unknown>>(`/api/v1/recurring/${id}`),
  });
  const initial = q.data?.definition as Record<string, unknown> | undefined;
  if (q.isLoading)
    return (
      <Page title={t('Edit recurring')}>
        <Skeleton />
      </Page>
    );
  if (q.error || !initial)
    return (
      <Page title={t('Edit recurring')}>
        <Card>
          <Button title={t('Retry')} onPress={() => void q.refetch()} />
        </Card>
      </Page>
    );
  return <RecurringForm id={String(id)} initial={initial} />;
}
