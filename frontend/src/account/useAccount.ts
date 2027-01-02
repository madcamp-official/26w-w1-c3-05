import { useEffect, useState } from "react";
import { ApiError, getMe, login, signup, type AuthResponse, type Credentials, type Signup, type User } from "../api/auth";
import { readStorage, writeStorage } from "./storage";

const TOKEN_KEY = "madchestra.member-token";

export function useAccount() {
  const [token, setToken] = useState(() => readStorage(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [sessionError, setSessionError] = useState(false);

  useEffect(() => {
    if (!token || user) return;
    const controller = new AbortController();
    getMe(token, controller.signal).then(({ user: current }) => {
      if (controller.signal.aborted) return;
      if (current.account_type === "MEMBER") setUser(current);
      else {
        writeStorage(TOKEN_KEY, null);
        setToken(null);
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) {
        writeStorage(TOKEN_KEY, null);
        setToken(null);
      } else setSessionError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => controller.abort();
  }, [token, user]);

  function accept(response: AuthResponse) {
    writeStorage(TOKEN_KEY, response.access_token);
    setToken(response.access_token);
    setUser(response.user);
    setSessionError(false);
    setChecking(false);
  }

  return {
    user, token, checking, sessionError, setUser,
    signIn: async (body: Credentials) => accept(await login(body)),
    signUp: async (body: Signup) => accept(await signup(body)),
    clear: () => {
      writeStorage(TOKEN_KEY, null);
      setToken(null);
      setUser(null);
      setChecking(false);
      setSessionError(false);
    },
  };
}
export type Account = ReturnType<typeof useAccount>;
