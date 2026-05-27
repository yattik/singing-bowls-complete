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

  // First, clear any soft-delete flag and force isAdmin=false on existing user
  const existing = await dataSource.query(
    `SELECT id, "isAdmin", "deletedAt" FROM users WHERE email = $1`,
    [TEST_EMAIL],
  );

  if (existing.length > 0) {
    console.log('Existing user found:', {
      id: existing[0].id,
      isAdmin: existing[0].isAdmin,
      deletedAt: existing[0].deletedAt,
    });
    // Update existing user: reset password, force non-admin, clear soft-delete
    await dataSource.query(
      `
        UPDATE users
        SET "passwordHash" = $2,
            "firstName" = $3,
            "lastName" = $4,
            "displayName" = $5,
            "authProvider" = 'email',
            "emailVerified" = true,
            "emailVerifiedAt" = NOW(),
            "isAdmin" = false,
            "deletedAt" = NULL,
            "updatedAt" = NOW()
        WHERE email = $1
      `,
      [
        TEST_EMAIL,
        passwordHash,
        TEST_FIRST_NAME,
        TEST_LAST_NAME,
        `${TEST_FIRST_NAME} ${TEST_LAST_NAME}`,
      ],
    );
    console.log('Updated existing user to non-admin.');
  } else {
    // Insert new user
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
      `,
      [
        TEST_EMAIL,
        passwordHash,
        TEST_FIRST_NAME,
        TEST_LAST_NAME,
        `${TEST_FIRST_NAME} ${TEST_LAST_NAME}`,
      ],
    );
    console.log('Created new non-admin test user.');
  }

  const result = await dataSource.query(
    `SELECT email, "isAdmin", "emailVerified", "deletedAt" FROM users WHERE email = $1`,
    [TEST_EMAIL],
  );

  console.log('Test user ready:', result[0]);
  console.log('');
  console.log('=== IMPORTANT ===');
  console.log('If you were previously logged in, you MUST log out and log back in');
  console.log('with these credentials for the changes to take effect:');
  console.log(`  Email:    ${TEST_EMAIL}`);
  console.log(`  Password: ${TEST_PASSWORD}`);
  console.log('=================');
  await app.close();
}

seedTestUser()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Test user seed failed:', error);
    process.exit(1);
  });
