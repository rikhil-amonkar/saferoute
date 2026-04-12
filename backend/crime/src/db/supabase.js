require('../../loadEnv');

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000
});

pool.on('error', (err) => {
  console.error('Unexpected pool error:', err.message);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
};
