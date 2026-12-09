const express = require('express');
const {
  VALID_CATEGORIES,
  VALID_URGENCIES,
  ensureReportClassificationColumns,
  parseOptionalCoordinates,
  sanitizeReport,
  getReportOwnershipClause,
} = require('./reports.helpers');
const {
  notifyAgenciesOfNewReport,
  notifyReportStatusChange,
  notifyNewComment,
} = require('../../pushService');
const { getReportStatusTransition } = require('./reports.rules');

function createReportsRouter({ pool, requireAuth, requireAgency }) {
  const router = express.Router();
  const reportSchemaReady = ensureReportClassificationColumns(pool).catch((err) => {
    console.error('Erro ao garantir colunas de categoria e urgência:', err.message);
  });

  router.get('/api/reports', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const { userId, assignedAgencyId, filter, status, category, urgency, searchTerm, sort, hasCoordinates } = req.query;
      let query = `
        SELECT r.*, 
               u.name as user_name,
               u.profile_pic as user_avatar, -- <<-- LINHA ADICIONADA
               agency.name as agency_name,
               (SELECT COUNT(*) FROM likes WHERE report_id = r.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE report_id = r.id) as comments_count
        FROM reports r 
        LEFT JOIN users u ON r.user_id = u.id
        LEFT JOIN users agency ON r.assigned_agency_id = agency.id
      `;
      const params = [];
      const whereClauses = [];
      let paramCount = 0;

      if (userId && !isNaN(userId)) {
        const targetUserId = parseInt(userId, 10);
        paramCount++;
        whereClauses.push(getReportOwnershipClause(targetUserId === req.user.id, 'r', paramCount));
        params.push(targetUserId);
      }
      if (assignedAgencyId === 'me') {
        paramCount++;
        whereClauses.push(`r.assigned_agency_id = $${paramCount}`);
        params.push(req.user.id);
      } else if (assignedAgencyId && !isNaN(assignedAgencyId)) {
        paramCount++;
        whereClauses.push(`r.assigned_agency_id = $${paramCount}`);
        params.push(parseInt(assignedAgencyId, 10));
      }
      if (filter === 'anonymous') {
        whereClauses.push('r.is_anonymous = true');
      } else if (filter === 'identified') {
        whereClauses.push('r.is_anonymous = false');
      }
      if (status) {
        paramCount++;
        whereClauses.push(`r.status = $${paramCount}`);
        params.push(status);
      }
      if (category) {
        if (!VALID_CATEGORIES.has(category)) {
          return res.status(400).json({ message: 'Categoria inválida.' });
        }
        paramCount++;
        whereClauses.push(`r.category = $${paramCount}`);
        params.push(category);
      }
      if (urgency) {
        if (!VALID_URGENCIES.has(urgency)) {
          return res.status(400).json({ message: 'Urgência inválida.' });
        }
        paramCount++;
        whereClauses.push(`r.urgency = $${paramCount}`);
        params.push(urgency);
      }
      if (searchTerm) {
        paramCount++;
        whereClauses.push(`(r.title ILIKE $${paramCount} OR r.description ILIKE $${paramCount})`);
        params.push(`%${searchTerm}%`);
      }
      if (hasCoordinates === 'true') {
        whereClauses.push('r.latitude IS NOT NULL AND r.longitude IS NOT NULL');
      }

      if (whereClauses.length > 0) {
        query += ' WHERE ' + whereClauses.join(' AND ');
      }

      if (sort === 'priority') {
        query += ` ORDER BY
          CASE WHEN r.status IN ('resolved', 'invalid') THEN 1 ELSE 0 END ASC,
          CASE r.urgency WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END ASC,
          r.created_at DESC`;
      } else {
        query += ' ORDER BY r.created_at DESC';
      }
    
      const reports = await pool.query(query, params);
      res.json({ reports: reports.rows.map((r) => sanitizeReport(r, req.user.id)) });
    } catch (error) {
      console.error('Erro ao buscar denúncias:', error);
      res.status(500).json({ message: 'Erro ao buscar denúncias' });
    }
  });

  // ROTA CORRIGIDA: movida para ANTES de /api/reports/:id
  router.get('/api/reports/popular', requireAuth, async (req, res) => {
      try {
        await reportSchemaReady;
        const query = `
          SELECT r.*, 
                 u.name as user_name,
                 (SELECT COUNT(*) FROM likes WHERE report_id = r.id) as likes_count,
                 (SELECT COUNT(*) FROM comments WHERE report_id = r.id) as comments_count
          FROM reports r 
          LEFT JOIN users u ON r.user_id = u.id
          WHERE r.status != 'resolved'
          ORDER BY likes_count DESC, comments_count DESC
          LIMIT 10
        `;
        const reports = await pool.query(query);
        res.json({ reports: reports.rows.map((r) => sanitizeReport(r, req.user.id)) });
      } catch (error) {
        console.error('Erro ao buscar denúncias populares:', error);
        res.status(500).json({ message: 'Erro ao buscar denúncias populares' });
      }
    });

  router.get('/api/reports/stats/agency', requireAuth, requireAgency, async (req, res) => {
    try {
      await reportSchemaReady;
      const [pending, in_progress, resolved, total, highUrgency, myCases] = await Promise.all([
        pool.query("SELECT COUNT(*) FROM reports WHERE status = 'pending'"),
        pool.query("SELECT COUNT(*) FROM reports WHERE status = 'in_progress'"),
        pool.query("SELECT COUNT(*) FROM reports WHERE status = 'resolved'"),
        pool.query("SELECT COUNT(*) FROM reports"),
        pool.query("SELECT COUNT(*) FROM reports WHERE urgency = 'high' AND status NOT IN ('resolved', 'invalid')"),
        pool.query("SELECT COUNT(*) FROM reports WHERE assigned_agency_id = $1", [req.user.id]),
      ]);

      res.json({
        stats: {
          pending: parseInt(pending.rows[0].count),
          inProgress: parseInt(in_progress.rows[0].count),
          resolved: parseInt(resolved.rows[0].count),
          total: parseInt(total.rows[0].count),
          highUrgency: parseInt(highUrgency.rows[0].count),
          myCases: parseInt(myCases.rows[0].count),
        }
      });
    } catch (error) {
      console.error('Erro ao buscar estatísticas da agência:', error);
      res.status(500).json({ message: 'Erro ao buscar estatísticas' });
    }
  });

  router.get('/api/reports/:reportId/agency-notes', requireAuth, requireAgency, async (req, res) => {
    try {
      const { reportId } = req.params;
      const notes = await pool.query(
        `SELECT an.*, u.name as user_name, u.profile_pic as user_avatar 
         FROM agency_notes an
         JOIN users u ON an.user_id = u.id
         WHERE an.report_id = $1 
         ORDER BY an.created_at DESC`,
        [reportId]
      );
      res.json({ notes: notes.rows });
    } catch (error) {
      console.error('Erro ao buscar notas internas:', error);
      res.status(500).json({ message: 'Erro ao buscar notas' });
    }
  });

  router.post('/api/reports/:reportId/agency-notes', requireAuth, requireAgency, async (req, res) => {
    try {
      const { reportId } = req.params;
      const { content } = req.body;
      if (!content || !String(content).trim()) {
        return res.status(400).json({ message: 'O conteúdo da nota é obrigatório.' });
      }
      const userId = req.user.id;
      const newNote = await pool.query(
        `INSERT INTO agency_notes (report_id, user_id, content) VALUES ($1, $2, $3) RETURNING *`,
        [reportId, userId, String(content).trim()]
      );
      const result = await pool.query(
        `SELECT an.*, u.name as user_name, u.profile_pic as user_avatar 
         FROM agency_notes an
         JOIN users u ON an.user_id = u.id
         WHERE an.id = $1`,
         [newNote.rows[0].id]
      );
      res.status(201).json({ note: result.rows[0] });
    } catch (error)
    {
      console.error('Erro ao adicionar nota interna:', error);
      res.status(500).json({ message: 'Erro ao adicionar nota' });
    }
  });

  // Rota para criar denúncia
  router.post('/api/reports', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      if (req.user.user_type === 'agency') {
        return res.status(403).json({ message: 'Agências não podem criar denúncias.' });
      }
      const {
        title,
        description,
        location,
        latitude,
        longitude,
        isAnonymous,
        media_url,
        media_type,
        category,
        urgency,
      } = req.body;

      const normalizedCategory = category || 'abandoned';
      const normalizedUrgency = urgency || 'medium';

      if (!VALID_CATEGORIES.has(normalizedCategory)) {
        return res.status(400).json({ message: 'Categoria de denúncia inválida.' });
      }
      if (!VALID_URGENCIES.has(normalizedUrgency)) {
        return res.status(400).json({ message: 'Nível de urgência inválido.' });
      }

      const coords = parseOptionalCoordinates(latitude, longitude);
      if (coords.error) {
        return res.status(400).json({ message: coords.error });
      }

      const isAnon = Boolean(isAnonymous);
      const publicUserId = isAnon ? null : req.user.id;
      const privateAuthorId = req.user.id;
      const newReport = await pool.query(
        `INSERT INTO reports (user_id, author_user_id, title, description, location, latitude, longitude, is_anonymous, photo_uri, media_type, category, urgency, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW()) RETURNING *`,
        [
          publicUserId,
          privateAuthorId,
          title,
          description,
          location || null,
          coords.latitude,
          coords.longitude,
          isAnon,
          media_url || null,
          media_type || null,
          normalizedCategory,
          normalizedUrgency,
        ]
      );
      notifyAgenciesOfNewReport(pool, newReport.rows[0], req.user.id).catch((err) =>
        console.error('Erro ao notificar agências:', err.message)
      );
      res.status(201).json({ report: sanitizeReport(newReport.rows[0], req.user.id) });
    } catch (error) {
      console.error('Erro ao criar denúncia:', error);
      res.status(500).json({ message: 'Erro ao criar denúncia' });
    }
  });


  router.put('/api/reports/:id/status', requireAuth, requireAgency, async (req, res) => {
    try {
      await reportSchemaReady;
      const { id } = req.params;
      const { status, resolution_note, resolution_photo_uri } = req.body;
      const agencyId = req.user.id;

      const report = await pool.query('SELECT * FROM reports WHERE id = $1', [id]);
      if (report.rows.length === 0) {
        return res.status(404).json({ message: 'Denúncia não encontrada.' });
      }

      const currentStatus = report.rows[0].status;
      const currentAgency = report.rows[0].assigned_agency_id;
      const transition = getReportStatusTransition({
        currentStatus,
        requestedStatus: status,
        currentAgencyId: currentAgency,
        actorAgencyId: agencyId,
        resolutionNote: resolution_note,
        resolutionPhotoUri: resolution_photo_uri,
      });

      if (!transition.allowed) {
        return res.status(transition.statusCode).json({ message: transition.message });
      }

      if (transition.action === 'assign') {
        await pool.query(
          'UPDATE reports SET status = $1, assigned_agency_id = $2, updated_at = NOW() WHERE id = $3',
          [transition.status, transition.assignedAgencyId, id]
        );
      } else if (transition.action === 'release') {
        await pool.query(
          'UPDATE reports SET status = $1, assigned_agency_id = NULL, updated_at = NOW() WHERE id = $2',
          [transition.status, id]
        );
      } else {
        await pool.query(
          `UPDATE reports
           SET status = $1,
               resolution_note = $2,
               resolution_photo_uri = $3,
               resolved_at = NOW(),
               updated_at = NOW()
           WHERE id = $4`,
          [
            transition.status,
            transition.resolutionNote,
            transition.resolutionPhotoUri,
            id,
          ]
        );
      }

      const enrichedResult = await pool.query(
        `SELECT r.*,
                u.name as user_name,
                u.profile_pic as user_avatar,
                agency.name as agency_name,
                (SELECT COUNT(*) FROM likes WHERE report_id = r.id) as likes_count,
                (SELECT COUNT(*) FROM comments WHERE report_id = r.id) as comments_count
         FROM reports r
         LEFT JOIN users u ON r.user_id = u.id
         LEFT JOIN users agency ON r.assigned_agency_id = agency.id
         WHERE r.id = $1`,
        [id]
      );

      const updatedReport = enrichedResult.rows[0];
      try {
        await notifyReportStatusChange(pool, updatedReport, status, req.user.name);
      } catch (err) {
        console.error('Erro ao notificar atualização de status:', err.message);
      }
      res.json({ report: sanitizeReport(updatedReport, req.user.id) });

    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      res.status(500).json({ message: 'Erro interno ao atualizar o status da denúncia' });
    }
  });




  // Rota para editar uma denúncia
  router.put('/api/reports/:id', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const { id } = req.params;
      const { title, description, location, latitude, longitude, category, urgency } = req.body;
      const userId = req.user.id;

      if (category !== undefined && category !== null && !VALID_CATEGORIES.has(category)) {
        return res.status(400).json({ message: 'Categoria de denúncia inválida.' });
      }
      if (urgency !== undefined && urgency !== null && !VALID_URGENCIES.has(urgency)) {
        return res.status(400).json({ message: 'Nível de urgência inválido.' });
      }

      const shouldUpdateCoords = latitude !== undefined || longitude !== undefined;
      const coords = shouldUpdateCoords
        ? parseOptionalCoordinates(latitude, longitude)
        : { provided: false, latitude: null, longitude: null };
      if (coords.error) {
        return res.status(400).json({ message: coords.error });
      }

      const reportCheck = await pool.query('SELECT user_id, author_user_id, created_at FROM reports WHERE id = $1', [id]);
      if (reportCheck.rows.length === 0) {
        return res.status(404).json({ message: 'Denúncia não encontrada.' });
      }
      const ownerId = reportCheck.rows[0].author_user_id ?? reportCheck.rows[0].user_id;
      if (ownerId !== userId) {
        return res.status(403).json({ message: 'Ação não permitida. Você não é o autor desta denúncia.' });
      }
      const createdAt = new Date(reportCheck.rows[0].created_at);
      const now = new Date();
      const oneHourInMilliseconds = 60 * 60 * 1000;
      if (now - createdAt > oneHourInMilliseconds) {
        return res.status(403).json({ message: 'O tempo para edição expirou (limite de 1 hora).' });
      }
      const updatedReport = await pool.query(
        `UPDATE reports
         SET title = $1,
             description = $2,
             location = $3,
             latitude = CASE WHEN $4 THEN $5 ELSE latitude END,
             longitude = CASE WHEN $4 THEN $6 ELSE longitude END,
             category = COALESCE($7, category),
             urgency = COALESCE($8, urgency),
             updated_at = NOW()
         WHERE id = $9
         RETURNING *`,
        [
          title,
          description,
          location,
          shouldUpdateCoords,
          coords.latitude,
          coords.longitude,
          category || null,
          urgency || null,
          id,
        ]
      );
      res.json({ report: sanitizeReport(updatedReport.rows[0], req.user.id) });
    } catch (error) {
      console.error('Erro ao editar denúncia:', error);
      res.status(500).json({ message: 'Erro ao editar denúncia' });
    }
  });

  router.get('/api/reports/:id', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const { id } = req.params;
      const reportResult = await pool.query(
        `SELECT r.*, 
                u.name as user_name,
                u.profile_pic as user_avatar,
                agency.name as agency_name
         FROM reports r
         LEFT JOIN users u ON r.user_id = u.id
         LEFT JOIN users agency ON r.assigned_agency_id = agency.id
         WHERE r.id = $1`,
        [id]
      );
    
      if (reportResult.rows.length === 0) {
        return res.status(404).json({ message: 'Denúncia não encontrada' });
      }
    
      res.json({ report: sanitizeReport(reportResult.rows[0], req.user.id) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao buscar denúncia' });
    }
  });

  // Rota para curtir/descurtir uma denúncia
  router.post('/api/reports/:id/like', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const existingLike = await pool.query(
        'SELECT * FROM likes WHERE report_id = $1 AND user_id = $2',
        [id, userId]
      );

      if (existingLike.rows.length > 0) {
        await pool.query(
          'DELETE FROM likes WHERE id = $1',
          [existingLike.rows[0].id]
        );
        res.json({ liked: false });
      } else {
        await pool.query(
          'INSERT INTO likes (report_id, user_id) VALUES ($1, $2)',
          [id, userId]
        );
        res.json({ liked: true });
      }
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao processar like' });
    }
  });

  // Rota para adicionar comentário
  router.post('/api/reports/:id/comments', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const { id } = req.params;
      const { content, parentId } = req.body;
      const userId = req.user.id;

      const newComment = await pool.query(
        `INSERT INTO comments (report_id, user_id, content, parent_id)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [id, userId, content, parentId || null]
      );

      const user = await pool.query(
        'SELECT id, name, profile_pic FROM users WHERE id = $1',
        [userId]
      );

      const reportResult = await pool.query(
        'SELECT id, user_id, author_user_id, assigned_agency_id, title FROM reports WHERE id = $1',
        [id]
      );
      if (reportResult.rows.length > 0) {
        notifyNewComment(pool, {
          report: reportResult.rows[0],
          comment: newComment.rows[0],
          authorName: user.rows[0].name,
          actorUserId: userId,
        }).catch((err) => console.error('Erro ao notificar comentário:', err.message));
      }

      res.status(201).json({ 
        comment: {
          ...newComment.rows[0],
          user_name: user.rows[0].name,
          user_avatar: user.rows[0].profile_pic
        }
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao adicionar comentário' });
    }
  });

  // Rota para buscar comentários de uma denúncia
  router.get('/api/reports/:id/comments', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;

      const comments = await pool.query(
        `SELECT c.*, u.name as user_name, u.profile_pic as user_avatar 
         FROM comments c
         JOIN users u ON c.user_id = u.id
         WHERE c.report_id = $1
         ORDER BY c.created_at DESC`,
        [id]
      );

      res.json({ comments: comments.rows });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao buscar comentários' });
    }
  });

  // Rota para verificar se usuário curtiu uma denúncia
  router.get('/api/reports/:id/likes/check', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const like = await pool.query(
        'SELECT * FROM likes WHERE report_id = $1 AND user_id = $2',
        [id, userId]
      );

      res.json({ liked: like.rows.length > 0 });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao verificar like' });
    }
  });

  // Rota para contar likes de uma denúncia
  router.get('/api/reports/:id/likes/count', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;

      const count = await pool.query(
        'SELECT COUNT(*) FROM likes WHERE report_id = $1',
        [id]
      );

      res.json({ count: parseInt(count.rows[0].count) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao contar likes' });
    }
  });

  // Rota para verificar apelido

  router.put('/api/reports/:reportId/comments/:commentId', requireAuth, async (req, res) => {
    try {
      const { commentId } = req.params;
      const { content } = req.body;
      const userId = req.user.id;

      const commentCheck = await pool.query(
        'SELECT * FROM comments WHERE id = $1 AND user_id = $2',
        [commentId, userId]
      );

      if (commentCheck.rows.length === 0) {
        return res.status(403).json({ message: 'Você não pode editar este comentário' });
      }

      const updatedComment = await pool.query(
        'UPDATE comments SET content = $1 WHERE id = $2 RETURNING *',
        [content, commentId]
      );

      res.json({ comment: updatedComment.rows[0] });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao editar comentário' });
    }
  });

  // Rota para excluir comentário
  router.delete('/api/reports/:reportId/comments/:commentId', requireAuth, async (req, res) => {
    try {
      const { commentId } = req.params;
      const userId = req.user.id;

      const commentCheck = await pool.query(
        'SELECT * FROM comments WHERE id = $1 AND user_id = $2',
        [commentId, userId]
      );

      if (commentCheck.rows.length === 0) {
        return res.status(403).json({ message: 'Você não pode excluir este comentário' });
      }

      await pool.query('DELETE FROM comments WHERE id = $1', [commentId]);
      res.json({ success: true, message: 'Comentário excluído com sucesso' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao excluir comentário' });
    }
  });

  // Rota para buscar perfil

  router.get('/users/:id/reports', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const targetId = parseInt(req.params.id, 10);
      if (Number.isNaN(targetId)) {
        return res.status(400).json({ message: 'ID de usuário inválido.' });
      }

      const isOwner = targetId === req.user.id;
      const reports = await pool.query(
        `SELECT r.*,
                agency.name as agency_name,
                (SELECT COUNT(*) FROM likes WHERE report_id = r.id) as likes_count,
                (SELECT COUNT(*) FROM comments WHERE report_id = r.id) as comments_count
         FROM reports r
         LEFT JOIN users agency ON r.assigned_agency_id = agency.id
         WHERE ${getReportOwnershipClause(isOwner, 'r')}
         ORDER BY r.created_at DESC`,
        [targetId]
      );

      res.json({ reports: reports.rows.map((r) => sanitizeReport(r, req.user.id)) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao buscar denúncias' });
    }
  });

  // Rota para excluir denúncia
  router.delete('/api/reports/:id', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const { id } = req.params;
      const userId = req.user.id;
    
      const reportCheck = await pool.query(
        'SELECT id FROM reports WHERE id = $1 AND COALESCE(author_user_id, user_id) = $2',
        [id, userId]
      );
    
      if (reportCheck.rows.length === 0) {
        return res.status(403).json({ message: 'Você não pode excluir esta denúncia' });
      }
    
      await pool.query('DELETE FROM comments WHERE report_id = $1', [id]);
      await pool.query('DELETE FROM likes WHERE report_id = $1', [id]);
      await pool.query('DELETE FROM reports WHERE id = $1', [id]);
    
      res.json({ success: true, message: 'Denúncia excluída com sucesso' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Erro ao excluir denúncia' });
    }
  });

  // --- ROTA DE ESTATÍSTICAS CORRIGIDA E OTIMIZADA ---
  router.get('/users/:id/stats', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const targetId = parseInt(req.params.id, 10);
      if (Number.isNaN(targetId)) {
        return res.status(400).json({ message: 'ID de usuário inválido.' });
      }

      const isOwner = targetId === req.user.id;
      const query = `
        SELECT
          (SELECT COUNT(*) FROM reports WHERE ${getReportOwnershipClause(isOwner)}) as reports_count,
          (SELECT COUNT(*) FROM likes l JOIN reports r ON l.report_id = r.id WHERE ${getReportOwnershipClause(isOwner, 'r')}) as likes_received,
          (SELECT COUNT(*) FROM comments WHERE user_id = $1) as comments_count
      `;

      const statsResult = await pool.query(query, [targetId]);
      const stats = statsResult.rows[0];

      res.json({
        stats: {
          reportsCount: parseInt(stats.reports_count),
          likesReceived: parseInt(stats.likes_received),
          commentsCount: parseInt(stats.comments_count)
        }
      });
    } catch (error) {
      console.error('Erro ao buscar estatísticas:', error);
      res.status(500).json({ message: 'Erro ao buscar estatísticas' });
    }
  });

  // Rota para buscar conquistas do usuário
  router.get('/users/:id/achievements', requireAuth, async (req, res) => {
    try {
      await reportSchemaReady;
      const targetId = parseInt(req.params.id, 10);
      if (Number.isNaN(targetId)) {
        return res.status(400).json({ message: 'ID de usuário inválido.' });
      }

      const isOwner = targetId === req.user.id;
      const allAchievements = [
        { id: 'first_report', name: 'Iniciante Cívico', description: 'Fez sua primeira denúncia.', icon: 'flag' },
        { id: 'five_reports', name: 'Guardião Atento', description: 'Fez 5 ou mais denúncias.', icon: 'security' },
        { id: 'ten_comments', name: 'Voz da Comunidade', description: 'Fez 10 ou mais comentários.', icon: 'comment' },
        { id: 'case_solved', name: 'Missão Cumprida', description: 'Teve sua primeira denúncia resolvida.', icon: 'check-circle' },
        { id: 'popular_report', name: 'Influente', description: 'Recebeu 10 curtidas em uma denúncia.', icon: 'favorite' },
      ];

      const reportsResult = await pool.query(
        `SELECT status, (SELECT COUNT(*) FROM likes WHERE report_id = r.id) as likes_count
         FROM reports r
         WHERE ${getReportOwnershipClause(isOwner, 'r')}`,
        [targetId]
      );
      const commentsCountResult = await pool.query('SELECT COUNT(*) FROM comments WHERE user_id = $1', [targetId]);
    
      const reports = reportsResult.rows;
      const reportsCount = reports.length;
      const commentsCount = parseInt(commentsCountResult.rows[0].count);

      const earnedAchievements = new Set();

      if (reportsCount >= 1) earnedAchievements.add('first_report');
      if (reportsCount >= 5) earnedAchievements.add('five_reports');
      if (commentsCount >= 10) earnedAchievements.add('ten_comments');
      if (reports.some(r => r.status === 'resolved')) earnedAchievements.add('case_solved');
      if (reports.some(r => r.likes_count >= 10)) earnedAchievements.add('popular_report');

      const finalAchievements = allAchievements.map(ach => ({
        ...ach,
        earned: earnedAchievements.has(ach.id),
      }));

      res.json({ achievements: finalAchievements });

    } catch (error) {
      console.error('Erro ao buscar conquistas:', error);
      res.status(500).json({ message: 'Erro ao buscar conquistas' });
    }
  });

  // Rota para upload

  return { router, reportSchemaReady };
}

module.exports = { createReportsRouter };
