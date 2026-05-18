# AUMSHOP Backend API

Backend API for AUMSHOP - Tibetan Singing Bowls E-commerce Platform

## 🚀 Tech Stack

- **Framework**: NestJS (TypeScript)
- **Database**: PostgreSQL 15+
- **ORM**: TypeORM
- **Authentication**: JWT + Google OAuth
- **Payment**: Stripe
- **Email**: Brevo SMTP (Nodemailer)
- **File Storage**: AWS S3
- **API Documentation**: Swagger/OpenAPI

## 📋 Prerequisites

Before you begin, ensure you have the following installed:
- Node.js (v18 or higher)
- npm or yarn
- PostgreSQL 15+
- (Optional) Docker for containerized deployment

## 🛠️ Installation

### 1. Install Node.js

Download and install Node.js from [nodejs.org](https://nodejs.org/)

Verify installation:
```bash
node --version
npm --version
```

### 2. Install Dependencies

```bash
npm install
```

This will install all packages defined in `package.json`.

### 3. Configure Environment Variables

Copy the example environment file:
```bash
# macOS/Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Edit `.env` and configure your settings (see .env.example for all options)

### 4. Setup PostgreSQL Database

Create database:
```sql
CREATE DATABASE singing_bowls_db;
```

### 5. Run the Application

Development mode (with hot reload):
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

The API will be available at:
- **API**: http://localhost:3000/api/v1
- **Swagger Docs**: http://localhost:3000/api/docs

## 📚 Full Documentation

See the complete setup guide and supporting documentation in `docs/`.

## 🔑 Key Features

- ✅ JWT Authentication with Google OAuth
- ✅ Product catalog with multi-language support
- ✅ Shopping cart (guest & authenticated)
- ✅ Order management
- ✅ Stripe payment integration
- ✅ Email notifications
- ✅ Admin dashboard
- ✅ File upload to AWS S3
- ✅ Rate limiting & security

## 📞 Support

For detailed backend specifications, see `docs/Frontend discription for backendLLM/`.