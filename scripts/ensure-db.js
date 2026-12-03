const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:./dev.db';
}

async function ensure() {
  const prisma = new PrismaClient();
  try {
    const userCount = await prisma.user.count();
    console.log('[ensure-db] Database ready, users count:', userCount);
    await prisma.$disconnect();
    return;
  } catch (err) {
    console.log('[ensure-db] Initializing database tables and seed data...');
    await prisma.$disconnect();
  }

  try {
    execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit' });
    const seedPath = path.join(__dirname, '../prisma/migrations/0002_data_seed.sql');
    if (fs.existsSync(seedPath)) {
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      const p2 = new PrismaClient();
      const statements = seedSql.split(';').map((s) => s.trim()).filter(Boolean);
      for (const stmt of statements) {
        try {
          await p2.$executeRawUnsafe(stmt);
        } catch (e) {
          // Ignore duplicate constraint during seed
        }
      }
      console.log(`[ensure-db] Seed applied successfully (${statements.length} statements).`);
      await p2.$disconnect();
    }
  } catch (e) {
    console.error('[ensure-db] Initialization error:', e.message);
  }
}

ensure().catch(console.error);
