import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';

const ADMIN_EMAIL = 'admin.test@aumshop.local';
const ADMIN_PASSWORD = 'AdminTest@12345';
const ADMIN_FIRST_NAME = 'Test';
const ADMIN_LAST_NAME = 'Admin';
const SALT_ROUNDS = 12;

async function seedAdminUser() {
  console.log('Creating or updating admin test user...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, SALT_ROUNDS);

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
      VALUES ($1, $2, $3, $4, $5, 'email', true, NOW(), true, NOW(), NOW())
      ON CONFLICT (email)
      DO UPDATE SET
        "passwordHash" = EXCLUDED."passwordHash",
        "firstName" = EXCLUDED."firstName",
        "lastName" = EXCLUDED."lastName",
        "displayName" = EXCLUDED."displayName",
        "authProvider" = 'email',
        "emailVerified" = true,
        "emailVerifiedAt" = NOW(),
        "isAdmin" = true,
        "updatedAt" = NOW()
    `,
    [
      ADMIN_EMAIL,
      passwordHash,
      ADMIN_FIRST_NAME,
      ADMIN_LAST_NAME,
      `${ADMIN_FIRST_NAME} ${ADMIN_LAST_NAME}`,
    ],
  );

  const result = await dataSource.query(
    `SELECT email, "isAdmin", "emailVerified" FROM users WHERE email = $1`,
    [ADMIN_EMAIL],
  );

  console.log('Admin user ready:', result[0]);
  await app.close();
}

seedAdminUser()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Admin user seed failed:', error);
    process.exit(1);
  });
