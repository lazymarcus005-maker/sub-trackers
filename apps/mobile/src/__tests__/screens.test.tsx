import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { HomeScreen, RecurringScreen } from '../components/dashboard';
import { useOverview, useRecurring, useOccurrences } from '../api/queries';
import { router } from 'expo-router';
import { ThemeProvider } from '../theme/theme';
import { I18nProvider } from '../i18n/i18n';

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => {
    const NativeText = jest.requireActual('react-native').Text as React.ComponentType<{
      children?: React.ReactNode;
    }>;
    return <NativeText>{children}</NativeText>;
  },
  router: { push: jest.fn() },
}));
jest.mock('../api/queries', () => ({
  useOverview: jest.fn(),
  useRecurring: jest.fn(),
  useOccurrences: jest.fn(),
  useInsights: jest.fn(),
}));
jest.mock('../components/query-provider', () => ({
  useAppContext: () => ({ online: true, authenticated: true, accessReady: true }),
}));
jest.mock('../storage/sqlite', () => ({
  getLocalDb: jest.fn().mockRejectedValue(new Error('SQLite is unavailable in this unit test')),
  getLocalPreference: jest.fn().mockResolvedValue(null),
  setLocalPreference: jest.fn().mockResolvedValue(undefined),
}));

async function renderScreen(screen: React.ReactElement) {
  return await render(
    <ThemeProvider>
      <I18nProvider>{screen}</I18nProvider>
    </ThemeProvider>,
  );
}

describe('primary screen layouts', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the THB overview fixture and opens its payment drilldown', async () => {
    (useOverview as jest.Mock).mockReturnValue({
      isLoading: false,
      data: {
        reportingCurrency: 'THB',
        normalizedMonthlyMinor: '289600',
        annualizedMinor: '3475200',
        actualPaidMinor: '217600',
        remainingScheduledMinor: '72000',
        activeDefinitionCount: 4,
        upcoming7Days: { count: 1, totalMinor: '72000', unknownCount: 0 },
        overdueCount: 0,
      },
    });
    (useOccurrences as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { items: [] },
    });
    const view = await renderScreen(<HomeScreen />);

    expect(view.getByText(/2,896/)).toBeTruthy();
    expect(view.getByText(/34,752/)).toBeTruthy();
    expect(view.getByText(/2,176/)).toBeTruthy();
    expect(view.getAllByText(/720/).length).toBeGreaterThanOrEqual(1);
    await fireEvent.press(view.getByText(/2,176/));
    expect(router.push).toHaveBeenCalledWith('/payments');
    view.unmount();
  });

  it('shows table headings at tablet width and hides them on phone width', async () => {
    (useRecurring as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        items: [
          {
            id: 'rec-1',
            name: 'Music',
            type: 'subscription',
            expectedAmountMinor: '72000',
            currency: 'THB',
            cadenceUnit: 'monthly',
            nextDueDate: '2026-12-10',
            status: 'active',
          },
        ],
      },
    });
    (useOccurrences as jest.Mock).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { items: [] },
    });
    Dimensions.set({ window: { width: 820, height: 1024, scale: 1, fontScale: 1 } });
    const tablet = await renderScreen(<RecurringScreen />);
    expect(JSON.stringify(tablet.toJSON())).toContain('"accessibilityRole":"table"');
    expect(tablet.getByRole('columnheader', { name: 'ชื่อ' })).toBeTruthy();
    expect(tablet.getByRole('columnheader', { name: 'จำนวนเงิน' })).toBeTruthy();
    expect(JSON.stringify(tablet.toJSON())).toContain('"accessibilityRole":"row"');
    const renderedTable = JSON.stringify(tablet.toJSON());
    expect(renderedTable).toContain('"accessibilityRole":"cell"');
    expect(renderedTable).toContain('ชื่อ: Music');
    expect(renderedTable).toContain('จำนวนเงิน: THB');
    tablet.unmount();

    Dimensions.set({ window: { width: 390, height: 844, scale: 1, fontScale: 1 } });
    const phone = await renderScreen(<RecurringScreen />);
    expect(phone.queryByRole('columnheader', { name: 'ชื่อ' })).toBeNull();
    phone.unmount();
  });
});
