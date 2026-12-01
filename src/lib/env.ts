/**
 * Server-only environment variable accessors.
 * Never import this file from client components.
 */

export function getServerEnv() {
  return {
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || "",
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    elevenLabsApiKey: process.env.ELEVENLABS_API_KEY?.trim() || "",
    elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID?.trim() || "",
    elevenLabsModelId:
      process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_flash_v2_5",
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || "",
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || "",
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || "",
    sessionSecret: process.env.SESSION_SECRET?.trim() || "",
    tavilyApiKey: process.env.TAVILY_API_KEY?.trim() || "",
    serperApiKey: process.env.SERPER_API_KEY?.trim() || "",
    appUrl:
      process.env.APP_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      "",
  };
}

export function getPublicServiceStatus() {
  const env = getServerEnv();
  return {
    geminiConfigured: Boolean(env.geminiApiKey),
    elevenLabsConfigured: Boolean(
      env.elevenLabsApiKey && env.elevenLabsVoiceId
    ),
    googleOAuthConfigured: Boolean(
      env.googleClientId && env.googleClientSecret && env.sessionSecret
    ),
  };
}
