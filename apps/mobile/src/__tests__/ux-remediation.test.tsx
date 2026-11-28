import React from 'react';
import { Alert, Dimensions, Linking, Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { HomeScreen, InsightsScreen, RecurringScreen } from '../components/dashboard';
import { Button } from '../components/ui';
import { useInsights, useOccurrences, useOverview, useRecurring } from '../api/queries';
import { ThemeProvider, useTheme } from '../theme/theme';
import { I18nProvider } from '../i18n/i18n';
import { router } from 'expo-router';
import { SettingsPage } from '../components/settings-page';
import { RecurringForm } from '../components/recurring-form';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { notificationPermission, scheduleReminders } from '../notifications/scheduler';
import SignIn from '../../app/(auth)/sign-in';
import VerifyEmail from '../../app/(auth)/verify-email';
import ResetPassword from '../../app/(auth)/reset-password';
import Transactions from '../../app/payments';
import { AuthenticatedShell } from '../components/authenticated-shell';

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock('../api/queries', () => ({
  useOverview: jest.fn(),
  useRecurring: jest.fn(),
  useOccurrences: jest.fn(),
  useInsights: jest.fn(),
}));
jest.mock('../components/query-provider', () => ({
  useAppContext: () => ({ online: true, setAuthenticated: jest.fn() }),
  queryClient: { invalidateQueries: jest.fn() },
}));
jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('../api/client', () => ({ api: jest.fn().mockResolvedValue({}), signOut: jest.fn() }));
jest.mock('../notifications/scheduler', () => ({
  notificationPermission: jest.fn(),
  scheduleReminders: jest.fn(),
  cancelAllReminders: jest.fn(),
}));
jest.mock('../storage/sqlite', () => ({
  getLocalDb: jest.fn().mockRejectedValue(new Error('sqlite mocked')),
  getLocalPreference: jest.fn().mockResolvedValue(null),
  setLocalPreference: jest.fn().mockResolvedValue(undefined),
}));
const workspaceFixture = {
  workspace: { timezone: 'Asia/Bangkok' },
  notificationPreferences: {
    remindersEnabled: false,
    defaultOffsetsDays: [3, 0],
    reminderLocalTime: '09:00',
  },
};
const remindersEnabledWorkspaceFixture = {
  ...workspaceFixture,
  notificationPreferences: {
    ...workspaceFixture.notificationPreferences,
    remindersEnabled: true,
  },
};

function DarkButtonProbe() {
  const { setMode, colors } = useTheme();
  return (
    <>
      <Button title="switch dark" onPress={() => setMode('dark')} />
      <Button title="primary" onPress={jest.fn()} />
      <Button title="danger" variant="danger" onPress={jest.fn()} />
      <Text>{colors.buttonPrimaryText}</Text>
      <Text>{colors.buttonDangerFill}</Text>
    </>
  );
}
async function wrapped(element: React.ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider>{element}</I18nProvider>
    </ThemeProvider>,
  );
}

