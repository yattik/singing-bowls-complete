# AUMSHOP Backend - Installation & Testing Guide

## 📋 Prerequisites Checklist

Before you begin, ensure you have:
- [ ] Windows 10/11, macOS, or Linux operating system
- [ ] Administrative privileges
- [ ] Internet connection
- [ ] 5GB free disk space

---

## 🔧 Step-by-Step Installation

### Step 1: Install Node.js ⭐ REQUIRED

1. Visit https://nodejs.org/
2. Download the **LTS version** (currently 18.x or 20.x)
3. Run the installer (on macOS: `brew install node`)
4. Choose "Automatically install necessary tools" when prompted (Windows)
5. Restart your terminal

**Verify installation:**
```bash
node --version
npm --version
```

Expected output:
```
v18.x.x or v20.x.x
9.x.x or 10.x.x
```

### Step 2: Install PostgreSQL Database

#### Option A: Docker (Recommended - Easiest)

1. Install Docker Desktop: https://www.docker.com/products/docker-desktop/
2. Start Docker Desktop
3. Run this command:
```bash
docker run --name singing-bowls-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=singing_bowls_db \
  -p 5432:5432 \
  -d postgres:15
```

#### Option B: Native PostgreSQL Installation

**macOS:**
```bash
brew install postgresql@15
brew services start postgresql@15
createdb singing_bowls_db
```

**Windows:**
1. Download from: https://www.postgresql.org/download/windows/
2. Run installer (keep default settings)
3. Remember the password you set for 'postgres' user
4. After installation, create database:
```bash
psql -U postgres
CREATE DATABASE singing_bowls_db;
\q
```

**Linux:**
```bash
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql
sudo -u postgres createdb singing_bowls_db
```

### Step 3: Install Project Dependencies

```bash
# Navigate to project directory
cd singing-bowls-backend

# Install dependencies
npm install
```

**This will take 3-5 minutes.** You'll see many packages being installed.

### Step 4: Configure Environment

1. Copy the example environment file:
```bash
# macOS/Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

2. Open `.env` in a text editor and update these values:

**Minimum Configuration (for local testing):**
```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=singing_bowls_db

# JWT Secrets (generate random strings or use these for testing)
JWT_SECRET=dev-secret-key-change-in-production-32chars-minimum
JWT_REFRESH_SECRET=dev-refresh-secret-also-change-this-32chars

# Application
FRONTEND_URL=http://localhost:4200
PORT=3000
NODE_ENV=development
```

**Optional Services (can configure later):**
- STRIPE_SECRET_KEY - For payment testing
- BREVO_SMTP_USER and BREVO_SMTP_KEY - For email sending
- AWS credentials - For file uploads

### Step 5: Run the Application

```bash
npm run start:dev
```

Or use the convenience scripts:
```bash
# macOS/Linux
./start-server.sh

# Windows (PowerShell)
.\start-server.ps1
```

**You should see:**
```
[Nest] LOG [NestFactory] Starting Nest application...
[Nest] LOG [InstanceLoader] AppModule dependencies initialized
[Nest] LOG [InstanceLoader] TypeOrmModule dependencies initialized
...
[Nest] LOG [RoutesResolver] ProductsController {/api/v1/products}
[Nest] LOG [NestApplication] Nest application successfully started
🚀 Application is running on: http://localhost:3000
📚 API Documentation: http://localhost:3000/api/docs
```

---

## ✅ Verification Tests

### Test 1: Check API Documentation

Open browser and visit: **http://localhost:3000/api/docs**

You should see the Swagger UI with all API endpoints.

### Test 2: Test Product Endpoint

```bash
curl http://localhost:3000/api/v1/products
```

Or open in browser: http://localhost:3000/api/v1/products

Expected: Empty array or error (since no products exist yet)
```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

### Test 3: Register a User

Using curl (works on all platforms):
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test1234!",
    "confirmPassword": "Test1234!",
    "firstName": "John",
    "lastName": "Doe"
  }'
```

Or use the Swagger UI at http://localhost:3000/api/docs

Expected response:
```json
{
  "user": {
    "id": "uuid-here",
    "email": "test@example.com",
    "firstName": "John",
    "lastName": "Doe",
    ...
  },
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc..."
}
```

### Test 4: Login

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test1234!"
  }'
```

Save the access token for authenticated requests.

### Test 5: Get User Profile (Authenticated)

```bash
# Using token from previous step
curl http://localhost:3000/api/v1/users/me \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN_HERE"
```

---

## 🗄️ Database Verification

### Check if database was created:

```bash
# Using Docker
docker exec -it singing-bowls-postgres psql -U postgres -d singing_bowls_db -c "\dt"

# Using local PostgreSQL
psql -U postgres -d singing_bowls_db -c "\dt"
```

You should see tables:
- users
- user_addresses
- products
- product_translations
- product_media
- cart_items
- orders
- order_items
- payments

---

## 🐛 Common Issues & Solutions

