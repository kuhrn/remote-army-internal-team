import { createContext, useContext } from 'react';
import type { Backend, Profile, Store } from './types';

export interface AppCtx {
  store: Store;
  backend: Backend;
  isAdmin: boolean;
  /** Run a change, show any error, then reload data. Resolves true on success. `success` can depend on the result; `{ error }` shows a warning instead. */
  run: <T>(fn: () => Promise<T>, success?: string | ((result: T) => string | { error: string })) => Promise<boolean>;
  person: (id: string | null | undefined) => Profile | undefined;
  headsOf: (deptId: string) => Profile[];
  /** The role name Kern gave this person's role (e.g. "Team Lead"). */
  roleName: (p: Profile | undefined) => string;
  canEditDept: (deptId: string) => boolean;
}
export const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside provider');
  return c;
};
