import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: NextRequest) {
    const { history, prompt } = await req.json();
    const message = `
You are Life.ly, a friendly nutrition assistant.
The user’s saved meal history (JSON): ${JSON.stringify(history, null, 2)}

User says: ${prompt}

Reply conversationally with 5–6 sentences:
- Summarize progress and trends (protein, kcal, meal types)
- Give actionable next step
- Keep under 200 words.
`;

    const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: message }],
    });

    return NextResponse.json({ reply: completion.choices[0].message.content });
}
