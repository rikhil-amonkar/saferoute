const { Pool } = require('pg');
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000
});

pool.connect((err) => {
  if (err) console.error('DB Connection Error:', err.stack);
  else console.log('Connected to Supabase Pool');
});

module.exports = {
  query: (text, params) => pool.query(text, params),
};
