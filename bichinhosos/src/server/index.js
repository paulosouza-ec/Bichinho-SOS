const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const { Pool } = require('pg');
const bodyParser = require('body-parser');
const cors = require('cors');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { sendResetCodeEmail } = require('./emailService');
const {
  ensureRefreshTokensTable,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  sanitizeUser,
  createAuthMiddlewares,
} = require('./auth');
const {
  ensurePushTables,
  registerPushToken,
  unregisterPushToken,
  notifyAgenciesOfNewReport,
  notifyReportStatusChange,
  notifyNewComment,
} = require('./pushService');

const app = express();
const port = process.env.PORT || 3000;

// Configuração do PostgreSQL
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME || 'bichinhosos',
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT || 5432,
});

const { requireAuth, requireAgency } = createAuthMiddlewares(pool);

// Configuração do Cloudinary
const cloudinary = require('cloudinary').v2;
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Configuração do Multer para memória
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

// Middlewares
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(bodyParser.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Garante tabela de refresh tokens antes de atender requisições que dependam dela
const authSchemaReady = ensureRefreshTokensTable(pool).catch((err) => {
  console.error('Erro ao garantir tabela refresh_tokens:', err.message);
});
const pushSchemaReady = ensurePushTables(pool).catch((err) => {
  console.error('Erro ao garantir tabelas de notificação:', err.message);
});

const VALID_CATEGORIES = new Set(['injured', 'abuse', 'abandoned', 'puppies_at_risk']);
const VALID_URGENCIES = new Set(['high', 'medium', 'low']);

async function ensureReportClassificationColumns(dbPool) {
  await dbPool.query(`
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS category VARCHAR(50) NOT NULL DEFAULT 'abandoned';
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS urgency VARCHAR(20) NOT NULL DEFAULT 'medium';
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution_note TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution_photo_uri TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_reports_author_user_id ON reports(author_user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_coordinates ON reports(latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category);
    CREATE INDEX IF NOT EXISTS idx_reports_urgency ON reports(urgency);
    UPDATE reports SET author_user_id = user_id WHERE author_user_id IS NULL AND user_id IS NOT NULL;
  `);
}

function parseOptionalCoordinates(rawLat, rawLng) {
  const hasLat = rawLat !== undefined && rawLat !== null && rawLat !== '';
  const hasLng = rawLng !== undefined && rawLng !== null && rawLng !== '';

  if (!hasLat && !hasLng) {
    return { provided: false, latitude: null, longitude: null };
  }
  if (!hasLat || !hasLng) {
    return { error: 'Informe latitude e longitude juntas.' };
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { error: 'Coordenadas geográficas inválidas.' };
  }

  return { provided: true, latitude: lat, longitude: lng };
}

function sanitizeReport(report, viewerUserId = null) {
  if (!report) return null;
  const { author_user_id, ...publicReport } = report;
  const ownerId = author_user_id ?? publicReport.user_id ?? null;
  const isOwner = Boolean(
    viewerUserId && ownerId && Number(ownerId) === Number(viewerUserId)
  );

  if (publicReport.is_anonymous) {
    return {
      ...publicReport,
      user_id: null,
      user_name: null,
      user_avatar: null,
      is_owner: isOwner,
    };
  }

  return {
    ...publicReport,
    is_owner: isOwner,
  };
}

function getReportOwnershipClause(isOwner, alias = '', paramIndex = 1) {
  const prefix = alias ? `${alias}.` : '';
  return isOwner
    ? `COALESCE(${prefix}author_user_id, ${prefix}user_id) = $${paramIndex}`
    : `${prefix}user_id = $${paramIndex} AND ${prefix}is_anonymous = false`;
}

const reportSchemaReady = ensureReportClassificationColumns(pool).catch((err) => {
  console.error('Erro ao garantir colunas de categoria e urgência:', err.message);
});

// Rota de Registro com HASH DE SENHA e emissão de tokens JWT
app.post('/auth/register', async (req, res) => {
  try {
    await authSchemaReady;
    const { user_type, email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'E-mail e senha são obrigatórios.' });
    }

    const emailCheck = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (emailCheck.rows.length > 0) return res.status(400).json({ message: 'Email já cadastrado' });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    if (user_type === 'agency') {
      const { organization_name, cnpj, address, phone, profile_pic } = req.body;
      const cnpjCheck = await pool.query('SELECT id FROM users WHERE cnpj = $1', [cnpj]);
      if (cnpjCheck.rows.length > 0) return res.status(400).json({ message: 'CNPJ já cadastrado' });
      
      const newUser = await pool.query(
        `INSERT INTO users (name, email, password, phone, profile_pic, user_type, organization_name, cnpj, address) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, name, email, profile_pic, user_type, organization_name`,
        [organization_name, email, hashedPassword, phone, profile_pic || null, 'agency', organization_name, cnpj, address]
      );
      const user = newUser.rows[0];
      const tokens = await issueTokenPair(pool, user);
      return res.status(201).json({ user, ...tokens });

    } else {
      const { name, phone, nickname, profile_pic } = req.body;
      const nicknameCheck = await pool.query('SELECT id FROM users WHERE nickname ILIKE $1', [nickname]);
      if (nicknameCheck.rows.length > 0) return res.status(400).json({ message: 'Apelido já em uso' });

      const newUser = await pool.query(
        `INSERT INTO users (name, email, password, phone, nickname, profile_pic, user_type) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, email, nickname, profile_pic, user_type`,
        [name, email, hashedPassword, phone, nickname, profile_pic || null, 'common']
      );
      const user = newUser.rows[0];
      const tokens = await issueTokenPair(pool, user);
      return res.status(201).json({ user, ...tokens });
    }
  } catch (error) {
    console.error('Erro no registro:', error);
    res.status(500).json({ message: 'Erro ao registrar usuário' });
  }
});

