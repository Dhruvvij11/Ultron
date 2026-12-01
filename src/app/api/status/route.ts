import { NextResponse } from "next/server";
import { getPublicServiceStatus } from "@/lib/env";
import {
  attachSessionCookie,
  getValidGoogleSession,
  toGoogleAuthStatus,
} from "@/lib/google-auth";

export async function GET() {
  const services = getPublicServiceStatus();
  const { session, refreshed } = await getValidGoogleSession();
  const google = toGoogleAuthStatus(session);

  const response = NextResponse.json({
    services,
    google,
  });

  if (refreshed && session) {
    attachSessionCookie(response, session);
  }
  return response;
}
