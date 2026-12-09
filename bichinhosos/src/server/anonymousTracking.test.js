const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const { app, pool, sanitizeReport } = require('./index');
const { notifyReportStatusChange, notifyNewComment } = require('./pushService');

const ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'bichinhosos-dev-access-secret-change-in-prod';

function makeToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      user_type: user.user_type,
      email: user.email,
      type: 'access',
    },
    ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}

test('sanitizeReport strips author_user_id and hides identity when is_anonymous = true', () => {
  const row = {
    id: 10,
    user_id: 99, // even if mistakenly populated, must be masked when anonymous
    author_user_id: 7,
    user_name: 'Maria Silva',
    user_avatar: 'https://example.com/avatar.png',
    is_anonymous: true,
    title: 'Caso anônimo',
  };

  const forOwner = sanitizeReport(row, 7);
  assert.equal('author_user_id' in forOwner, false);
  assert.equal(forOwner.user_id, null);
  assert.equal(forOwner.user_name, null);
  assert.equal(forOwner.user_avatar, null);
  assert.equal(forOwner.is_owner, true);

  const forThirdParty = sanitizeReport(row, 8);
  assert.equal('author_user_id' in forThirdParty, false);
  assert.equal(forThirdParty.user_id, null);
  assert.equal(forThirdParty.user_name, null);
  assert.equal(forThirdParty.user_avatar, null);
  assert.equal(forThirdParty.is_owner, false);
});

test('sanitizeReport preserves public author fields when is_anonymous = false', () => {
  const row = {
    id: 11,
    user_id: 7,
    author_user_id: 7,
    user_name: 'Maria Silva',
    user_avatar: 'https://example.com/avatar.png',
    is_anonymous: false,
    title: 'Caso identificado',
  };

  const result = sanitizeReport(row, 8);
  assert.equal('author_user_id' in result, false);
  assert.equal(result.user_id, 7);
  assert.equal(result.user_name, 'Maria Silva');
  assert.equal(result.user_avatar, 'https://example.com/avatar.png');
  assert.equal(result.is_owner, false);
});

test('pushService notifies anonymous author via author_user_id on status change and comment', async () => {
  const insertedNotifications = [];
  const mockPool = {
    query: async (sql, params = []) => {
      if (sql.includes('CREATE TABLE IF NOT EXISTS')) return { rows: [] };
      if (sql.includes('INSERT INTO notifications')) {
        insertedNotifications.push({ sql, params });
        return { rows: [] };
      }
      if (sql.includes('SELECT token FROM push_tokens')) {
        return { rows: [] };
      }
      return { rows: [] };
    },
  };

  const anonymousReport = {
    id: 42,
    user_id: null,
    author_user_id: 7,
    assigned_agency_id: 3,
    is_anonymous: true,
    title: 'Suspeita de maus-tratos',
    resolution_note: 'Animal resgatado.',
    resolution_photo_uri: null,
  };

  await notifyReportStatusChange(mockPool, anonymousReport, 'resolved', 'ONG Patas');
  await notifyNewComment(mockPool, {
    report: anonymousReport,
    comment: { id: 100, content: 'Estou indo ajudar', parent_id: null },
    authorName: 'João',
    actorUserId: 8,
  });

  assert.equal(insertedNotifications.length, 3);
  assert.deepEqual(insertedNotifications[0].params[0], [7]);
  assert.equal(insertedNotifications[0].params[2], 'report_status');
  assert.deepEqual(insertedNotifications[1].params[0], [7]);
  assert.equal(insertedNotifications[1].params[2], 'report_comment');
  assert.deepEqual(insertedNotifications[2].params[0], [3]);
  assert.equal(insertedNotifications[2].params[2], 'assigned_report_comment');
});

