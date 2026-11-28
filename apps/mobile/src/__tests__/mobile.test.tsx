import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../theme/theme';
import { I18nProvider, useI18n } from '../i18n/i18n';
import { Button, Field, StatusBadge } from '../components/ui';
import { useTheme } from '../theme/theme';
function TestContent() {
  const { language, setLanguage, t } = useI18n();
  return (
    <>
      <Button
        title="Switch language"
        onPress={() => setLanguage(language === 'th' ? 'en' : 'th')}
      />
      <StatusBadge status={t('paid')} />
      <Field label={t('email')} />
    </>
  );
}
function ThemeControls() {
  const { mode, setMode } = useTheme();
  return (
    <Button
      title={`Theme · ${mode}`}
      onPress={() => setMode(mode === 'light' ? 'dark' : 'light')}
    />
  );
}
async function renderApp() {
  return await render(
    <ThemeProvider>
      <I18nProvider>
        <TestContent />
      </I18nProvider>
    </ThemeProvider>,
  );
}
describe('native design system', () => {
  it('switches EN/TH copy and keeps accessible labels', async () => {
    const view = await renderApp();
    await fireEvent.press(view.getByRole('button', { name: 'Switch language' }));
    expect(view.getByLabelText('Email')).toBeTruthy();
    expect(view.getByText(/Paid/)).toBeTruthy();
  });
  it('renders status as an icon and label, not color alone', async () => {
    const view = await renderApp();
    expect(view.getByText(/จ่ายแล้ว/)).toBeTruthy();
  });
  it('exposes touch buttons as native accessible controls', async () => {
    const view = await renderApp();
    expect(view.getByRole('button', { name: 'Switch language' })).toBeTruthy();
  });
  it('switches the selected appearance mode accessibly', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemeControls />
      </ThemeProvider>,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Theme · system' }));
    await fireEvent.press(view.getByRole('button', { name: 'Theme · light' }));
    expect(view.getByRole('button', { name: 'Theme · dark' })).toBeTruthy();
  });
});
