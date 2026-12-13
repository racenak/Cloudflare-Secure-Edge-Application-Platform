import { sign, verify } from "hono/jwt";
import type { AuthUser, Role } from "../types";

export const JWT_ISSUER = "devsecops-api";
export const JWT_AUDIENCE = "devsecops-api";
export const TOKEN_TTL_SECONDS = 900;

export async function issueToken(
  user: { id: string; role: Role },
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<string> {
  return sign(
    {
      sub: user.id,
      role: user.role,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      iat: nowSec,
      exp: nowSec + TOKEN_TTL_SECONDS,
    },
    secret,
    "HS256"
  );
}

export async function verifyToken(token: string, secret: string): Promise<AuthUser> {
  const payload = await verify(token, secret, {
    alg: "HS256",
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    exp: true,
    nbf: false,
    iat: false,
  });

  const { sub, role } = payload;
  if (typeof sub !== "string" || (role !== "user" && role !== "admin")) {
    throw new Error("invalid token payload");
  }
  return { userId: sub, role };
}