test('Express API preserves anonymity for third parties while enabling owner tracking & notifications', async () => {
  const users = new Map([
    [1, { id: 1, name: 'Maria', email: 'maria@test.com', user_type: 'common', profile_pic: 'maria.jpg' }],
    [2, { id: 2, name: 'João', email: 'joao@test.com', user_type: 'common', profile_pic: 'joao.jpg' }],
    [3, { id: 3, name: 'ONG Patas', email: 'ong@test.com', user_type: 'agency', profile_pic: 'ong.jpg' }],
    [4, { id: 4, name: 'ONG Amiga', email: 'amiga@test.com', user_type: 'agency', profile_pic: 'amiga.jpg' }],
  ]);
  const reports = [];
  const notifications = [];
  let nextReportId = 1;

  const originalQuery = pool.query.bind(pool);
  pool.query = async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (
      normalized.startsWith('ALTER TABLE reports') ||
      normalized.startsWith('CREATE TABLE IF NOT EXISTS')
    ) {
      return { rows: [] };
    }

    if (normalized.startsWith('SELECT id, name, email, user_type FROM users WHERE id = $1')) {
      const user = users.get(Number(params[0]));
      return { rows: user ? [user] : [] };
    }

    if (normalized.startsWith("SELECT id FROM users WHERE user_type = 'agency'")) {
      return { rows: [{ id: 3 }] };
    }

    if (normalized.startsWith('INSERT INTO notifications')) {
      const [userIds, reportId, type, title, body] = params;
      for (const uid of userIds) {
        notifications.push({ user_id: uid, report_id: reportId, type, title, body });
      }
      return { rows: [] };
    }

    if (normalized.startsWith('SELECT token FROM push_tokens')) {
      return { rows: [] };
    }

    if (normalized.startsWith('INSERT INTO reports')) {
      const [
        user_id,
        author_user_id,
        title,
        description,
        location,
        latitude,
        longitude,
        is_anonymous,
        photo_uri,
        media_type,
        category,
        urgency,
      ] = params;
      const newReport = {
        id: nextReportId++,
        user_id,
        author_user_id,
        assigned_agency_id: null,
        title,
        description,
        location,
        latitude,
        longitude,
        is_anonymous,
        photo_uri,
        media_type,
        category,
        urgency,
        status: 'pending',
        resolution_note: null,
        resolution_photo_uri: null,
        resolved_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      reports.push(newReport);
      return { rows: [{ ...newReport }] };
    }

    if (normalized.startsWith('SELECT * FROM reports WHERE id = $1')) {
      const found = reports.find((r) => r.id === Number(params[0]));
      return { rows: found ? [{ ...found }] : [] };
    }

    if (normalized.startsWith('SELECT user_id, author_user_id, created_at FROM reports WHERE id = $1')) {
      const found = reports.find((r) => r.id === Number(params[0]));
      return { rows: found ? [{ ...found }] : [] };
    }

    if (normalized.startsWith('UPDATE reports SET status = $1, assigned_agency_id = $2')) {
      const [status, agencyId, id] = params;
      const found = reports.find((r) => r.id === Number(id));
      if (found) {
        found.status = status;
        found.assigned_agency_id = agencyId;
      }
      return { rows: [] };
    }

    if (normalized.startsWith('UPDATE reports SET title = $1')) {
      const [title, description, location, shouldUpdateCoords, latitude, longitude, category, urgency, id] = params;
      const found = reports.find((r) => r.id === Number(id));
      if (found) {
        found.title = title;
        found.description = description;
        found.location = location;
        if (shouldUpdateCoords) {
          found.latitude = latitude;
          found.longitude = longitude;
        }
        if (category) found.category = category;
        if (urgency) found.urgency = urgency;
      }
      return { rows: found ? [{ ...found }] : [] };
    }

    if (normalized.includes('FROM reports r') && normalized.includes('WHERE r.id = $1')) {
      const found = reports.find((r) => r.id === Number(params[0]));
      if (!found) return { rows: [] };
      const u = found.user_id ? users.get(found.user_id) : null;
      const agency = found.assigned_agency_id ? users.get(found.assigned_agency_id) : null;
      return {
        rows: [
          {
            ...found,
            user_name: u ? u.name : null,
            user_avatar: u ? u.profile_pic : null,
            agency_name: agency ? agency.name : null,
            likes_count: '0',
            comments_count: '0',
          },
        ],
      };
    }

    if (normalized.includes('FROM reports r') && normalized.includes('COALESCE(r.author_user_id, r.user_id) = $1')) {
      const targetId = Number(params[0]);
      const matched = reports
        .filter((r) => (r.author_user_id ?? r.user_id) === targetId)
        .map((r) => {
          const u = r.user_id ? users.get(r.user_id) : null;
          const agency = r.assigned_agency_id ? users.get(r.assigned_agency_id) : null;
          return {
            ...r,
            user_name: u ? u.name : null,
            user_avatar: u ? u.profile_pic : null,
            agency_name: agency ? agency.name : null,
            likes_count: '0',
            comments_count: '0',
          };
        });
      return { rows: matched };
    }

    if (normalized.includes('FROM reports r') && normalized.includes('r.user_id = $1 AND r.is_anonymous = false')) {
      const targetId = Number(params[0]);
      const matched = reports
        .filter((r) => r.user_id === targetId && r.is_anonymous === false)
        .map((r) => {
          const u = r.user_id ? users.get(r.user_id) : null;
          const agency = r.assigned_agency_id ? users.get(r.assigned_agency_id) : null;
          return {
            ...r,
            user_name: u ? u.name : null,
            user_avatar: u ? u.profile_pic : null,
            agency_name: agency ? agency.name : null,
            likes_count: '0',
            comments_count: '0',
          };
        });
      return { rows: matched };
    }

    if (normalized.startsWith('SELECT id FROM reports WHERE id = $1 AND COALESCE(author_user_id, user_id) = $2')) {
      const [id, uid] = params;
      const found = reports.find((r) => r.id === Number(id) && (r.author_user_id ?? r.user_id) === Number(uid));
      return { rows: found ? [{ id: found.id }] : [] };
    }

    if (normalized.startsWith('DELETE FROM comments WHERE report_id') || normalized.startsWith('DELETE FROM likes WHERE report_id')) {
      return { rows: [] };
    }

    if (normalized.startsWith('DELETE FROM reports WHERE id = $1')) {
      const idx = reports.findIndex((r) => r.id === Number(params[0]));
      if (idx >= 0) reports.splice(idx, 1);
      return { rows: [] };
    }

    if (normalized.includes('FROM reports r') && normalized.includes("WHERE r.status != 'resolved'")) {
      const matched = reports
        .filter((r) => r.status !== 'resolved')
        .map((r) => {
          const u = r.user_id ? users.get(r.user_id) : null;
          return {
            ...r,
            user_name: u ? u.name : null,
            likes_count: '0',
            comments_count: '0',
          };
        });
      return { rows: matched };
    }

    if (normalized.startsWith('INSERT INTO comments')) {
      const [report_id, user_id, content, parent_id] = params;
      return {
        rows: [
          {
            id: 55,
            report_id: Number(report_id),
            user_id: Number(user_id),
            content,
            parent_id,
            created_at: new Date().toISOString(),
          },
        ],
      };
    }

    if (normalized.startsWith('SELECT id, name, profile_pic FROM users WHERE id = $1')) {
      const u = users.get(Number(params[0]));
      return { rows: u ? [{ id: u.id, name: u.name, profile_pic: u.profile_pic }] : [] };
    }

    if (normalized.startsWith('SELECT id, user_id, author_user_id, assigned_agency_id, title FROM reports WHERE id = $1')) {
      const found = reports.find((r) => r.id === Number(params[0]));
      return { rows: found ? [{ ...found }] : [] };
    }

    if (normalized.includes('as reports_count') && normalized.includes('as likes_received')) {
      const targetId = Number(params[0]);
      const includeAnon = !normalized.includes('is_anonymous = false');
      const count = reports.filter((r) => {
        if (includeAnon) return (r.author_user_id ?? r.user_id) === targetId;
        return r.user_id === targetId && r.is_anonymous === false;
      }).length;
      return { rows: [{ reports_count: String(count), likes_received: '0', comments_count: '0' }] };
    }

    if (normalized.startsWith('SELECT status, (SELECT COUNT(*) FROM likes')) {
      const targetId = Number(params[0]);
      const includeAnon = !normalized.includes('is_anonymous = false');
      const matched = reports
        .filter((r) => {
          if (includeAnon) return (r.author_user_id ?? r.user_id) === targetId;
          return r.user_id === targetId && r.is_anonymous === false;
        })
        .map((r) => ({ status: r.status, likes_count: '0' }));
      return { rows: matched };
    }

    if (normalized.startsWith('SELECT COUNT(*) FROM comments WHERE user_id = $1')) {
      return { rows: [{ count: '0' }] };
    }

    throw new Error(`Unexpected SQL in test mock: ${normalized}`);
  };

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(path, { method = 'GET', userId, body } = {}) {
    const token = makeToken(users.get(userId));
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  try {
    const openApiResponse = await fetch(`${baseUrl}/api-docs.json`);
    assert.equal(openApiResponse.status, 200);
    assert.equal((await openApiResponse.json()).openapi, '3.0.3');

    const swaggerUiResponse = await fetch(`${baseUrl}/api-docs`);
    assert.equal(swaggerUiResponse.status, 200);
    assert.match(await swaggerUiResponse.text(), /swagger-ui/i);

    const agencyCreateRes = await request('/api/reports', {
      method: 'POST',
      userId: 3,
      body: { title: 'Teste', description: 'Agência não pode denunciar' },
    });
    assert.equal(agencyCreateRes.status, 403);

    const invalidCategoryRes = await request('/api/reports', {
      method: 'POST',
      userId: 1,
      body: {
        title: 'Teste',
        description: 'Categoria inválida',
        category: 'other',
      },
    });
    assert.equal(invalidCategoryRes.status, 400);

    const nonAgencyStatusRes = await request('/api/reports/1/status', {
      method: 'PUT',
      userId: 2,
      body: { status: 'in_progress' },
    });
    assert.equal(nonAgencyStatusRes.status, 403);

    // 0. Invalid coordinates are rejected with 400
    const badCoordsRes = await request('/api/reports', {
      method: 'POST',
      userId: 1,
      body: {
        title: 'Teste',
        description: 'Coords inválidas',
        latitude: 200,
        longitude: -46.63,
      },
    });
    assert.equal(badCoordsRes.status, 400);

    // 1. Maria creates an anonymous report with coordinates
    const createRes = await request('/api/reports', {
      method: 'POST',
      userId: 1,
      body: {
        title: 'Gato ferido',
        description: 'Precisa de resgate urgente',
        location: 'Praça da Sé',
        latitude: -23.55052,
        longitude: -46.633308,
        isAnonymous: true,
        category: 'injured',
        urgency: 'high',
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.report.latitude, -23.55052);
    assert.equal(createRes.data.report.longitude, -46.633308);
    assert.equal(createRes.data.report.is_anonymous, true);
    assert.equal(createRes.data.report.user_id, null);
    assert.equal(createRes.data.report.is_owner, true);
    assert.equal('author_user_id' in createRes.data.report, false);

    // Verify DB stores user_id = null and author_user_id = 1
    assert.equal(reports[0].user_id, null);
    assert.equal(reports[0].author_user_id, 1);

    // 2. João (third party) views the report by ID -> completely anonymous
    const detailOther = await request('/api/reports/1', { userId: 2 });
    assert.equal(detailOther.status, 200);
    assert.equal(detailOther.data.report.user_id, null);
    assert.equal(detailOther.data.report.user_name, null);
    assert.equal(detailOther.data.report.user_avatar, null);
    assert.equal(detailOther.data.report.is_owner, false);
    assert.equal('author_user_id' in detailOther.data.report, false);

    // 3. João queries Maria's reports via /api/reports?userId=1 or /users/1/reports -> MUST NOT see Maria's anonymous report
    const otherFilterRes = await request('/api/reports?userId=1', { userId: 2 });
    assert.equal(otherFilterRes.status, 200);
    assert.equal(otherFilterRes.data.reports.length, 0);

    const otherProfileRes = await request('/users/1/reports', { userId: 2 });
    assert.equal(otherProfileRes.status, 200);
    assert.equal(otherProfileRes.data.reports.length, 0);

    // 4. Maria queries her own reports ("Minhas") -> sees it, still without user_id exposed
    const myFilterRes = await request('/api/reports?userId=1', { userId: 1 });
    assert.equal(myFilterRes.status, 200);
    assert.equal(myFilterRes.data.reports.length, 1);
    assert.equal(myFilterRes.data.reports[0].user_id, null);
    assert.equal(myFilterRes.data.reports[0].is_owner, true);
    assert.equal('author_user_id' in myFilterRes.data.reports[0], false);

    const myProfileRes = await request('/users/1/reports', { userId: 1 });
    assert.equal(myProfileRes.status, 200);
    assert.equal(myProfileRes.data.reports.length, 1);
    assert.equal(myProfileRes.data.reports[0].user_id, null);
    assert.equal(myProfileRes.data.reports[0].is_owner, true);

    // 5. Agency assumes the case -> Maria receives notification, agency gets sanitized response
    const statusRes = await request('/api/reports/1/status', {
      method: 'PUT',
      userId: 3,
      body: { status: 'in_progress' },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.report.user_id, null);
    assert.equal(statusRes.data.report.user_name, null);
    assert.equal(statusRes.data.report.is_owner, false);
    assert.equal('author_user_id' in statusRes.data.report, false);

    const otherAgencyResolveRes = await request('/api/reports/1/status', {
      method: 'PUT',
      userId: 4,
      body: { status: 'resolved', resolution_note: 'Resgatado' },
    });
    assert.equal(otherAgencyResolveRes.status, 403);

    const missingResolutionRes = await request('/api/reports/1/status', {
      method: 'PUT',
      userId: 3,
      body: { status: 'resolved', resolution_note: '   ' },
    });
    assert.equal(missingResolutionRes.status, 400);

    const ownerNotif = notifications.find((n) => n.user_id === 1 && n.type === 'report_status');
    assert.ok(ownerNotif, 'Author of anonymous report should receive status notification');
    assert.equal(ownerNotif.report_id, 1);

    // 5b. João comments on the anonymous report -> Maria receives comment notification, popular endpoint masks author
    const commentRes = await request('/api/reports/1/comments', {
      method: 'POST',
      userId: 2,
      body: { content: 'Estou por perto para ajudar' },
    });
    assert.equal(commentRes.status, 201);
    await new Promise((r) => setTimeout(r, 20));
    const commentNotif = notifications.find((n) => n.user_id === 1 && n.type === 'report_comment');
    assert.ok(commentNotif, 'Author of anonymous report should receive comment notification');

    const popularRes = await request('/api/reports/popular', { userId: 2 });
    assert.equal(popularRes.status, 200);
    assert.equal(popularRes.data.reports[0].user_id, null);
    assert.equal(popularRes.data.reports[0].user_name, null);
    assert.equal(popularRes.data.reports[0].is_owner, false);
    assert.equal('author_user_id' in popularRes.data.reports[0], false);

    // 5c. Stats and achievements include anonymous report for Maria, but exclude it for João viewing Maria's profile
    const ownerStats = await request('/users/1/stats', { userId: 1 });
    assert.equal(ownerStats.data.stats.reportsCount, 1);
    const otherStats = await request('/users/1/stats', { userId: 2 });
    assert.equal(otherStats.data.stats.reportsCount, 0);

    const ownerAch = await request('/users/1/achievements', { userId: 1 });
    assert.equal(ownerAch.data.achievements.find((a) => a.id === 'first_report').earned, true);
    const otherAch = await request('/users/1/achievements', { userId: 2 });
    assert.equal(otherAch.data.achievements.find((a) => a.id === 'first_report').earned, false);

    // 6. Maria can edit her anonymous report within 1h; João cannot
    const forbiddenEdit = await request('/api/reports/1', {
      method: 'PUT',
      userId: 2,
      body: { title: 'Hacked', description: 'Hacked', location: null },
    });
    assert.equal(forbiddenEdit.status, 403);

    const ownerEdit = await request('/api/reports/1', {
      method: 'PUT',
      userId: 1,
      body: {
        title: 'Gato ferido (atualizado)',
        description: 'Perto da esquina',
        location: 'Rua A',
        latitude: -23.551,
        longitude: -46.634,
      },
    });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.data.report.latitude, -23.551);
    assert.equal(ownerEdit.data.report.longitude, -46.634);
    assert.equal(ownerEdit.data.report.user_id, null);
    assert.equal(ownerEdit.data.report.is_owner, true);
    assert.equal('author_user_id' in ownerEdit.data.report, false);

    // 7. João cannot delete Maria's anonymous report; Maria can
    const forbiddenDelete = await request('/api/reports/1', { method: 'DELETE', userId: 2 });
    assert.equal(forbiddenDelete.status, 403);

    const ownerDelete = await request('/api/reports/1', { method: 'DELETE', userId: 1 });
    assert.equal(ownerDelete.status, 200);
    assert.equal(reports.length, 0);
  } finally {
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});

test.after(async () => {
  await pool.end().catch(() => {});
});
