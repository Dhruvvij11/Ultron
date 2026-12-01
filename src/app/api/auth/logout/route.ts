import { NextResponse } from "next/server";
import { GOOGLE_SESSION_COOKIE, GOOGLE_STATE_COOKIE } from "@/lib/google-auth";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(GOOGLE_SESSION_COOKIE);
  response.cookies.delete(GOOGLE_STATE_COOKIE);
  return response;
}
