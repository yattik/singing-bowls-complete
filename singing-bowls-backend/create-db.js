// One-off: create the application database on RDS if it doesn't exist.
// Connects to the default "postgres" database over SSL.
const { Client } = require('pg');

const host = process.env.DB_HOST;
const port = parseInt(process.env.DB_PORT || '5432', 10);
const user = process.env.DB_USERNAME;
const password = process.env.DB_PASSWORD;
const targetDb = process.env.DB_NAME;

async function main() {
  const client = new Client({
    host,
    port,
    user,
    password,
    database: 'postgres', // connect to the default DB to issue CREATE DATABASE
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  console.log(`Connected to postgres@${host} as ${user}`);

  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [targetDb]);
  if (exists.rowCount > 0) {
    console.log(`Database "${targetDb}" already exists — nothing to do.`);
  } else {
    // CREATE DATABASE cannot be parameterized; targetDb comes from our own env, not user input.
    await client.query(`CREATE DATABASE "${targetDb}"`);
    console.log(`Created database "${targetDb}".`);
  }

  await client.end();
}

main().catch((err) => {
  console.error('Failed to create database:', err.message);
  process.exit(1);
});
