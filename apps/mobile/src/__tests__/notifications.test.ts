import * as Notifications from 'expo-notifications';
import { notificationPermission, openNotificationUrl } from '../notifications/scheduler';
import { Linking } from 'react-native';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
}));

describe('local notification permission and routing', () => {
  beforeEach(() => jest.clearAllMocks());

  it('does not reprompt after the user has denied permission', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });

    await expect(notificationPermission()).resolves.toBe('denied');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('only routes valid recurring deep links', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    expect(openNotificationUrl('https://example.test/recurring/id-1')).toBe(false);
    expect(openNotificationUrl('subtrackers://recurring/id-1?occurrenceId=occ-1')).toBe(true);
    expect(openURL).toHaveBeenCalledWith('subtrackers://recurring/id-1?occurrenceId=occ-1');
    openURL.mockRestore();
  });
});