describe('SUB-009 mobile remediation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Dimensions.set({ window: { width: 390, height: 844, scale: 1, fontScale: 1 } });
  });

  it('uses high-contrast dark primary and danger button foregrounds', async () => {
    const view = await wrapped(<DarkButtonProbe />);
    await fireEvent.press(view.getByRole('button', { name: 'switch dark' }));
    const text = view.getByText('danger');
    expect(text.props.style).toEqual(expect.objectContaining({ color: '#FF8A80' }));
    expect(view.getByText('primary').props.style).toEqual(
      expect.objectContaining({ color: '#0B1F1B' }),
    );
    expect(view.getByText('#0B1F1B')).toBeTruthy();
    expect(view.getByText('#2B0806')).toBeTruthy();
  });

  it('toggles actual Insights data tables with formatted currency and payment totals', async () => {
    (useInsights as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        reportingCurrency: 'THB',
        categoryDistribution: [
          { category: 'AI', amountMinor: '144000' },
          { category: 'Cloud', amountMinor: '9900' },
        ],
        monthlyActualVsProjected: [
          { month: '2026-11', actualMinor: '217600', projectedMinor: '289600' },
        ],
        paymentMethodTotals: [{ paymentMethodName: 'Card', amountMinor: '72000' }],
        missingFxItems: 0,
        excludedUnknownItems: 0,
        fxMetadata: { asOf: '2026-11-27', source: 'manual' },
      },
    });
    const view = await wrapped(<InsightsScreen />);
    await fireEvent.press(view.getAllByRole('button', { name: 'ดูตารางข้อมูล' })[0]!);
    expect(view.getByRole('columnheader', { name: 'หมวดหมู่' })).toBeTruthy();
    expect(view.getByRole('columnheader', { name: 'สัดส่วน' })).toBeTruthy();
    expect(view.getAllByText(/1,440/).length).toBeGreaterThanOrEqual(2);
    expect(view.getByText(/Card/)).toBeTruthy();
    expect(view.getByText(/2026-11-27/)).toBeTruthy();
  });

  it('shows query error and retry instead of a false empty state', async () => {
    (useRecurring as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: true,
      data: { items: [] },
      refetch: jest.fn(),
    });
    const view = await wrapped(<RecurringScreen />);
    expect(view.getByText('โหลดข้อมูลไม่สำเร็จ')).toBeTruthy();
    expect(view.queryByText('ยังไม่มีรายการ')).toBeNull();
    expect(view.getByRole('button', { name: 'ลองอีกครั้ง' })).toBeTruthy();
  });

  it('filters upcoming occurrences by 7/30 day and routes to detail', async () => {
    const today = new Date();
    const soon = new Date(today.getTime() + 12 * 86_400_000).toISOString().slice(0, 10);
    (useOverview as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        reportingCurrency: 'THB',
        normalizedMonthlyMinor: '289600',
        annualizedMinor: '3475200',
        actualPaidMinor: '217600',
        remainingScheduledMinor: '72000',
        activeDefinitionCount: 4,
      },
    });
    (useOccurrences as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        items: [
          {
            id: 'occ-1',
            definitionId: 'def-1',
            dueDate: soon,
            definitionName: 'Music',
            currency: 'THB',
            expectedAmountMinor: '72000',
            status: 'scheduled',
          },
        ],
      },
    });
    const view = await wrapped(<HomeScreen />);
    expect(view.queryByText(/Music/)).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: '30 วัน' }));
    await waitFor(() => expect(view.getByText(/Music/)).toBeTruthy());
    await fireEvent.press(view.getByRole('button', { name: /Music/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/recurring/[id]',
      params: { id: 'def-1' },
    });
  });

  it('persists reminder preferences and schedules real upcoming occurrence ids', async () => {
    const day = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const refetch = jest.fn().mockResolvedValue({
      data: {
        items: [{ id: 'occ-1', definitionId: 'def-1', dueDate: day, status: 'scheduled' }],
      },
    });
    (useQuery as jest.Mock).mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[0] === 'workspace-preferences')
        return { data: workspaceFixture, refetch: jest.fn() };
      if (queryKey[0] === 'notification-occurrences')
        return { data: { items: [] }, isLoading: false, error: null, refetch };
      return { data: { items: [] }, refetch: jest.fn() };
    });
    (notificationPermission as jest.Mock).mockResolvedValue('granted');
    const view = await wrapped(<SettingsPage kind="notifications" />);
    await fireEvent.press(view.getByRole('button', { name: 'เปิดการแจ้งเตือน' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/api/v1/workspace/preferences',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    expect(scheduleReminders).toHaveBeenCalledWith(
      'def-1',
      'occ-1',
      day,
      'Asia/Bangkok',
      [3, 0],
      '09:00',
    );
  });

  it('offers the operating-system Settings action after notification permission is denied', async () => {
    (useQuery as jest.Mock).mockImplementation(({ queryKey }: { queryKey: unknown[] }) =>
      queryKey[0] === 'workspace-preferences'
        ? {
            data: workspaceFixture,
            refetch: jest.fn(),
          }
        : {
            data: { items: [] },
            isLoading: false,
            error: null,
            refetch: jest.fn().mockResolvedValue({ data: { items: [] } }),
          },
    );
    (notificationPermission as jest.Mock).mockResolvedValue('denied');
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const view = await wrapped(<SettingsPage kind="notifications" />);
    await fireEvent.press(view.getByRole('button', { name: 'เปิดการแจ้งเตือน' }));
    await fireEvent.press(await view.findByRole('button', { name: 'เปิดการตั้งค่า' }));
    expect(openSettings).toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('cancels scheduled reminders and persists disabled preferences when turned off', async () => {
    const { cancelAllReminders } = jest.requireMock('../notifications/scheduler') as {
      cancelAllReminders: jest.Mock;
    };
    (useQuery as jest.Mock).mockImplementation(({ queryKey }: { queryKey: unknown[] }) =>
      queryKey[0] === 'workspace-preferences'
        ? {
            data: remindersEnabledWorkspaceFixture,
            refetch: jest.fn(),
          }
        : { data: { items: [] }, refetch: jest.fn() },
    );
    const view = await wrapped(<SettingsPage kind="notifications" />);
    await fireEvent.press(view.getByRole('button', { name: 'ปิดการแจ้งเตือน' }));
    await waitFor(() => expect(cancelAllReminders).toHaveBeenCalled());
    expect(api).toHaveBeenCalledWith(
      '/api/v1/workspace/preferences',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ remindersEnabled: false, defaultOffsetsDays: [3, 0] }),
      }),
    );
  });

  it('localizes authentication controls and visible copy into Thai', async () => {
    const view = await wrapped(<SignIn />);
    expect(view.getAllByText('เข้าสู่ระบบ')).toHaveLength(2);
    expect(view.getByRole('button', { name: 'ลืมรหัสผ่าน?' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'ยืนยันอีเมล' })).toBeTruthy();
  });

  it('shows OfflineBanner in the authenticated root shell around secondary routes only', async () => {
    const view = await wrapped(
      <AuthenticatedShell online={false} authenticated>
        <Text>settings/preferences</Text>
      </AuthenticatedShell>,
    );
    expect(view.getByText('ออฟไลน์ · จะซิงก์เมื่อเชื่อมต่อ')).toBeTruthy();
    expect(view.getByText('settings/preferences')).toBeTruthy();
    view.unmount();
  });

  it('localizes recurring category and payment method filter labels in Thai', async () => {
    (useRecurring as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { items: [] },
    });
    const filters = await wrapped(<RecurringScreen />);
    expect(filters.getByLabelText('กรองตามหมวดหมู่')).toBeTruthy();
    expect(filters.getByLabelText('กรองตามวิธีชำระเงิน')).toBeTruthy();
    filters.unmount();
  });

  it('localizes verification start and success messages in Thai', async () => {
    const verify = await wrapped(<VerifyEmail />);
    expect(verify.getByText('ตรวจสอบอีเมลเพื่อยืนยันบัญชี')).toBeTruthy();
    await fireEvent.press(verify.getByRole('button', { name: 'ยืนยันแล้ว' }));
    await waitFor(() => expect(verify.getByText('ยืนยันอีเมลแล้ว กรุณาเข้าสู่ระบบต่อ')).toBeTruthy());
    verify.unmount();
  });

  it('localizes verification errors in Thai', async () => {
    (api as jest.Mock).mockRejectedValueOnce(new Error('server error'));
    const failedVerify = await wrapped(<VerifyEmail />);
    await fireEvent.press(failedVerify.getByRole('button', { name: 'ยืนยันแล้ว' }));
    await waitFor(() =>
      expect(failedVerify.getByText('ยืนยันอีเมลไม่สำเร็จ ตรวจสอบลิงก์แล้วลองอีกครั้ง')).toBeTruthy(),
    );
    failedVerify.unmount();
  });

  it('localizes reset success in Thai', async () => {
    const reset = await wrapped(<ResetPassword />);
    const resetButtonLabels = reset
      .getAllByRole('button')
      .map((button) => button.props.accessibilityLabel);
    expect(resetButtonLabels).toContain('ส่งลิงก์ตั้งรหัสผ่านใหม่');
    await fireEvent.press(reset.getByRole('button', { name: 'ส่งลิงก์ตั้งรหัสผ่านใหม่' }));
    await waitFor(() => expect(reset.getByText('หากบัญชีนี้มีอยู่ ระบบส่งลิงก์ตั้งรหัสผ่านใหม่แล้ว')).toBeTruthy());
    reset.unmount();
  });

  it('localizes reset-password errors in Thai', async () => {
    const reset = await wrapped(<ResetPassword />);
    (api as jest.Mock).mockRejectedValueOnce(new Error('server error'));
    await fireEvent.press(reset.getByRole('button', { name: 'บันทึกรหัสผ่านใหม่' }));
    await waitFor(() =>
      expect(reset.getByText('ตั้งรหัสผ่านใหม่ไม่สำเร็จ ตรวจสอบรหัสแล้วลองอีกครั้ง')).toBeTruthy(),
    );
    reset.unmount();
  });

  it('localizes transaction reversal Alert title, message, and actions in Thai', async () => {
    (useQuery as jest.Mock).mockReturnValue({
      data: {
        items: [{ id: 'txn-1', entryKind: 'payment', amountMinor: '1000', currency: 'THB' }],
      },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const transactions = await wrapped(<Transactions />);
    await fireEvent.press(transactions.getByRole('button', { name: 'กลับรายการ' }));
    expect(alert).toHaveBeenCalledWith(
      'กลับรายการชำระหรือไม่',
      'การกลับรายการจะถูกบันทึกไว้ในประวัติ',
      expect.arrayContaining([
        expect.objectContaining({ text: 'คงรายการชำระไว้' }),
        expect.objectContaining({ text: 'กลับรายการ' }),
      ]),
    );
    alert.mockRestore();
  });

  it('loads Edit recurring in major units and PATCHes exact minor units with the current version', async () => {
    (useQuery as jest.Mock).mockReturnValue({
      data: { items: [] },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });
    const view = await wrapped(
      <RecurringForm
        id="def-1"
        initial={{
          id: 'def-1',
          name: 'Music',
          type: 'subscription',
          currency: 'THB',
          amountMode: 'fixed',
          expectedAmountMinor: '72000',
          cadenceUnit: 'monthly',
          firstDueDate: '2026-12-10',
          anchorIsMonthEnd: false,
          version: 4,
        }}
      />,
    );
    const amount = view.getByLabelText('จำนวนเงิน');
    expect(amount.props.value).toBe('720.00');
    await fireEvent.changeText(amount, '725.50');
    await fireEvent.press(view.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/api/v1/recurring/def-1',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    const call = (api as jest.Mock).mock.calls.find(
      (args) => args[0] === '/api/v1/recurring/def-1',
    );
    expect(JSON.parse(String(call?.[1]?.body))).toEqual(
      expect.objectContaining({
        expectedAmountMinor: '72550',
        version: 4,
        effectiveFromDate: '2026-12-10',
      }),
    );
  });
});
