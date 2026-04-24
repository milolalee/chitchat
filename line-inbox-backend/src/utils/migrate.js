require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // OA accounts — one row per Line OA channel
    await client.query(`
      CREATE TABLE IF NOT EXISTS oa_accounts (
        id          SERIAL PRIMARY KEY,
        name        VARCHAR(255) NOT NULL,
        channel_id  VARCHAR(255) UNIQUE NOT NULL,
        channel_secret  VARCHAR(255) NOT NULL,
        access_token    TEXT NOT NULL,
        picture_url VARCHAR(500),
        color       VARCHAR(20) DEFAULT '#185FA5',
        is_active   BOOLEAN DEFAULT true,
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Agents — staff who reply to messages
    await client.query(`
      CREATE TABLE IF NOT EXISTS agents (
        id          SERIAL PRIMARY KEY,
        name        VARCHAR(255) NOT NULL,
        email       VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role        VARCHAR(50) DEFAULT 'agent',
        is_online   BOOLEAN DEFAULT false,
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Conversations — one per Line user per OA
    await client.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id              SERIAL PRIMARY KEY,
        oa_id           INTEGER REFERENCES oa_accounts(id) ON DELETE CASCADE,
        line_user_id    VARCHAR(255) NOT NULL,
        display_name    VARCHAR(255),
        picture_url     VARCHAR(500),
        assigned_agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
        status          VARCHAR(50) DEFAULT 'open',
        unread_count    INTEGER DEFAULT 0,
        last_message    TEXT,
        last_message_at TIMESTAMPTZ DEFAULT NOW(),
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(oa_id, line_user_id)
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_conversations_oa ON conversations(oa_id);
      CREATE INDEX IF NOT EXISTS idx_conversations_agent ON conversations(assigned_agent_id);
      CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);
    `);

    // Messages — every message in both directions
    await client.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id              SERIAL PRIMARY KEY,
        conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
        direction       VARCHAR(10) NOT NULL CHECK (direction IN ('inbound','outbound')),
        message_type    VARCHAR(50) DEFAULT 'text',
        content         TEXT,
        media_url       VARCHAR(500),
        sent_by_agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
        line_message_id VARCHAR(255),
        reply_token     VARCHAR(500),
        is_read         BOOLEAN DEFAULT false,
        created_at      TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
    `);

    await client.query('COMMIT');
    console.log('✅ Migration complete');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