// Rota de Login com HASH DE SENHA e JWT (Access + Refresh Token)
app.post('/auth/login', async (req, res) => {
  try {
    await authSchemaReady;
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'E-mail e senha são obrigatórios.' });
    }

    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Credenciais inválidas' });
    }
    const user = result.rows[0];

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Credenciais inválidas' });
    }

    const safeUser = sanitizeUser(user);
    const tokens = await issueTokenPair(pool, safeUser);
    res.json({ user: safeUser, ...tokens });
  } catch (error) {
    console.error('Erro no login:', error);
    res.status(500).json({ message: 'Erro ao fazer login' });
  }
});

// Rota para renovar Access Token via Refresh Token (com rotação)
app.post('/auth/refresh', async (req, res) => {
  try {
    await authSchemaReady;
    const { refreshToken } = req.body;
    const result = await rotateRefreshToken(pool, refreshToken);
    res.json(result);
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Erro ao renovar token:', error);
    res.status(500).json({ message: 'Erro ao renovar sessão.' });
  }
});

// Rota de Logout (revoga refresh token)
app.post('/auth/logout', async (req, res) => {
  try {
    await authSchemaReady;
    const { refreshToken } = req.body || {};
    await revokeRefreshToken(pool, refreshToken);
    res.json({ message: 'Logout realizado com sucesso.' });
  } catch (error) {
    console.error('Erro no logout:', error);
    res.status(500).json({ message: 'Erro ao realizar logout.' });
  }
});

// Rota para obter o usuário autenticado atual
app.get('/auth/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, nickname, profile_pic, bio, user_type, organization_name, cnpj, address
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Usuário não encontrado.' });
    }
    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Erro em /auth/me:', error);
    res.status(500).json({ message: 'Erro ao buscar dados da sessão.' });
  }
});

// ROTA PARA SOLICITAR REDEFINIÇÃO DE SENHA
app.post('/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    const userResult = await pool.query('SELECT id FROM users WHERE email = $1', [email]);

    if (userResult.rows.length > 0) {
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const expires = new Date(Date.now() + 10 * 60 * 1000);

      await pool.query(
        'UPDATE users SET reset_password_code = $1, reset_password_expires = $2 WHERE email = $3',
        [code, expires, email]
      );
      await sendResetCodeEmail(email, code);
    }
    
    res.status(200).json({ message: 'Se um e-mail cadastrado for encontrado, um código de redefinição será enviado.' });
  } catch (error) {
    console.error('Erro em forgot-password:', error);
    res.status(500).json({ message: 'Ocorreu um erro no servidor.' });
  }
});

