import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getMe, login, logout, normalizeNickname, signup, updateNickname, validNickname } from "./auth";

afterEach(() => vi.unstubAllGlobals());

describe("account API", () => {
  it("creates a member without sending guest or existing credentials", async () => {
    const body = { login_id: "player_1", password: "test-password", nickname: "단원" };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ user: { nickname: "단원" }, access_token: "test", token_type: "Bearer" }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await signup(body);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signup", expect.objectContaining({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }));
  });
  it("uses the member bearer token only for authenticated calls", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "token" }))
      .mockResolvedValueOnce(Response.json({ user: {} }))
      .mockResolvedValueOnce(Response.json({ user: { nickname: "새이름" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await login({ login_id: "user", password: "test-password" });
    await getMe("token");
    await updateNickname("token", "새이름");
    await logout("token");
    expect(fetchMock.mock.calls.map(([path, options]) => [path, options.method, options.headers.Authorization])).toEqual([
      ["/api/auth/login", "POST", undefined], ["/api/users/me", "GET", "Bearer token"],
      ["/api/users/me", "PATCH", "Bearer token"], ["/api/auth/logout", "POST", "Bearer token"],
    ]);
  });
  it("returns the server's validation or conflict message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { message: "이미 사용 중입니다." } }, { status: 409 })));
    await expect(signup({ login_id: "user", password: "test-password", nickname: "단원" })).rejects.toMatchObject({
      status: 409, message: "이미 사용 중입니다.",
    } satisfies Partial<ApiError>);
  });
  it("normalizes and validates nicknames according to the server", () => {
    expect(normalizeNickname("  단원  ")).toBe("단원");
    expect(validNickname("단원_5")).toBe(true);
    expect(validNickname("a")).toBe(false);
    expect(validNickname("bad name")).toBe(false);
    expect(validNickname("🎻🎻")).toBe(false);
  });
});
