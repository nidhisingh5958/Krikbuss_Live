import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { PrismaClient, UserRole } from '@prisma/client';
import { passwordSchema, emailSchema } from '@krikbuzz/shared';
import { hashPassword } from '../src/modules/auth/password.service.js';

const loadDotEnv = (): void => {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
  }
};

export interface AdminSeedResult {
  status: 'created' | 'exists' | 'skipped';
  reason?: string;
}

export const seedAdmin = async (prisma: PrismaClient): Promise<AdminSeedResult> => {
  loadDotEnv();

  const rawEmail = process.env.ADMIN_EMAIL?.trim();
  const rawPassword = process.env.ADMIN_PASSWORD;

  if (!rawEmail || !rawPassword) {
    return {
      status: 'skipped',
      reason: 'ADMIN_EMAIL or ADMIN_PASSWORD is not configured',
    };
  }

  const emailResult = emailSchema.safeParse(rawEmail);
  if (!emailResult.success) {
    throw new Error('ADMIN_EMAIL is not a valid email address');
  }

  const passwordResult = passwordSchema.safeParse(rawPassword);
  if (!passwordResult.success) {
    throw new Error(
      'ADMIN_PASSWORD does not meet the password policy (8-128 chars, at least one letter and one number)',
    );
  }

  const email = emailResult.data;

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (existing) {
    // Do not reset an existing admin password on repeated seed executions.
    return {
      status: 'exists',
      reason:
        existing.role === UserRole.ADMIN
          ? 'Admin account already exists; password unchanged'
          : 'A user with ADMIN_EMAIL already exists without ADMIN role; leaving unchanged for safety',
    };
  }

  const passwordHash = await hashPassword(passwordResult.data);

  await prisma.user.create({
    data: {
      name: 'Krikbuzz Admin',
      email,
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
      emailVerified: true,
    },
  });

  return { status: 'created' };
};

const isMainModule = (): boolean => {
  const entry = process.argv[1];
  return Boolean(entry && entry.endsWith('seed-admin.ts'));
};

if (isMainModule()) {
  const prisma = new PrismaClient();
  seedAdmin(prisma)
    .then((result) => {
      // Never log admin credentials.
      console.log(
        `Admin seed result: ${result.status}${result.reason ? ` (${result.reason})` : ''}`,
      );
    })
    .catch((error: unknown) => {
      console.error('Admin seed failed:', error instanceof Error ? error.message : 'Unknown error');
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
