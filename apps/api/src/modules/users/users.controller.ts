import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, User, UserProfileUpdate } from '@krikbuzz/shared';
import { getOwnProfile, getPublicProfile, updateOwnProfile } from './users.service.js';

export const getMyProfile = async (
  req: Request,
  res: Response<{ user: User }>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const user = await getOwnProfile(req.user.id);
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

export const patchMyProfile = async (
  req: Request<unknown, { user: User }, UserProfileUpdate>,
  res: Response<{ user: User }>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const user = await updateOwnProfile(req.user.id, req.body);
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (
  req: Request<{ id: string }>,
  res: Response<{ user: PublicUser }>,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = await getPublicProfile(req.params.id);
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};
