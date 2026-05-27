import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';

const TEST_EMAIL = 'test@test.com';
const TEST_PASSWORD = 'test';
const TEST_FIRST_NAME = 'Test';
const TEST_LAST_NAME = 'User';
const SALT_ROUNDS = 12;

async function seedTestUser() {
  console.log('Creating or updating non-admin test user...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, SALT_ROUNDS);

  await dataSource.query(
    `
      INSERT INTO users (
        email,
        "passwordHash",
        "firstName",
        "lastName",
        "displayName",
        "authProvider",
        "emailVerified",
        "emailVerifiedAt",
        "isAdmin",
        "createdAt",
        "updatedAt"
      )
      VALUES ($1, $2, $3, $4, $5, 'email', true, NOW(), false, NOW(), NOW())
      ON CONFLICT (email)
      DO UPDATE SET
        "passwordHash" = EXCLUDED."passwordHash",
        "firstName" = EXCLUDED."firstName",
        "lastName" = EXCLUDED."lastName",
        "displayName" = EXCLUDED."displayName",
        "authProvider" = 'email',
        "emailVerified" = true,
        "emailVerifiedAt" = NOW(),
        "isAdmin" = false,
        "updatedAt" = NOW()
    `,
    [
      TEST_EMAIL,
      passwordHash,
      TEST_FIRST_NAME,
      TEST_LAST_NAME,
      `${TEST_FIRST_NAME} ${TEST_LAST_NAME}`,
    ],
  );

  const result = await dataSource.query(
    `SELECT email, "isAdmin", "emailVerified" FROM users WHERE email = $1`,
    [TEST_EMAIL],
  );

  console.log('Test user ready:', result[0]);
  await app.close();
}

seedTestUser()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Test user seed failed:', error);
    process.exit(1);
  });
