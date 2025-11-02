import { NextResponse } from "next/server";
import OpenAI from "openai";

const SYS = `You are a certified nutrition expert.
Given a list of foods with amounts in grams, estimate macronutrients realistically.
For each item, output:
- kcal (calories)
- protein (g)
- carbs (g)
- fat (g)
Also return total sums.
Return STRICT JSON only:

{
  "perItem": [ { "label": "string", "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number } ],
  "totals": { "kcal": number, "protein": number, "carbs": number, "fat": number }
}

Do not include text outside JSON.
Use typical food composition values for each ingredient.
`;

export async function POST(req) {
    try {
        const { items } = await req.json();
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            temperature: 0.3,
            messages: [
                { role: "system", content: SYS },
                { role: "user", content: `Items: ${JSON.stringify(items)}` },
            ],
            response_format: { type: "json_object" },
        });

        const text = completion.choices[0].message.content;
        const data = JSON.parse(text);
        return NextResponse.json(data);
    } catch (e) {
        console.error("Macro AI error:", e);
        return NextResponse.json({ error: String(e) }, { status: 500 });
    }
}
