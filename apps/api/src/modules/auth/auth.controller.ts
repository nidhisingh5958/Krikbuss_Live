import type { NextFunction, Request, Response } from 'express';
import type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  SignupRequest,
  WsTicketResponse,
} from '@krikbuzz/shared';
import { env } from '../../config/env.js';
import { AUTH_COOKIE_NAME } from './auth.types.js';
import { loginUser, logoutUser, signupUser } from './auth.service.js';
import { issueWsTicket, WS_TICKET_TTL_SECONDS } from './ws-ticket.service.js';

function setAuthCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

export const signup = async (
  req: Request<unknown, AuthResponse, SignupRequest>,
  res: Response<AuthResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const { response, expiresInMs } = await signupUser(req.body);
    setAuthCookie(res, response.token, expiresInMs);
    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
};

export const login = async (
  req: Request<unknown, AuthResponse, LoginRequest>,
  res: Response<AuthResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const { response, expiresInMs } = await loginUser(req.body);
    setAuthCookie(res, response.token, expiresInMs);
    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

export const getMe = async (
  req: Request,
  res: Response<CurrentUserResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    res.status(200).json({ user: req.user });
  } catch (error) {
    next(error);
  }
};

export const logout = async (
  req: Request,
  res: Response<{ ok: true; message: string }>,
  next: NextFunction,
): Promise<void> => {
  try {
    await logoutUser(req.tokenJti, req.tokenExp);
    clearAuthCookie(res);
    res.status(200).json({
      ok: true,
      message: 'Signed out and token revoked.',
    });
  } catch (error) {
    next(error);
  }
};

export const adminCheck = async (
  req: Request,
  res: Response<{ ok: true; role: string }>,
): Promise<void> => {
  res.status(200).json({ ok: true, role: req.user?.role ?? 'UNKNOWN' });
};

export const createWsTicket = async (
  req: Request,
  res: Response<WsTicketResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const ticket = await issueWsTicket(req.user.id, req.user.role);
    res.status(200).json({ ticket, expiresInSeconds: WS_TICKET_TTL_SECONDS });
  } catch (error) {
    next(error);
  }
};
