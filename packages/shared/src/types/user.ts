export type UserRole = 'FAN' | 'MODERATOR' | 'SCORER' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  points: number;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, 'email'>;
