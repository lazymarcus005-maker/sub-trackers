import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { formatMinorMoney } from '@subtrackers/domain';
import { ThemeProvider } from '../theme/theme';
import { I18nProvider } from '../i18n/i18n';
import { ConflictResolutionModal } from '../components/conflict-dialog';

describe('mobile acceptance journeys', () => {
  it('formats the THB specification fixture using minor units', () => {
    expect(formatMinorMoney('289600', 'THB', 'en-US')).toContain('2,896');
    expect(formatMinorMoney('3475200', 'THB', 'en-US')).toContain('34,752');
    expect(formatMinorMoney('217600', 'THB', 'en-US')).toContain('2,176');
    expect(formatMinorMoney('72000', 'THB', 'en-US')).toContain('720');
  });

  it('shows both conflict versions and requires an explicit resolution', async () => {
    const onResolve = jest.fn();
    const view = await render(
      <ThemeProvider>
        <I18nProvider>
          <ConflictResolutionModal
            visible
            localValue="Local amount 72000"
            serverValue="Server amount 80000"
            onResolve={onResolve}
            onReview={() => undefined}
          />
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(view.getByText('Local: Local amount 72000')).toBeTruthy();
    expect(view.getByText('Server: Server amount 80000')).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'ใช้ข้อมูลของฉัน' }));
    expect(onResolve).toHaveBeenCalledWith('keep_mine');
  });
});
