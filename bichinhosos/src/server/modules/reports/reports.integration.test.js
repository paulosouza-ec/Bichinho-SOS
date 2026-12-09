const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const databaseUrl = process.env.TEST_DATABASE_URL;
let setupPool;
let appPool;
let server;
let testEmails = [];

test(
  'reports API persists anonymous cases and enforces agency status permissions in PostgreSQL',
  { skip: !databaseUrl },
  async () => {
    const parsedUrl = new URL(databaseUrl);
    const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''));
    if (!databaseName.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL precisa apontar para um banco cujo nome termine com _test.');
    }

    process.env.DB_HOST = parsedUrl.hostname;
    process.env.DB_PORT = parsedUrl.port || '5432';
    process.env.DB_NAME = databaseName;
    process.env.DB_USER = decodeURIComponent(parsedUrl.username);
    process.env.DB_PASSWORD = decodeURIComponent(parsedUrl.password);
    process.env.JWT_ACCESS_SECRET = 'bichinhosos-test-access-secret';
    process.env.JWT_REFRESH_SECRET = 'bichinhosos-test-refresh-secret';

    setupPool = new Pool({ connectionString: databaseUrl });
    const schema = fs.readFileSync(path.resolve(__dirname, '../../db/schema.sql'), 'utf8');
    await setupPool.query(schema);

    const { app, pool, ready } = require('../../index');
    appPool = pool;
    await ready;

    const runId = randomUUID();
    testEmails = [
      `citizen-${runId}@test.local`,
      `agency-one-${runId}@test.local`,
      `agency-two-${runId}@test.local`,
    ];
    const users = await setupPool.query(
      `INSERT INTO users (name, email, password, user_type)
       VALUES
         ('Pessoa Teste', $1, 'test-only', 'common'),
         ('ONG Um', $2, 'test-only', 'agency'),
         ('ONG Dois', $3, 'test-only', 'agency')
       RETURNING id, name, email, user_type`,
      testEmails
    );
    const [citizen, agencyOne, agencyTwo] = users.rows;

    const accessSecret = process.env.JWT_ACCESS_SECRET;
    const tokenFor = (user) =>
      jwt.sign(
        {
          sub: user.id,
          user_type: user.user_type,
          email: user.email,
          type: 'access',
        },
        accessSecret,
        { expiresIn: '15m' }
      );

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    async function request(url, user, { method = 'GET', body } = {}) {
      const response = await fetch(`${baseUrl}${url}`, {
        method,
        headers: {
          Authorization: `Bearer ${tokenFor(user)}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, data: await response.json() };
    }

    const createResponse = await request('/api/reports', citizen, {
      method: 'POST',
      body: {
        title: 'Denúncia anônima de teste',
        description: 'Caso criado pela suíte de integração.',
        isAnonymous: true,
        category: 'injured',
        urgency: 'high',
      },
    });
    assert.equal(createResponse.status, 201);
    const reportId = createResponse.data.report.id;

    const publicResponse = await request(`/api/reports/${reportId}`, agencyTwo);
    assert.equal(publicResponse.status, 200);
    assert.equal(publicResponse.data.report.user_id, null);
    assert.equal(publicResponse.data.report.user_name, null);
    assert.equal(publicResponse.data.report.is_owner, false);

    const claimResponse = await request(`/api/reports/${reportId}/status`, agencyOne, {
      method: 'PUT',
      body: { status: 'in_progress' },
    });
    assert.equal(claimResponse.status, 200);

    const otherAgencyResponse = await request(`/api/reports/${reportId}/status`, agencyTwo, {
      method: 'PUT',
      body: { status: 'resolved', resolution_note: 'Resgatado.' },
    });
    assert.equal(otherAgencyResponse.status, 403);

    const missingResolutionResponse = await request(`/api/reports/${reportId}/status`, agencyOne, {
      method: 'PUT',
      body: { status: 'resolved', resolution_note: '   ' },
    });
    assert.equal(missingResolutionResponse.status, 400);

    const resolveResponse = await request(`/api/reports/${reportId}/status`, agencyOne, {
      method: 'PUT',
      body: { status: 'resolved', resolution_note: 'Animal resgatado.' },
    });
    assert.equal(resolveResponse.status, 200);
    assert.equal(resolveResponse.data.report.status, 'resolved');
    assert.equal(resolveResponse.data.report.resolution_note, 'Animal resgatado.');

    const persistedReport = await setupPool.query(
      'SELECT status, author_user_id, user_id FROM reports WHERE id = $1',
      [reportId]
    );
    assert.equal(persistedReport.rows[0].status, 'resolved');
    assert.equal(persistedReport.rows[0].author_user_id, citizen.id);
    assert.equal(persistedReport.rows[0].user_id, null);

    const statusNotification = await setupPool.query(
      `SELECT id FROM notifications
       WHERE user_id = $1
         AND report_id = $2
         AND type = 'report_status'
         AND data->>'status' = 'resolved'`,
      [citizen.id, reportId]
    );
    assert.equal(statusNotification.rows.length, 1);
  }
);

test.after(async () => {
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (setupPool && testEmails.length > 0) {
    await setupPool.query(
      `DELETE FROM reports
       WHERE author_user_id IN (SELECT id FROM users WHERE email = ANY($1::text[]))`,
      [testEmails]
    );
    await setupPool.query('DELETE FROM users WHERE email = ANY($1::text[])', [testEmails]);
  }

  await appPool?.end();
  await setupPool?.end();
});