### Issue 1: "npm: command not found"
**Solution:** Node.js not installed or not in PATH
- Restart terminal after installing Node.js
- Or reinstall Node.js with default options

### Issue 2: "Port 3000 is already in use"
**Solution:**
```bash
# macOS/Linux: Find and kill process on port 3000
lsof -ti :3000 | xargs kill -9

# Windows: Find process using port 3000
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# Or change port in .env
PORT=3001
```

### Issue 3: "Database connection failed"
**Solution:**
- Check if PostgreSQL is running:
  ```bash
  # Docker
  docker ps | grep postgres
  
  # macOS (Homebrew)
  brew services list | grep postgresql
  
  # Linux
  systemctl status postgresql
  
  # Windows
  Get-Service -Name postgresql*
  ```
- Verify credentials in `.env` match your database
- Check if database exists:
  ```bash
  psql -U postgres -l
  ```

### Issue 4: "Cannot find module '@nestjs/...'"
**Solution:**
```bash
# Delete node_modules and reinstall
rm -rf node_modules
npm install
```

### Issue 5: TypeORM synchronize errors
**Solution:**
- In `.env`, ensure: `NODE_ENV=development`
- This enables auto-sync for database tables
- Check PostgreSQL logs for permission issues

### Issue 6: "ECONNREFUSED" on database connection
**Solution:**
- PostgreSQL not running or wrong port
- Check `.env` has correct `DB_PORT=5432`
- Verify PostgreSQL is listening:
  ```bash
  # macOS/Linux
  lsof -i :5432
  
  # Windows
  netstat -an | findstr 5432
  ```

---

## 📊 Testing with Sample Data

### Create an Admin User

```sql
-- Connect to database
psql -U postgres -d singing_bowls_db

-- Create admin user (password: Admin123!)
INSERT INTO users (id, email, password_hash, first_name, last_name, is_admin, email_verified, auth_provider)
VALUES (
  gen_random_uuid(),
  'admin@aumshop.com',
  '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5jtRPdQXGY2Sm',
  'Admin',
  'User',
  true,
  true,
  'email'
);
```

### Add Sample Product

```sql
-- Insert product
INSERT INTO products (id, sku, slug, category_slug, type_slug, chakra, price, stock_quantity, featured, is_active)
VALUES (
  gen_random_uuid(),
  'AUM-TEST-001',
  'test-singing-bowl',
  'bowls',
  'engraved',
  'heart',
  149.99,
  10,
  true,
  true
);

-- Get the product ID
SELECT id, sku FROM products WHERE sku = 'AUM-TEST-001';

-- Insert translation (replace PRODUCT_ID with actual ID)
INSERT INTO product_translations (id, product_id, language, title, description)
VALUES (
  gen_random_uuid(),
  'PRODUCT_ID_HERE',
  'en',
  'Test Singing Bowl',
  'Beautiful handcrafted singing bowl for meditation'
);
```

Now you can test:
```bash
curl http://localhost:3000/api/v1/products
```

---

## 🎯 Next Steps After Installation

1. **Test All Endpoints** using Swagger UI at http://localhost:3000/api/docs

2. **Configure External Services** (optional for development):
   - Stripe: https://dashboard.stripe.com/
   - Brevo (Email): https://www.brevo.com/
   - AWS S3: https://aws.amazon.com/s3/

3. **Connect Frontend**:
   - Update Angular environment.ts:
   ```typescript
   export const environment = {
     apiUrl: 'http://localhost:3000/api/v1'
   };
   ```

4. **Import Products**:
   - Use admin endpoints to add products
   - Or import from SQL scripts
   - Or connect to existing frontend data

---

## 📝 Development Workflow

```bash
# Start development server (auto-reload on file changes)
npm run start:dev

# Run tests
npm test

# Build for production
npm run build

# Run production build
npm run start:prod

# Check code formatting
npm run format

# Lint code
npm run lint
```

---

## 📚 Additional Resources

- **API Documentation**: http://localhost:3000/api/docs (when running)
- **SETUP_GUIDE.md**: Detailed setup instructions
- **IMPLEMENTATION_SUMMARY.md**: Complete feature list
- **README.md**: Quick overview
- **Specification docs**: `Frontend discription for backendLLM/` folder

---

## ✅ Installation Complete!

If you've reached this point and all tests pass, your backend is ready!

**What you have:**
- ✅ Working NestJS API server
- ✅ PostgreSQL database with schema
- ✅ Authentication system
- ✅ Product management
- ✅ Cart functionality
- ✅ Order processing
- ✅ Payment integration (ready)
- ✅ Email system (ready)

**You can now:**
- Connect your Angular frontend
- Add products via admin API
- Test the full e-commerce flow
- Deploy to production

---

**Need Help?**
- Check the SETUP_GUIDE.md
- Review error messages carefully
- Check database logs
- Verify .env configuration
- Ensure all services are running

**Happy coding! 🚀**
