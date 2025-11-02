export const runtime = "nodejs";
import OpenAI from "openai";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { prompt } = await req.json();
  if (!prompt) return NextResponse.json({ error: "Missing prompt" }, { status: 400 });

  if (process.env.MOCK_AI === "1" || !process.env.OPENAI_API_KEY) {
    return NextResponse.json({
      reply: "Local fallback: I can suggest swapping banana for strawberry to boost vitamin C, and add broccoli for protein+Vit-C balance."
    });
  }

  try {
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY!,
      baseURL: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    });
    const completion = await client.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.4,
      messages: [
        { role: "system", content: "You are a concise nutrition and recipe assistant." },
        { role: "user", content: prompt }
      ],
    });
    const reply = completion.choices?.[0]?.message?.content ?? "Sorry, no response.";
    return NextResponse.json({ reply });
  } catch (e) {
    return NextResponse.json({ reply: "Local fallback: try lean protein + high-Vit-C produce (broccoli, peppers, citrus)." });
  }
}

