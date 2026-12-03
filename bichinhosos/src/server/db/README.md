# Banco de Dados Local - Bichinho-SOS

Este diretório permite recriar e povoar o banco PostgreSQL localmente em qualquer computador.

## Como configurar em outro PC

1. Entre na pasta `bichinhosos` e instale as dependências:
   ```bash
   npm install
   ```
2. Copie `src/server/.env.example` para `src/server/.env` e preencha suas credenciais (PostgreSQL, Cloudinary e e-mail).
3. Garanta que o PostgreSQL esteja rodando localmente:
   - **Opção A (PostgreSQL instalado no PC):** basta deixar o serviço ativo na porta `5432` com a mesma senha configurada no `.env`.
   - **Opção B (Docker):** na pasta `bichinhosos`, execute:
     ```bash
     docker compose up -d
     ```
     *(Se usar o Docker com a senha padrão, defina `DB_PASSWORD=postgres` no `.env` ou passe `DB_PASSWORD` no ambiente.)*
4. Crie o banco, as tabelas e os dados iniciais com um único comando:
   ```bash
   npm run db:setup
   ```
5. Inicie o backend:
   ```bash
   npm run server
   ```

## Comandos disponíveis

- `npm run db:init` — Cria o banco `bichinhosos` (se não existir) e aplica `schema.sql`.
- `npm run db:seed` — Insere usuários, denúncias, comentários, curtidas e notas de teste (só insere se a tabela `users` estiver vazia).
- `node src/server/db/seed.js --force` — Limpa os dados e repovoa do zero.
- `npm run db:setup` — Executa `db:init` e `db:seed` em sequência.

## Levar dados reais de um PC para outro

Se você já tiver dados cadastrados em um PC e quiser copiá-los para outro:

```bash
# No PC de origem (exporta backup):
pg_dump -U postgres -h localhost -d bichinhosos -F c -f bichinhosos.dump

# No PC de destino (após criar o banco com npm run db:init):
pg_restore -U postgres -h localhost -d bichinhosos --clean --if-exists bichinhosos.dump
```
