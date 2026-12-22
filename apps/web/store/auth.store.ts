'use client';

import type { AuthUser, LoginRequest, SignupRequest } from '@krikbuzz/shared';
import { create } from 'zustand';
import { getMeApi, loginApi, logoutApi, signupApi } from '@/services/auth';

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
  initialized: boolean;
  initialize: () => Promise<void>;
  login: (input: LoginRequest) => Promise<AuthUser>;
  signup: (input: SignupRequest) => Promise<AuthUser>;
  logout: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  status: 'idle',
  initialized: false,

  initialize: async () => {
    if (get().initialized) {
      return;
    }

    set({ status: 'loading' });
    try {
      const { user } = await getMeApi();
      set({ user, status: 'authenticated', initialized: true });
    } catch {
      set({ user: null, status: 'unauthenticated', initialized: true });
    }
  },

  login: async (input) => {
    const { user } = await loginApi(input);
    set({ user, status: 'authenticated', initialized: true });
    return user;
  },

  signup: async (input) => {
    const { user } = await signupApi(input);
    set({ user, status: 'authenticated', initialized: true });
    return user;
  },

  logout: async () => {
    try {
      await logoutApi();
    } finally {
      set({ user: null, status: 'unauthenticated', initialized: true });
    }
  },

  setUser: (user) => {
    set({
      user,
      status: user ? 'authenticated' : 'unauthenticated',
      initialized: true,
    });
  },
}));
