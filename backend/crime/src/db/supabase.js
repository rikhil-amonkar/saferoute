const { Pool } = require('pg');
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000
});

pool.on('error', (err) => {
  console.error('Unexpected pool error:', err.message);
});

pool.connect()
  .then(client => {
    console.log('Connected to Supabase Pool');
    client.release();
  })
  .catch(err => console.error('DB Connection Error:', err.message));

module.exports = {
  query: (text, params) => pool.query(text, params),
};
