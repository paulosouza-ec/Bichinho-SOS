import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from './tokenStorage';

function getBaseUrl() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, '');
  }

  const hostUri =
    Platform.OS === 'web'
      ? typeof window !== 'undefined'
        ? window.location.hostname
        : null
      : Constants.expoConfig?.hostUri;
  const host = hostUri
    ? new URL(hostUri.includes('://') ? hostUri : `http://${hostUri}`).hostname
    : null;

  if (!host) {
    throw new Error(
      'Defina EXPO_PUBLIC_API_URL para configurar o endereço da API.'
    );
  }

  return `http://${host}:3000`;
}

const BASE_URL = getBaseUrl();

// Configuração base da API
const api = axios.create({
  baseURL: BASE_URL,
});

let unauthorizedHandler = null;
let refreshPromise = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

const AUTH_SKIP_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
];

async function refreshAccessToken() {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    throw { message: 'Sessão expirada. Faça login novamente.' };
  }

  const response = await axios.post(`${BASE_URL}/auth/refresh`, {
    refreshToken,
  });

  const { accessToken, refreshToken: nextRefreshToken } = response.data || {};
  if (!accessToken || !nextRefreshToken) {
    throw { message: 'Resposta inválida ao renovar sessão.' };
  }

  await saveTokens({
    accessToken,
    refreshToken: nextRefreshToken,
  });

  return accessToken;
}

// Interceptor de requisição: anexa o Access Token JWT automaticamente
api.interceptors.request.use(
  async (config) => {
    if (!config._skipAuth) {
      const token = await getAccessToken();
      if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor de resposta: renova token em 401 e padroniza erros
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || '';
    const isAuthPath = AUTH_SKIP_REFRESH_PATHS.some((path) =>
      requestUrl.includes(path)
    );

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest._skipAuth &&
      !isAuthPath
    ) {
      originalRequest._retry = true;

      try {
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null;
          });
        }

        const newAccessToken = await refreshPromise;
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        await clearTokens();
        if (typeof unauthorizedHandler === 'function') {
          unauthorizedHandler();
        }
        return Promise.reject(
          refreshError?.response?.data ||
          refreshError || { message: 'Sessão expirada. Faça login novamente.' }
        );
      }
    }

    if (error.response) {
      return Promise.reject(error.response.data);
    }
    return Promise.reject({ message: 'Erro de conexão com o servidor' });
  }
);

export default api;
