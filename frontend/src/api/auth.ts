export type User = {
  user_id: string;
  nickname: string;
  account_type: "GUEST" | "MEMBER";
  login_id: string | null;
  created_at: string;
};
export type Credentials = { login_id: string; password: string };
export type Signup = Credentials & { nickname: string };
export type AuthResponse = { user: User; access_token: string; token_type: "Bearer" };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function request<T>(path: string, method: string, body?: object, token?: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api" + path, {
    method, signal,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error?.message ?? "요청에 실패했습니다. 다시 시도해 주세요.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const signup = (body: Signup) => request<AuthResponse>("/auth/signup", "POST", body);
export const login = (body: Credentials) => request<AuthResponse>("/auth/login", "POST", body);
export const getMe = (token: string, signal?: AbortSignal) => request<{user: User}>("/users/me", "GET", undefined, token, signal);
export const logout = (token: string) => request<void>("/auth/logout", "POST", undefined, token);
export const updateNickname = (token: string, nickname: string) => request<{user: User}>("/users/me", "PATCH", { nickname }, token);

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.";
}

export const normalizeNickname = (name: string) => name.trim().normalize("NFC");
export const validNickname = (name: string) => /^[가-힣A-Za-z0-9_]{2,12}$/.test(normalizeNickname(name));
