import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserRole } from '@krikbuzz/shared';
import { prisma } from '../infrastructure/prisma.js';
import { AUTH_COOKIE_NAME } from '../modules/auth/auth.types.js';
import { isTokenRevoked, verifyAuthToken } from '../modules/auth/jwt.service.js';
import { AppError } from '../utils/AppError.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      tokenJti?: string;
      tokenExp?: number;
    }
  }
}

function extractToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (authHeader) {
    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
      return null;
    }
    return parts[1];
  }

  const cookieToken: unknown = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

async function resolveAuthenticatedUser(token: string): Promise<{
  user: AuthUser;
  jti: string;
  exp?: number;
}> {
  const payload = verifyAuthToken(token);

  const revoked = await isTokenRevoked(payload.jti);
  if (revoked) {
    throw new AppError('Authentication token has been revoked', {
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      avatarUrl: true,
      isActive: true,
    },
  });

  if (!dbUser) {
    throw new AppError('Authenticated account no longer exists', {
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
  }

  if (!dbUser.isActive) {
    throw new AppError('Account is disabled', {
      statusCode: 401,
      code: 'ACCOUNT_DISABLED',
    });
  }

  return {
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      avatarUrl: dbUser.avatarUrl,
    },
    jti: payload.jti,
    exp: payload.exp,
  };
}

export const authenticateUser = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError('Authentication required', {
        statusCode: 401,
        code: 'UNAUTHORIZED',
      });
    }

    const resolved = await resolveAuthenticatedUser(token);
    req.user = resolved.user;
    req.tokenJti = resolved.jti;
    req.tokenExp = resolved.exp;
    next();
  } catch (error) {
    next(error);
  }
};

export const optionalAuthentication = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = extractToken(req);
    if (!token) {
      next();
      return;
    }

    const resolved = await resolveAuthenticatedUser(token);
    req.user = resolved.user;
    req.tokenJti = resolved.jti;
    req.tokenExp = resolved.exp;
    next();
  } catch {
    next();
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError('Authentication required', {
          statusCode: 401,
          code: 'UNAUTHORIZED',
        });
      }

      // Always re-check role and active status in PostgreSQL for privileged authorization.
      const current = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { role: true, isActive: true },
      });

      if (!current || !current.isActive) {
        throw new AppError('Account is disabled', {
          statusCode: 401,
          code: 'ACCOUNT_DISABLED',
        });
      }

      req.user.role = current.role;

      if (!allowedRoles.includes(current.role)) {
        throw new AppError('Insufficient permissions', {
          statusCode: 403,
          code: 'FORBIDDEN',
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireAdmin = requireRole('ADMIN');
