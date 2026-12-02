import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
export * from './generated/client';
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL manquant');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 10 }) });
}
export type Db = ReturnType<typeof createDb>;
