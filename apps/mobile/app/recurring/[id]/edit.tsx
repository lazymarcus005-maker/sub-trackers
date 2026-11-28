import { useState } from 'react';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Page, Card, Field, Button } from '../../../src/components/ui';
import { api } from '../../../src/api/client';
export default function EditRecurring() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({
    queryKey: ['recurring', id],
    queryFn: () => api<Record<string, unknown>>(`/api/v1/recurring/${id}`),
  });
  const d = q.data?.definition as Record<string, unknown> | undefined;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  if (!d)
    return (
      <Page title="Edit recurring">
        <Card>
          <Button title="Retry" onPress={() => void q.refetch()} />
        </Card>
      </Page>
    );
  return (
    <Page title="Edit recurring">
      <Card>
        <Field label="Name" value={name || String(d.name ?? '')} onChangeText={setName} />
        <Field
          label="Amount in minor units"
          value={amount || String(d.expectedAmountMinor ?? '')}
          onChangeText={setAmount}
          keyboardType="number-pad"
        />
        <Button
          title="Save"
          onPress={() =>
            void api(`/api/v1/recurring/${id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                version: Number(d.version),
                ...(name ? { name } : {}),
                ...(amount ? { expectedAmountMinor: amount } : {}),
              }),
            }).then(() => router.back())
          }
        />
      </Card>
    </Page>
  );
}
