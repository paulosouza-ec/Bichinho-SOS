import api from './api';
import {
  clearTokens,
  getRefreshToken,
  saveTokens,
} from './tokenStorage';
import {
  registerForPushNotificationsAsync,
  unregisterPushNotificationsAsync,
} from './notifications';

function extractErrorMessage(error, fallback) {
  return error?.response?.data?.message || error?.message || fallback;
}

export const mediaService = {
  uploadMedia: async (file) => {
    try {
      const formData = new FormData();

      const extension = file.uri.split('.').pop() || 'jpg';
      const mimeType =
        file.mimeType ||
        (file.type && file.type.includes('/') ? file.type : `image/${extension}`);

      // Formato correto para React Native
      formData.append('media', {
        uri: file.uri,
        type: mimeType,
        name: `media-${Date.now()}.${extension}`,
      });

      const response = await api.post('/api/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      return response.data;
    } catch (error) {
      const message = extractErrorMessage(error, 'Erro ao enviar mídia');
      console.error('Erro no upload:', message);
      throw new Error(message);
    }
  },
};

export const authService = {
  registerUser: async (userData) => {
    try {
      const response = await api.post('/auth/register', userData, { _skipAuth: true });
      return response.data.user;
    } catch (error) {
      const message = extractErrorMessage(error, 'Erro ao registrar usuário');
      console.error('Erro no registro:', message);
      throw new Error(message);
    }
  },

  loginUser: async (email, password) => {
    try {
      const response = await api.post(
        '/auth/login',
        { email, password },
        { _skipAuth: true }
      );
      const { user, accessToken, refreshToken } = response.data;
      if (accessToken && refreshToken) {
        await saveTokens({ accessToken, refreshToken });
        registerForPushNotificationsAsync().catch(() => {});
      }
      return user;
    } catch (error) {
      const message = extractErrorMessage(error, 'Credenciais inválidas');
      console.error('Erro no login:', message);
      throw new Error(message);
    }
  },

  getCurrentUser: async () => {
    try {
      const response = await api.get('/auth/me');
      return response.data.user;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Sessão inválida'));
    }
  },

  logout: async () => {
    try {
      await unregisterPushNotificationsAsync();
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken }, { _skipAuth: true });
      }
    } catch (_) {
      // Mesmo sem conexão, remove os tokens localmente
    } finally {
      await clearTokens();
    }
  },

  forgotPassword: async (email) => {
    try {
      const response = await api.post(
        '/auth/forgot-password',
        { email },
        { _skipAuth: true }
      );
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao solicitar redefinição'));
    }
  },

  resetPassword: async ({ email, code, newPassword }) => {
    try {
      const response = await api.post(
        '/auth/reset-password',
        { email, code, newPassword },
        { _skipAuth: true }
      );
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao redefinir senha'));
    }
  },

  changePassword: async (userId, currentPassword, newPassword) => {
    try {
      const response = await api.post(`/users/${userId}/change-password`, {
        currentPassword,
        newPassword,
      });
      const { accessToken, refreshToken } = response.data || {};
      if (accessToken && refreshToken) {
        await saveTokens({ accessToken, refreshToken });
      }
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Não foi possível alterar a senha'));
    }
  },

  verifyResetCode: async ({ email, code }) => {
    try {
      const response = await api.post(
        '/auth/verify-reset-code',
        { email, code },
        { _skipAuth: true }
      );
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao verificar código'));
    }
  },

  checkNickname: async (nickname) => {
    try {
      const response = await api.post(
        '/auth/check-nickname',
        { nickname },
        { _skipAuth: true }
      );
      return response.data;
    } catch (error) {
      const message = extractErrorMessage(error, 'Erro ao verificar apelido');
      console.error('Erro ao verificar apelido:', message);
      throw new Error(message);
    }
  },

  getUserProfile: async (userId) => {
    try {
      const response = await api.get(`/users/${userId}/profile`);
      return response.data.user;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao carregar perfil'));
    }
  },

  updateUserProfile: async (userId, profileData) => {
    try {
      const response = await api.put(`/users/${userId}/profile`, profileData);
      return response.data.user;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao atualizar perfil'));
    }
  },
};

