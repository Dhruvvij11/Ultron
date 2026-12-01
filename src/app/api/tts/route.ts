import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";

export async function POST(request: NextRequest) {
  const env = getServerEnv();
  if (!env.elevenLabsApiKey || !env.elevenLabsVoiceId) {
    return NextResponse.json(
      {
        error:
          "ELEVENLABS_API_KEY or ELEVENLABS_VOICE_ID is not configured in environment variables.",
        code: "MISSING_ELEVENLABS_CONFIG",
      },
      { status: 503 }
    );
  }

  let body: { text?: string };
  try {
    body = (await request.json()) as { text?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = body.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "Text is required" }, { status: 400 });
  }

  // Keep spoken chunks crisp and bounded
  const clipped = text.slice(0, 2200);
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    env.elevenLabsVoiceId
  )}/stream?output_format=mp3_44100_128&optimize_streaming_latency=4`;

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "xi-api-key": env.elevenLabsApiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: clipped,
        model_id: env.elevenLabsModelId,
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const errDetail = await upstream.text().catch(() => "");
      let friendly = `ElevenLabs TTS failed (${upstream.status})`;
      try {
        const parsed = JSON.parse(errDetail) as {
          detail?: { message?: string } | string;
        };
        if (typeof parsed.detail === "string") {
          friendly = `ElevenLabs: ${parsed.detail}`;
        } else if (parsed.detail?.message) {
          friendly = `ElevenLabs: ${parsed.detail.message}`;
        }
      } catch {
        // Keep generic message if non-JSON error
      }
      return NextResponse.json(
        {
          error: friendly,
          detail: errDetail.slice(0, 300),
        },
        { status: upstream.status || 502 }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Ultron-Voice": "elevenlabs-stream",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TTS stream error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
