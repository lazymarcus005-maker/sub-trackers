import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cacheRead, cacheWrite } from '../storage/sqlite';
import { api } from './client';
export type ApiRecord = Record<string, unknown>;
export function useOverview() {
  const client = useQueryClient();
  useEffect(() => {
    void cacheRead<ApiRecord>('overview', 'current')
      .then((rows) => {
        if (rows[0]) client.setQueryData(['overview'], rows[0]);
      })
      .catch(() => undefined);
  }, [client]);
  return useQuery({
    queryKey: ['overview'],
    queryFn: async () => {
      const data = await api<ApiRecord>('/api/v1/overview');
      await cacheWrite('overview', 'current', 'current', data);
      return data;
    },
    staleTime: 30_000,
  });
}
export function useRecurring() {
  const client = useQueryClient();
  useEffect(() => {
    void cacheRead<ApiRecord>('recurring', 'current')
      .then((rows) => {
        client.setQueryData(['recurring'], { items: rows });
      })
      .catch(() => undefined);
  }, [client]);
  return useQuery({
    queryKey: ['recurring'],
    queryFn: async () => {
      const data = await api<{ items?: ApiRecord[] }>('/api/v1/recurring');
      await Promise.all(
        (data.items ?? []).map((item) =>
          cacheWrite(
            'recurring',
            String(item.id),
            'current',
            item,
            typeof item.version === 'number' ? item.version : undefined,
          ),
        ),
      );
      return data;
    },
    staleTime: 30_000,
  });
}
export function useOccurrences(from: string, to: string) {
  const client = useQueryClient();
  useEffect(() => {
    void cacheRead<ApiRecord>('occurrences', 'current', `${from}:${to}`)
      .then((rows) => {
        if (rows[0]) client.setQueryData(['occurrences', from, to], rows[0]);
      })
      .catch(() => undefined);
  }, [client, from, to]);
  return useQuery({
    queryKey: ['occurrences', from, to],
    queryFn: async () => {
      const data = await api<ApiRecord>(`/api/v1/occurrences?from=${from}&to=${to}`);
      await cacheWrite('occurrences', `${from}:${to}`, 'current', data);
      return data;
    },
    staleTime: 30_000,
  });
}
export function useInsights(from: string, to: string) {
  const client = useQueryClient();
  useEffect(() => {
    void cacheRead<ApiRecord>('insights', 'current', `${from}:${to}`)
      .then((rows) => {
        if (rows[0]) client.setQueryData(['insights', from, to], rows[0]);
      })
      .catch(() => undefined);
  }, [client, from, to]);
  return useQuery({
    queryKey: ['insights', from, to],
    queryFn: async () => {
      const data = await api<ApiRecord>(`/api/v1/insights?from=${from}&to=${to}`);
      await cacheWrite('insights', `${from}:${to}`, 'current', data);
      return data;
    },
    staleTime: 30_000,
  });
}