export const reportService = {
  createReport: async (reportData) => {
    try {
      const { userId: _ignoredUserId, ...payload } = reportData || {};
      const response = await api.post('/api/reports', payload);
      return response.data.report;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao criar denúncia'));
    }
  },

  updateReport: async (reportId, reportData) => {
    try {
      const { userId: _ignoredUserId, ...payload } = reportData || {};
      const response = await api.put(`/api/reports/${reportId}`, payload);
      return response.data.report;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao atualizar denúncia'));
    }
  },

  getReports: async ({ userId, assignedAgencyId, filter, status, category, urgency, searchTerm, sort, hasCoordinates } = {}) => {
    try {
      const params = {};
      if (userId) params.userId = userId;
      if (assignedAgencyId) params.assignedAgencyId = assignedAgencyId;
      if (filter) params.filter = filter;
      if (status) params.status = status;
      if (category) params.category = category;
      if (urgency) params.urgency = urgency;
      if (searchTerm) params.searchTerm = searchTerm;
      if (sort) params.sort = sort;
      if (hasCoordinates) params.hasCoordinates = 'true';

      const response = await api.get('/api/reports', { params });
      return response.data.reports;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar denúncias'));
    }
  },

  getPopularReports: async () => {
    try {
      const response = await api.get('/api/reports/popular');
      return response.data.reports;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar denúncias populares'));
    }
  },

  getAgencyStats: async () => {
    try {
      const response = await api.get('/api/reports/stats/agency');
      return response.data.stats;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar estatísticas'));
    }
  },

  getAgencyNotes: async (reportId) => {
    try {
      const response = await api.get(`/api/reports/${reportId}/agency-notes`);
      return response.data.notes;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar notas'));
    }
  },

  addAgencyNote: async (reportId, _userId, content) => {
    try {
      const noteContent = content !== undefined ? content : _userId;
      const response = await api.post(`/api/reports/${reportId}/agency-notes`, {
        content: noteContent,
      });
      return response.data.note;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao adicionar nota'));
    }
  },

  getReportById: async (id) => {
    try {
      const response = await api.get(`/api/reports/${id}`);
      return response.data.report;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar denúncia'));
    }
  },

  likeReport: async (reportId) => {
    try {
      const response = await api.post(`/api/reports/${reportId}/like`);
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao curtir denúncia'));
    }
  },

  addComment: async (reportId, _userId, content, parentId) => {
    try {
      const response = await api.post(`/api/reports/${reportId}/comments`, {
        content,
        parentId,
      });
      return response.data.comment;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao adicionar comentário'));
    }
  },

  getComments: async (reportId) => {
    try {
      const response = await api.get(`/api/reports/${reportId}/comments`);
      return response.data.comments;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar comentários'));
    }
  },

  checkUserLike: async (reportId) => {
    try {
      const response = await api.get(`/api/reports/${reportId}/likes/check`);
      return response.data.liked;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao verificar like'));
    }
  },

  getLikesCount: async (reportId) => {
    try {
      const response = await api.get(`/api/reports/${reportId}/likes/count`);
      return response.data.count;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao contar likes'));
    }
  },

  editComment: async (reportId, commentId, _userId, content) => {
    try {
      const response = await api.put(
        `/api/reports/${reportId}/comments/${commentId}`,
        { content }
      );
      return response.data.comment;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao editar comentário'));
    }
  },

  deleteComment: async (reportId, commentId) => {
    try {
      const response = await api.delete(
        `/api/reports/${reportId}/comments/${commentId}`
      );
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao excluir comentário'));
    }
  },

  getUserReports: async (userId) => {
    try {
      const response = await api.get(`/users/${userId}/reports`);
      return response.data.reports;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar denúncias do usuário'));
    }
  },

  deleteReport: async (reportId) => {
    try {
      const response = await api.delete(`/api/reports/${reportId}`);
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao excluir denúncia'));
    }
  },

  getUserStats: async (userId) => {
    try {
      const response = await api.get(`/users/${userId}/stats`);
      return response.data.stats;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar estatísticas'));
    }
  },

  getUserAchievements: async (userId) => {
    try {
      const response = await api.get(`/users/${userId}/achievements`);
      return response.data.achievements;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar conquistas'));
    }
  },

  updateReportStatus: async (reportId, status, { resolutionNote, resolutionPhotoUri } = {}) => {
    try {
      const payload = { status };
      if (resolutionNote !== undefined) payload.resolution_note = resolutionNote;
      if (resolutionPhotoUri !== undefined) payload.resolution_photo_uri = resolutionPhotoUri;
      const response = await api.put(`/api/reports/${reportId}/status`, payload);
      return response.data.report;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao atualizar status'));
    }
  },
};

export const notificationService = {
  getNotifications: async () => {
    try {
      const response = await api.get('/notifications');
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao buscar notificações'));
    }
  },

  markAsRead: async (notificationId) => {
    try {
      const response = await api.patch(`/notifications/${notificationId}/read`);
      return response.data.notification;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao atualizar notificação'));
    }
  },

  markAllAsRead: async () => {
    try {
      const response = await api.patch('/notifications/read-all');
      return response.data;
    } catch (error) {
      throw new Error(extractErrorMessage(error, 'Erro ao marcar notificações como lidas'));
    }
  },
};
