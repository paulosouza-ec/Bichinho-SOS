const path = require('path');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const dbName = process.env.DB_NAME || 'bichinhosos';

/**
 * Populates the database with initial sample data when empty (or with --force).
 */
async function seedDatabase() {
  const forceReset = process.argv.includes('--force');
  const client = new Client({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT) || 5432,
    database: dbName,
  });

  try {
    await client.connect();

    const existingUsers = await client.query('SELECT COUNT(*) FROM users');
    const userCount = Number(existingUsers.rows[0].count);

    if (userCount > 0 && !forceReset) {
      console.log(
        `Seed ignorado: já existem ${userCount} usuário(s) no banco. Use "--force" para recriar os dados iniciais.`
      );
      return;
    }

    await client.query('BEGIN');

    if (forceReset) {
      await client.query(
        'TRUNCATE TABLE agency_notes, likes, comments, reports, users RESTART IDENTITY CASCADE'
      );
    }

    const hashedPassword = await bcrypt.hash('123456', 10);

    const mariaResult = await client.query(
      `INSERT INTO users (name, email, password, phone, nickname, bio, user_type)
       VALUES ($1, $2, $3, $4, $5, $6, 'common')
       RETURNING id`,
      [
        'Maria Silva',
        'maria@bichinhosos.app',
        hashedPassword,
        '(11) 99999-1111',
        'mariasilva',
        'Protetora independente e apaixonada por animais.',
      ]
    );

    const joaoResult = await client.query(
      `INSERT INTO users (name, email, password, phone, nickname, bio, user_type)
       VALUES ($1, $2, $3, $4, $5, $6, 'common')
       RETURNING id`,
      [
        'João Santos',
        'joao@bichinhosos.app',
        hashedPassword,
        '(11) 98888-2222',
        'joaosantos',
        'Voluntário em feiras de adoção.',
      ]
    );

    const agencyResult = await client.query(
      `INSERT INTO users (name, email, password, phone, bio, user_type, organization_name, cnpj, address)
       VALUES ($1, $2, $3, $4, $5, 'agency', $6, $7, $8)
       RETURNING id`,
      [
        'ONG Patas Seguras',
        'ong@bichinhosos.app',
        hashedPassword,
        '(11) 3333-4444',
        'Organização dedicada ao resgate e cuidado de animais em situação de risco.',
        'ONG Patas Seguras',
        '12.345.678/0001-90',
        'Rua das Flores, 120 - Centro',
      ]
    );

    const mariaId = mariaResult.rows[0].id;
    const joaoId = joaoResult.rows[0].id;
    const agencyId = agencyResult.rows[0].id;

    const report1 = await client.query(
      `INSERT INTO reports (user_id, author_user_id, title, description, location, latitude, longitude, is_anonymous, category, urgency, status)
       VALUES ($1, $1, $2, $3, $4, $5, $6, false, 'abandoned', 'medium', 'pending')
       RETURNING id`,
      [
        mariaId,
        'Cachorro abandonado próximo à praça central',
        'Cão de porte médio, aparenta estar com fome e assustado próximo ao coreto da praça.',
        'Praça Central, próximo ao coreto',
        -23.55052,
        -46.633308,
      ]
    );

    const report2 = await client.query(
      `INSERT INTO reports (user_id, author_user_id, assigned_agency_id, title, description, location, latitude, longitude, is_anonymous, category, urgency, status)
       VALUES ($1, $1, $2, $3, $4, $5, $6, $7, false, 'puppies_at_risk', 'high', 'in_progress')
       RETURNING id`,
      [
        joaoId,
        agencyId,
        'Ninhada de gatos em terreno baldio',
        'Quatro filhotes de gato encontrados sem a mãe atrás do mercado municipal.',
        'Rua Sete de Setembro, altura do nº 450',
        -23.5542,
        -46.6389,
      ]
    );

    const report3 = await client.query(
      `INSERT INTO reports (user_id, author_user_id, assigned_agency_id, title, description, location, latitude, longitude, is_anonymous, category, urgency, status)
       VALUES ($1, $1, $2, $3, $4, $5, $6, $7, false, 'injured', 'high', 'resolved')
       RETURNING id`,
      [
        mariaId,
        agencyId,
        'Cachorrinha ferida na avenida principal',
        'Animal com ferimento na pata traseira precisa de atendimento veterinário.',
        'Av. Brasil, 890',
        -23.5688,
        -46.6645,
      ]
    );

    const report4 = await client.query(
      `INSERT INTO reports (user_id, author_user_id, title, description, location, latitude, longitude, is_anonymous, category, urgency, status)
       VALUES (NULL, $1, $2, $3, $4, $5, $6, true, 'abuse', 'high', 'pending')
       RETURNING id`,
      [
        joaoId,
        'Suspeita de maus-tratos em residência',
        'Animal mantido em local pequeno sem abrigo contra sol e chuva.',
        'Bairro Jardim América, Rua B, nº 32',
        -23.5621,
        -46.6522,
      ]
    );

    const r1Id = report1.rows[0].id;
    const r2Id = report2.rows[0].id;
    const r3Id = report3.rows[0].id;
    const r4Id = report4.rows[0].id;

    const parentComment = await client.query(
      `INSERT INTO comments (report_id, user_id, content)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [r1Id, joaoId, 'Passei por lá mais cedo e deixei água para ele.']
    );

    await client.query(
      `INSERT INTO comments (report_id, user_id, content, parent_id)
       VALUES ($1, $2, $3, $4)`,
      [
        r1Id,
        mariaId,
        'Muito obrigada pela ajuda, João! Espero que uma ONG consiga resgatar logo.',
        parentComment.rows[0].id,
      ]
    );

    await client.query(
      `INSERT INTO comments (report_id, user_id, content)
       VALUES ($1, $2, $3)`,
      [r2Id, agencyId, 'Nossa equipe já está a caminho do local para o resgate.']
    );

    await client.query(
      `INSERT INTO likes (report_id, user_id)
       VALUES ($1, $2), ($1, $3), ($4, $2), ($5, $3)`,
      [r1Id, joaoId, agencyId, r2Id, r3Id]
    );

    await client.query(
      `INSERT INTO agency_notes (report_id, user_id, content)
       VALUES ($1, $2, $3)`,
      [
        r2Id,
        agencyId,
        'Equipe de resgate acionada com caixa de transporte para 4 filhotes.',
      ]
    );

    await client.query('COMMIT');

    console.log('Banco povoado com sucesso!');
    console.log('Usuários de teste (senha para todos: 123456):');
    console.log('  - Comum:   maria@bichinhosos.app');
    console.log('  - Comum:   joao@bichinhosos.app');
    console.log('  - Agência: ong@bichinhosos.app');
    console.log(`Denúncias criadas: 4 (IDs ${r1Id}, ${r2Id}, ${r3Id}, ${r4Id})`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

seedDatabase().catch((err) => {
  console.error('Erro ao povoar o banco de dados:', err.message);
  process.exit(1);
});
