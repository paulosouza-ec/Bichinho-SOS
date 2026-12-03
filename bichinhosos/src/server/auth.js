const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_TOKEN_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

let warnedDefaultSecrets = false;

function getAccessSecret() {
  if (!process.env.JWT_ACCESS_SECRET && !warnedDefaultSecrets) {
    warnedDefaultSecrets = true;
    console.warn('[auth] JWT_ACCESS_SECRET não definido no .env; usando chave padrão de desenvolvimento.');
  }
  return process.env.JWT_ACCESS_SECRET || 'bichinhosos-dev-access-secret-change-in-prod';
}

function getRefreshSecret() {
  if (!process.env.JWT_REFRESH_SECRET && !warnedDefaultSecrets) {
    warnedDefaultSecrets = true;
    console.warn('[auth] JWT_REFRESH_SECRET não definido no .env; usando chave padrão de desenvolvimento.');
  }
  return process.env.JWT_REFRESH_SECRET || 'bichinhosos-dev-refresh-secret-change-in-prod';
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function sanitizeUser(user) {
  if (!user) return null;
  const {
    password,
    reset_password_code,
    reset_password_expires,
    ...safeUser
  } = user;
  return safeUser;
}

let ensureTablePromise = null;

/**
 * Garante que a tabela refresh_tokens exista mesmo sem reexecutar db:init.
 */
function ensureRefreshTokensTable(pool) {
  if (!ensureTablePromise) {
    ensureTablePromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS refresh_tokens (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash VARCHAR(128) NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
      `)
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  return ensureTablePromise;
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      user_type: user.user_type,
      email: user.email,
      type: 'access',
    },
    getAccessSecret(),
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      user_type: user.user_type,
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    getRefreshSecret(),
    { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
  );
}

/**
 * Gera um par Access + Refresh Token e persiste o hash do refresh token no banco.
 */
async function issueTokenPair(queryable, user) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const decoded = jwt.decode(refreshToken);
  const expiresAt = new Date(decoded.exp * 1000);

  await queryable.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, hashToken(refreshToken), expiresAt]
  );

  return { accessToken, refreshToken };
}

/**
 * Valida e rotaciona um refresh token dentro de transação (detectando reuso).
 */
async function rotateRefreshToken(pool, refreshToken) {
  if (!refreshToken || typeof refreshToken !== 'string') {
    const err = new Error('Refresh token não fornecido.');
    err.status = 401;
    throw err;
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, getRefreshSecret());
  } catch (jwtErr) {
    const err = new Error('Refresh token inválido ou expirado.');
    err.status = 401;
    throw err;
  }

  if (!decoded || decoded.type !== 'refresh' || !decoded.sub) {
    const err = new Error('Refresh token inválido.');
    err.status = 401;
    throw err;
  }

  const tokenHash = hashToken(refreshToken);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenResult = await client.query(
      `SELECT id, user_id, expires_at, revoked_at
       FROM refresh_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Refresh token não encontrado.');
      err.status = 401;
      throw err;
    }

    const storedToken = tokenResult.rows[0];

    if (storedToken.revoked_at) {
      // Detecção de reuso: revoga todos os tokens ativos do usuário
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [storedToken.user_id]
      );
      await client.query('COMMIT');
      const err = new Error('Refresh token já foi utilizado ou revogado.');
      err.status = 401;
      throw err;
    }

    if (new Date(storedToken.expires_at) <= new Date()) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
        [storedToken.id]
      );
      await client.query('COMMIT');
      const err = new Error('Refresh token expirado.');
      err.status = 401;
      throw err;
    }

    await client.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
      [storedToken.id]
    );

    const userResult = await client.query(
      `SELECT id, name, email, phone, nickname, profile_pic, bio, user_type, organization_name, cnpj, address
       FROM users
       WHERE id = $1`,
      [storedToken.user_id]
    );

    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Usuário não encontrado.');
      err.status = 401;
      throw err;
    }

    const user = userResult.rows[0];
    const tokens = await issueTokenPair(client, user);

    await client.query('COMMIT');
    return { user, ...tokens };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignora erro de rollback se transação já finalizada
    }
    throw error;
  } finally {
    client.release();
  }
}

async function revokeRefreshToken(pool, refreshToken) {
  if (!refreshToken || typeof refreshToken !== 'string') return;
  await pool.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL',
    [hashToken(refreshToken)]
  );
}

async function revokeAllUserRefreshTokens(pool, userId) {
  await pool.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId]
  );
}

function createAuthMiddlewares(pool) {
  async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token de autenticação não fornecido.' });
      }

      const token = authHeader.slice(7).trim();
      if (!token) {
        return res.status(401).json({ message: 'Token de autenticação não fornecido.' });
      }

      let decoded;
      try {
        decoded = jwt.verify(token, getAccessSecret());
      } catch (jwtError) {
        if (jwtError.name === 'TokenExpiredError') {
          return res.status(401).json({ message: 'Token expirado.', code: 'TOKEN_EXPIRED' });
        }
        return res.status(401).json({ message: 'Token inválido.' });
      }

      if (!decoded || decoded.type !== 'access' || !decoded.sub) {
        return res.status(401).json({ message: 'Token inválido.' });
      }

      const userResult = await pool.query(
        'SELECT id, name, email, user_type FROM users WHERE id = $1',
        [decoded.sub]
      );

      if (userResult.rows.length === 0) {
        return res.status(401).json({ message: 'Usuário da sessão não encontrado.' });
      }

      req.user = userResult.rows[0];
      next();
    } catch (error) {
      console.error('Erro no middleware requireAuth:', error);
      res.status(500).json({ message: 'Erro interno na validação da sessão.' });
    }
  }

  function requireAgency(req, res, next) {
    if (!req.user || req.user.user_type !== 'agency') {
      return res.status(403).json({ message: 'Acesso negado. Ação permitida apenas para agências.' });
    }
    next();
  }

  return { requireAuth, requireAgency };
}

module.exports = {
  ensureRefreshTokensTable,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  sanitizeUser,
  createAuthMiddlewares,
};
