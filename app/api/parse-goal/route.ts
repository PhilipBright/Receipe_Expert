export const runtime = "nodejs";
import OpenAI from "openai";
import { NextResponse } from "next/server";

/** Local fallback if LLM unavailable */
function localParse(goal: string, prefs: string[]) {
  const g = goal.toLowerCase();
  let kcal_min: number | null = null, kcal_max: number | null = null, protein_g_min: number | null = null;
  const focus_micronutrients: string[] = [], avoid_ingredients: string[] = [];
  if (g.includes("lose") || g.includes("weight")) { kcal_min = 350; kcal_max = 550; protein_g_min = 25; }
  if (g.includes("muscle") || g.includes("bulk") || g.includes("protein")) { kcal_min ??= 450; kcal_max ??= 750; protein_g_min = Math.max(protein_g_min ?? 0, 30); }
  if (g.includes("vitamin c") || g.includes("immune")) focus_micronutrients.push("vitamin C");
  return {
    kcal_min, kcal_max, protein_g_min, focus_micronutrients,
    include_ingredients: Array.from(new Set(prefs)),
    avoid_ingredients,
    rationale: "Heuristic fallback.",
    source: "fallback" as const,
  };
}

export async function POST(req: Request) {
  try {
    const { goal, prefs } = await req.json();
    if (!goal || !Array.isArray(prefs)) {
      return NextResponse.json({ error: "Missing goal or prefs" }, { status: 400 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    const baseURL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model  = process.env.MODEL_ID || "gpt-3.5-turbo";

    if (process.env.MOCK_AI === "1" || !apiKey) {
      return NextResponse.json(localParse(goal, prefs));
    }

    const client = new OpenAI({ apiKey, baseURL });

    // Log to server console so you can see what’s used
    console.log("[parse-goal] baseURL:", baseURL, "model:", model, "keylen:", apiKey?.length);

    const completion = await client.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: "Return ONLY JSON, no commentary." },
        {
          role: "user",
          content:
`Goal: ${goal}
Preferred foods (lowercase, underscores): ${prefs.join(", ")}
Return JSON with keys:
kcal_min (number|null), kcal_max (number|null), protein_g_min (number|null),
focus_micronutrients (string[]), include_ingredients (string[]), avoid_ingredients (string[]), rationale (string)`,
        },
      ],
    });

    const text = completion.choices?.[0]?.message?.content || "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      const s = text.indexOf("{"), e = text.lastIndexOf("}");
      if (s !== -1 && e !== -1 && e > s) parsed = JSON.parse(text.slice(s, e + 1));
      else throw new Error("Model did not return JSON");
    }

    const include_ingredients = Array.from(new Set([...(parsed.include_ingredients ?? []), ...prefs]));
    return NextResponse.json({ ...parsed, include_ingredients, source: "llm" });
  } catch (err: any) {
    // Show the real reason so we can fix it quickly
    const detail = err?.response?.data || err?.message || String(err);
    console.error("[parse-goal] error:", detail);
    return NextResponse.json({ ...localParse("", []), error: "LLM error", detail }, { status: 200 });
  }
}
