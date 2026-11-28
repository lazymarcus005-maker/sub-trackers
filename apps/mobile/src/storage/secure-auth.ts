import * as SecureStore from 'expo-secure-store';
const KEY = 'subtrackers.refresh';
export const secureAuth = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
