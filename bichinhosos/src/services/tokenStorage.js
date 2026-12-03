import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'bichinhosos_access_token';
const REFRESH_TOKEN_KEY = 'bichinhosos_refresh_token';
const PUSH_TOKEN_KEY = 'bichinhosos_push_token';

async function setItem(key, value) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      // ignora indisponibilidade de storage no navegador
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key) {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {
      // ignora indisponibilidade de storage no navegador
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens({ accessToken, refreshToken }) {
  const ops = [];
  if (accessToken) ops.push(setItem(ACCESS_TOKEN_KEY, accessToken));
  if (refreshToken) ops.push(setItem(REFRESH_TOKEN_KEY, refreshToken));
  await Promise.all(ops);
}

export async function getAccessToken() {
  return getItem(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken() {
  return getItem(REFRESH_TOKEN_KEY);
}

export async function clearTokens() {
  await Promise.all([
    deleteItem(ACCESS_TOKEN_KEY),
    deleteItem(REFRESH_TOKEN_KEY),
  ]);
}

export async function savePushToken(token) {
  if (token) {
    await setItem(PUSH_TOKEN_KEY, token);
  }
}

export async function getStoredPushToken() {
  return getItem(PUSH_TOKEN_KEY);
}

export async function clearStoredPushToken() {
  await deleteItem(PUSH_TOKEN_KEY);
}
