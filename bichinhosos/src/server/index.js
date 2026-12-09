const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const { Pool } = require('pg');
const bodyParser = require('body-parser');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const openApiSpec = require('./openapi.json');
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
} = require('./pushService');

const app = express();
const port = process.env.PORT || 3000;
const { createReportsRouter } = require('./modules/reports/reports.routes');
const { sanitizeReport } = require('./modules/reports/reports.helpers');

// Configuração do PostgreSQL
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME || 'bichinhosos',
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT || 5432,
});

const { requireAuth, requireAgency } = createAuthMiddlewares(pool);
const { router: reportsRouter, reportSchemaReady } = createReportsRouter({
  pool,
  requireAuth,
  requireAgency,
});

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
app.get('/api-docs.json', (req, res) => res.json(openApiSpec));
app.get(/^\/api-docs$/, (req, res) => res.redirect('/api-docs/'));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
app.use(reportsRouter);

// Garante tabela de refresh tokens antes de atender requisições que dependam dela
const authSchemaReady = ensureRefreshTokensTable(pool).catch((err) => {
  console.error('Erro ao garantir tabela refresh_tokens:', err.message);
});
const pushSchemaReady = ensurePushTables(pool).catch((err) => {
  console.error('Erro ao garantir tabelas de notificação:', err.message);
});
const serverReady = Promise.all([authSchemaReady, pushSchemaReady, reportSchemaReady]);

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
  serverReady.then(() => {
    app.listen(port, () => {
      console.log(`Servidor rodando na porta ${port}`);
    });
  });
}

module.exports = { app, pool, sanitizeReport, ready: serverReady };