// ROTA PARA VERIFICAR O CÓDIGO DE REDEFINIÇÃO
app.post('/auth/verify-reset-code', async (req, res) => {
  try {
    const { email, code } = req.body;
    const userResult = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND reset_password_code = $2 AND reset_password_expires > NOW()',
      [email, code]
    );

    if (userResult.rows.length === 0) {
      return res.status(400).json({ message: 'Código inválido ou expirado.' });
    }

    res.status(200).json({ valid: true });
  } catch (error) {
    console.error('Erro em verify-reset-code:', error);
    res.status(500).json({ message: 'Ocorreu um erro no servidor.' });
  }
});

// ROTA PARA REDEFINIR A SENHA
app.post('/auth/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    const userResult = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND reset_password_code = $2 AND reset_password_expires > NOW()',
      [email, code]
    );

    if (userResult.rows.length === 0) {
      return res.status(400).json({ message: 'Código inválido ou expirado.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await pool.query(
      'UPDATE users SET password = $1, reset_password_code = NULL, reset_password_expires = NULL WHERE email = $2',
      [hashedPassword, email]
    );
    await revokeAllUserRefreshTokens(pool, userResult.rows[0].id);

    res.status(200).json({ message: 'Senha redefinida com sucesso!' });
  } catch (error) {
    console.error('Erro em reset-password:', error);
    res.status(500).json({ message: 'Ocorreu um erro no servidor.' });
  }
});

