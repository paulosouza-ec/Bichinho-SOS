const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const dbName = process.env.DB_NAME || 'bichinhosos';

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function getBaseConfig(database) {
  return {
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT) || 5432,
    database,
  };
}

/**
 * Ensures the target PostgreSQL database exists and applies schema.sql.
 */
async function initDatabase() {
  const adminClient = new Client(getBaseConfig('postgres'));

  try {
    await adminClient.connect();
    const existsResult = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );

    if (existsResult.rows.length === 0) {
      await adminClient.query(`CREATE DATABASE ${quoteIdentifier(dbName)}`);
      console.log(`Banco de dados "${dbName}" criado com sucesso.`);
    } else {
      console.log(`Banco de dados "${dbName}" já existe.`);
    }
  } finally {
    await adminClient.end();
  }

  const dbClient = new Client(getBaseConfig(dbName));
  try {
    await dbClient.connect();
    const schemaPath = path.resolve(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await dbClient.query(schemaSql);
    console.log('Tabelas e índices aplicados com sucesso.');
  } finally {
    await dbClient.end();
  }
}

initDatabase().catch((err) => {
  console.error('Erro ao inicializar o banco de dados:', err.message);
  process.exit(1);
});
