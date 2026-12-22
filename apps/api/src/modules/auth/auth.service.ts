import { Prisma, UserRole } from '@prisma/client';
import type { AuthResponse, AuthUser, LoginRequest, SignupRequest } from '@krikbuzz/shared';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { revokeToken, signAuthToken } from './jwt.service.js';
import { hashPassword, verifyPassword } from './password.service.js';

// Used to perform a comparable Argon2id verify when an email does not exist,
// reducing timing-based email enumeration signals.
let dummyHashPromise: Promise<string> | null = null;
const getDummyHash = (): Promise<string> => {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('TimingSafetyDummy1');
  }
  return dummyHashPromise;
};

function toAuthUser(user: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
}): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl,
  };
}

export async function signupUser(
  input: SignupRequest,
): Promise<{ response: AuthResponse; expiresInMs: number }> {
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('An account with this email already exists', {
      statusCode: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
  }

  const passwordHash = await hashPassword(input.password);

  let created;
  try {
    created = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash,
        // Public signup always enforces FAN role; never trust client input.
        role: UserRole.FAN,
        isActive: true,
        emailVerified: false,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError('An account with this email already exists', {
        statusCode: 409,
        code: 'EMAIL_ALREADY_EXISTS',
      });
    }
    throw error;
  }

  const signed = signAuthToken(created.id, created.role);

  return {
    response: {
      token: signed.token,
      user: toAuthUser(created),
    },
    expiresInMs: signed.expiresInMs,
  };
}

export async function loginUser(
  input: LoginRequest,
): Promise<{ response: AuthResponse; expiresInMs: number }> {
  const email = input.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      role: true,
      avatarUrl: true,
      isActive: true,
    },
  });

  if (!user) {
    await verifyPassword(input.password, await getDummyHash());
    throw new AppError('Invalid email or password', {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);
  if (!passwordValid) {
    throw new AppError('Invalid email or password', {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }

  if (!user.isActive) {
    throw new AppError('This account has been disabled', {
      statusCode: 403,
      code: 'ACCOUNT_DISABLED',
    });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const signed = signAuthToken(user.id, user.role);

  return {
    response: {
      token: signed.token,
      user: toAuthUser(user),
    },
    expiresInMs: signed.expiresInMs,
  };
}

export async function logoutUser(tokenJti?: string, tokenExp?: number): Promise<void> {
  if (tokenJti) {
    await revokeToken(tokenJti, tokenExp);
  }
}