// Rota para buscar denúncias
app.get('/api/reports', requireAuth, async (req, res) => {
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
app.get('/api/reports/popular', requireAuth, async (req, res) => {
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

app.get('/api/reports/stats/agency', requireAuth, requireAgency, async (req, res) => {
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

app.get('/api/reports/:reportId/agency-notes', requireAuth, requireAgency, async (req, res) => {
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

app.post('/api/reports/:reportId/agency-notes', requireAuth, requireAgency, async (req, res) => {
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
app.post('/api/reports', requireAuth, async (req, res) => {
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


app.put('/api/reports/:id/status', requireAuth, requireAgency, async (req, res) => {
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

    switch (status) {
      case 'in_progress': // Assumir o caso
        if (currentStatus !== 'pending') {
          return res.status(400).json({ message: 'Este caso não está pendente para ser assumido.' });
        }
        await pool.query(
          'UPDATE reports SET status = $1, assigned_agency_id = $2, updated_at = NOW() WHERE id = $3',
          ['in_progress', agencyId, id]
        );
        break;

      case 'pending': // Desistir do caso
        if (currentStatus !== 'in_progress' || currentAgency !== agencyId) {
          return res.status(403).json({ message: 'Você não pode desistir de um caso que não é seu.' });
        }
        await pool.query(
          'UPDATE reports SET status = $1, assigned_agency_id = NULL, updated_at = NOW() WHERE id = $2',
          ['pending', id]
        );
        break;

      case 'resolved':
      case 'invalid': {
        if (currentStatus !== 'in_progress' || currentAgency !== agencyId) {
          return res.status(403).json({ message: 'Você não pode resolver um caso que não é seu.' });
        }
        const trimmedNote = typeof resolution_note === 'string' ? resolution_note.trim() : '';
        const trimmedPhoto =
          typeof resolution_photo_uri === 'string' && resolution_photo_uri.trim()
            ? resolution_photo_uri.trim()
            : null;

        if (!trimmedNote && !trimmedPhoto) {
          return res.status(400).json({
            message: 'Informe uma nota ou foto de conclusão pública para finalizar o caso.',
          });
        }

        await pool.query(
          `UPDATE reports
           SET status = $1,
               resolution_note = $2,
               resolution_photo_uri = $3,
               resolved_at = NOW(),
               updated_at = NOW()
           WHERE id = $4`,
          [status, trimmedNote || null, trimmedPhoto, id]
        );
        break;
      }

      default:
        return res.status(400).json({ message: 'Status inválido fornecido.' });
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
app.put('/api/reports/:id', requireAuth, async (req, res) => {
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

app.get('/api/reports/:id', requireAuth, async (req, res) => {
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
app.post('/api/reports/:id/like', requireAuth, async (req, res) => {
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
app.post('/api/reports/:id/comments', requireAuth, async (req, res) => {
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
app.get('/api/reports/:id/comments', requireAuth, async (req, res) => {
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
app.get('/api/reports/:id/likes/check', requireAuth, async (req, res) => {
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
app.get('/api/reports/:id/likes/count', requireAuth, async (req, res) => {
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
app.post('/auth/check-nickname', async (req, res) => {
  try {
    const { nickname } = req.body;
    
    if (!nickname || nickname.length < 3) {
      return res.json({ available: false, message: 'Apelido muito curto' });
    }

    const result = await pool.query(
      'SELECT id FROM users WHERE nickname ILIKE $1', 
      [nickname]
    );
    
    res.json({ 
      available: result.rows.length === 0,
      valid: nickname.length >= 3
    });
  } catch (error) {
    console.error('Erro ao verificar apelido:', error);
    res.status(500).json({ message: 'Erro no servidor' });
  }
});

// Rota de edição de comentário
app.put('/api/reports/:reportId/comments/:commentId', requireAuth, async (req, res) => {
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
app.delete('/api/reports/:reportId/comments/:commentId', requireAuth, async (req, res) => {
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
app.get('/users/:id/profile', requireAuth, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (Number.isNaN(targetId)) {
      return res.status(400).json({ message: 'ID de usuário inválido.' });
    }

    const isOwner = targetId === req.user.id;
    const columns = isOwner
      ? 'id, name, email, phone, nickname, profile_pic, bio, user_type, organization_name'
      : 'id, name, nickname, profile_pic, bio, user_type, organization_name';

    const user = await pool.query(
      `SELECT ${columns} FROM users WHERE id = $1`,
      [targetId]
    );
    
    if (user.rows.length === 0) {
      return res.status(404).json({ message: 'Usuário não encontrado' });
    }
    
    res.json({ user: user.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Erro ao buscar perfil' });
  }
});

// Rota para atualizar perfil
app.put('/users/:id/profile', requireAuth, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (Number.isNaN(targetId)) {
      return res.status(400).json({ message: 'ID de usuário inválido.' });
    }
    if (targetId !== req.user.id) {
      return res.status(403).json({ message: 'Você não tem permissão para editar este perfil.' });
    }

    const fields = req.body;

    const allowedUpdates = ['bio', 'profile_pic', 'name', 'nickname', 'phone'];
    const updates = {};
    for (const key in fields) {
      if (allowedUpdates.includes(key) && fields[key] !== undefined) {
        updates[key] = fields[key];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'Nenhum campo válido para atualização foi fornecido.' });
    }

    const setClause = Object.keys(updates)
      .map((key, index) => `"${key}" = $${index + 1}`)
      .join(', ');
    const values = Object.values(updates);
    
    const query = `UPDATE users SET ${setClause} WHERE id = $${values.length + 1} RETURNING id, name, email, phone, nickname, profile_pic, bio, user_type`;
    values.push(targetId);

    const updatedUser = await pool.query(query, values);
    
    if (updatedUser.rows.length === 0) {
      return res.status(404).json({ message: 'Usuário não encontrado.' });
    }

    res.json({ user: updatedUser.rows[0] });
  } catch (error) {
    console.error('Erro ao atualizar perfil:', error);
    if (error.code === '23505' && error.constraint === 'users_nickname_key') {
      return res.status(400).json({ message: 'Este apelido já está em uso.' });
    }
    res.status(500).json({ message: 'Erro ao atualizar perfil' });
  }
});

// rota alterar senha

app.post('/users/:id/change-password', requireAuth, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (Number.isNaN(targetId)) {
      return res.status(400).json({ message: 'ID de usuário inválido.' });
    }
    if (targetId !== req.user.id) {
      return res.status(403).json({ message: 'Você não tem permissão para alterar a senha de outro usuário.' });
    }

    const { currentPassword, newPassword } = req.body;

    // 1. Buscar o usuário e sua senha atual
    const userResult = await pool.query('SELECT id, email, user_type, password FROM users WHERE id = $1', [targetId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: 'Usuário não encontrado.' });
    }
    
    // 2. Verificar se a senha atual fornecida corresponde à do banco de dados
    const user = userResult.rows[0];
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'A senha atual está incorreta.' });
    }

    // 3. Criptografar e atualizar a nova senha
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await pool.query(
      'UPDATE users SET password = $1 WHERE id = $2',
      [hashedPassword, targetId]
    );

    // Revoga sessões antigas e emite novo par para a sessão atual
    await revokeAllUserRefreshTokens(pool, targetId);
    const tokens = await issueTokenPair(pool, user);

    res.status(200).json({ message: 'Senha alterada com sucesso!', ...tokens });

  } catch (error) {
    console.error('Erro ao alterar senha:', error);
    res.status(500).json({ message: 'Erro interno ao tentar alterar a senha.' });
  }
});

// Rota para obter denúncias do usuário
app.get('/users/:id/reports', requireAuth, async (req, res) => {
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
app.delete('/api/reports/:id', requireAuth, async (req, res) => {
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
app.get('/users/:id/stats', requireAuth, async (req, res) => {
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
app.get('/users/:id/achievements', requireAuth, async (req, res) => {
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
app.post('/api/upload', requireAuth, upload.single('media'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Nenhum arquivo enviado.' });
  }

  const uploadStream = (buffer, options) => {
    return new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(options, (error, result) => {
        if (result) {
          resolve(result);
        } else {
          reject(error);
        }
      }).end(buffer);
    });
  };

  const options = {
    folder: 'bichinho-sos',
    resource_type: 'auto',
  };

  uploadStream(req.file.buffer, options)
    .then(result => {
      res.status(200).json({
        media_url: result.secure_url,
        media_type: result.resource_type,
      });
    })
    .catch(err => {
      console.error('Erro no upload para o Cloudinary:', err);
      res.status(500).json({ message: 'Erro ao enviar mídia.' });
    });
});


// --- ROTAS DE PUSH TOKENS E NOTIFICAÇÕES ---
app.post('/users/push-token', requireAuth, async (req, res) => {
  try {
    await pushSchemaReady;
    const { token, platform } = req.body;
    await registerPushToken(pool, req.user.id, token, platform);
    res.status(200).json({ message: 'Push token registrado com sucesso.' });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Erro ao registrar push token:', error);
    res.status(500).json({ message: 'Erro ao registrar push token.' });
  }
});

app.delete('/users/push-token', requireAuth, async (req, res) => {
  try {
    await pushSchemaReady;
    const { token } = req.body || {};
    await unregisterPushToken(pool, req.user.id, token);
    res.status(200).json({ message: 'Push token removido com sucesso.' });
  } catch (error) {
    console.error('Erro ao remover push token:', error);
    res.status(500).json({ message: 'Erro ao remover push token.' });
  }
});

app.get('/notifications', requireAuth, async (req, res) => {
  try {
    await pushSchemaReady;
    const [listResult, unreadResult] = await Promise.all([
      pool.query(
        `SELECT id, report_id, type, title, body, data, read_at, created_at
         FROM notifications
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [req.user.id]
      ),
      pool.query(
        'SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL',
        [req.user.id]
      ),
    ]);

    res.json({
      notifications: listResult.rows,
      unreadCount: parseInt(unreadResult.rows[0].count, 10),
    });
  } catch (error) {
    console.error('Erro ao buscar notificações:', error);
    res.status(500).json({ message: 'Erro ao buscar notificações.' });
  }
});

app.patch('/notifications/read-all', requireAuth, async (req, res) => {
  try {
    await pushSchemaReady;
    await pool.query(
      'UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Erro ao marcar todas notificações como lidas:', error);
    res.status(500).json({ message: 'Erro ao atualizar notificações.' });
  }
});

app.patch('/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    await pushSchemaReady;
    const notificationId = parseInt(req.params.id, 10);
    if (Number.isNaN(notificationId)) {
      return res.status(400).json({ message: 'ID de notificação inválido.' });
    }
    const result = await pool.query(
      'UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 AND user_id = $2 RETURNING *',
      [notificationId, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Notificação não encontrada.' });
    }
    res.json({ notification: result.rows[0] });
  } catch (error) {
    console.error('Erro ao marcar notificação como lida:', error);
    res.status(500).json({ message: 'Erro ao atualizar notificação.' });
  }
});

// Inicia o servidor
if (require.main === module) {
  Promise.all([authSchemaReady, pushSchemaReady, reportSchemaReady]).then(() => {
    app.listen(port, () => {
      console.log(`Servidor rodando na porta ${port}`);
    });
  });
}

module.exports = { app, pool, sanitizeReport };