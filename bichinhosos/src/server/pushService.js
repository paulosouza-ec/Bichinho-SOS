const { Expo } = require('expo-server-sdk');

const expo = new Expo();
let ensurePushTablesPromise = null;

/**
 * Garante que as tabelas push_tokens e notifications existam no PostgreSQL.
 */
function ensurePushTables(pool) {
  if (!ensurePushTablesPromise) {
    ensurePushTablesPromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS push_tokens (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token TEXT NOT NULL UNIQUE,
          platform VARCHAR(20),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          report_id INTEGER REFERENCES reports(id) ON DELETE CASCADE,
          type VARCHAR(50) NOT NULL,
          title VARCHAR(255) NOT NULL,
          body TEXT NOT NULL,
          data JSONB,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_push_tokens_user_id ON push_tokens(user_id);
        CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id, created_at DESC);
      `)
      .catch((err) => {
        ensurePushTablesPromise = null;
        throw err;
      });
  }
  return ensurePushTablesPromise;
}

async function registerPushToken(pool, userId, token, platform) {
  await ensurePushTables(pool);

  if (!token || !Expo.isExpoPushToken(token)) {
    const err = new Error('Expo Push Token inválido.');
    err.status = 400;
    throw err;
  }

  await pool.query(
    `INSERT INTO push_tokens (user_id, token, platform, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (token)
     DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = NOW()`,
    [userId, token, platform || null]
  );
}

async function unregisterPushToken(pool, userId, token) {
  await ensurePushTables(pool);
  if (!token) return;
  await pool.query(
    'DELETE FROM push_tokens WHERE user_id = $1 AND token = $2',
    [userId, token]
  );
}

/**
 * Persiste notificações in-app e envia push notifications via Expo Push API.
 */
async function sendPushToUsers(pool, { userIds, reportId = null, type, title, body, data = {} }) {
  const uniqueUserIds = [...new Set((userIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  if (uniqueUserIds.length === 0) return;

  await ensurePushTables(pool);

  const payloadData = { ...data, reportId, type };

  await pool.query(
    `INSERT INTO notifications (user_id, report_id, type, title, body, data)
     SELECT u_id, $2, $3, $4, $5, $6::jsonb
     FROM UNNEST($1::int[]) AS u_id`,
    [uniqueUserIds, reportId, type, title, body, JSON.stringify(payloadData)]
  );

  const tokenResult = await pool.query(
    'SELECT token FROM push_tokens WHERE user_id = ANY($1::int[])',
    [uniqueUserIds]
  );

  const messages = [];
  for (const row of tokenResult.rows) {
    if (Expo.isExpoPushToken(row.token)) {
      messages.push({
        to: row.token,
        sound: 'default',
        title,
        body,
        data: payloadData,
      });
    }
  }

  if (messages.length === 0) return;

  const chunks = expo.chunkPushNotifications(messages);
  const invalidTokens = [];

  for (const chunk of chunks) {
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      tickets.forEach((ticket, index) => {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
          invalidTokens.push(chunk[index].to);
        }
      });
    } catch (err) {
      console.error('[push] Erro ao enviar lote para Expo:', err.message);
    }
  }

  if (invalidTokens.length > 0) {
    await pool.query('DELETE FROM push_tokens WHERE token = ANY($1::text[])', [invalidTokens]);
  }
}

const STATUS_LABELS = {
  in_progress: 'foi assumida por uma agência',
  resolved: 'foi marcada como resolvida',
  invalid: 'foi marcada como inválida',
  pending: 'voltou para pendente',
};

async function notifyAgenciesOfNewReport(pool, report, creatorId) {
  const agencies = await pool.query(
    "SELECT id FROM users WHERE user_type = 'agency' AND id <> $1",
    [creatorId || 0]
  );
  const agencyIds = agencies.rows.map((r) => r.id);
  if (agencyIds.length === 0) return;

  const isHighUrgency = report.urgency === 'high';
  await sendPushToUsers(pool, {
    userIds: agencyIds,
    reportId: report.id,
    type: 'new_report',
    title: isHighUrgency ? 'Denúncia URGENTE registrada' : 'Nova denúncia registrada',
    body: report.title,
    data: {
      category: report.category || null,
      urgency: report.urgency || null,
    },
  });
}

async function notifyReportStatusChange(pool, report, newStatus, agencyName) {
  const recipientUserId = report.author_user_id ?? report.user_id;
  if (!recipientUserId) return;

  const statusText = STATUS_LABELS[newStatus] || `teve o status atualizado para ${newStatus}`;
  const byAgency = agencyName ? ` (${agencyName})` : '';
  const isFinalStatus = newStatus === 'resolved' || newStatus === 'invalid';
  const resolutionNote = typeof report.resolution_note === 'string' ? report.resolution_note.trim() : '';

  let body = `"${report.title}" ${statusText}${byAgency}.`;
  if (isFinalStatus && resolutionNote) {
    body += `\nParecer: ${resolutionNote}`;
  } else if (isFinalStatus && report.resolution_photo_uri) {
    body += '\nFoto de conclusão anexada pela organização.';
  }

  await sendPushToUsers(pool, {
    userIds: [recipientUserId],
    reportId: report.id,
    type: 'report_status',
    title: 'Atualização da sua denúncia',
    body,
    data: {
      status: newStatus,
      resolutionNote: resolutionNote || null,
      resolutionPhotoUri: report.resolution_photo_uri || null,
    },
  });
}

async function notifyNewComment(pool, { report, comment, authorName, actorUserId }) {
  const targets = [];
  const reportOwnerId = report.author_user_id ?? report.user_id;

  if (reportOwnerId && reportOwnerId !== actorUserId) {
    targets.push({
      userId: reportOwnerId,
      type: 'report_comment',
      title: 'Novo comentário na sua denúncia',
      body: `${authorName}: ${comment.content}`,
    });
  }

  if (comment.parent_id) {
    const parentResult = await pool.query(
      'SELECT user_id FROM comments WHERE id = $1',
      [comment.parent_id]
    );
    const parentAuthorId = parentResult.rows[0]?.user_id;
    if (parentAuthorId && parentAuthorId !== actorUserId && parentAuthorId !== reportOwnerId) {
      targets.push({
        userId: parentAuthorId,
        type: 'comment_reply',
        title: 'Nova resposta ao seu comentário',
        body: `${authorName}: ${comment.content}`,
      });
    }
  }

  if (
    report.assigned_agency_id &&
    report.assigned_agency_id !== actorUserId &&
    report.assigned_agency_id !== reportOwnerId
  ) {
    targets.push({
      userId: report.assigned_agency_id,
      type: 'assigned_report_comment',
      title: 'Novo comentário em caso assumido',
      body: `${authorName} comentou em "${report.title}".`,
    });
  }

  for (const target of targets) {
    await sendPushToUsers(pool, {
      userIds: [target.userId],
      reportId: report.id,
      type: target.type,
      title: target.title,
      body: target.body,
      data: { commentId: comment.id },
    });
  }
}

module.exports = {
  ensurePushTables,
  registerPushToken,
  unregisterPushToken,
  sendPushToUsers,
  notifyAgenciesOfNewReport,
  notifyReportStatusChange,
  notifyNewComment,
};
