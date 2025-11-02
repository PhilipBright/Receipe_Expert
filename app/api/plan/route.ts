import { NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const PANTRY = new Set(["salt","pepper","oil","olive_oil","water","herbs","garlic","lemon_juice"]);

export async function POST(req: Request) {
    const { goal, items = [], note = "", allowPantry = true, requireAll = false } = await req.json();

    const inv = items.map((i: any) => ({ label: String(i.label).toLowerCase(), grams: Number(i.grams) || 0 }))
        .filter((i: any) => i.label && i.grams > 0);

    const allowed = new Set(inv.map(i => i.label));
    const pantryLine = allowPantry
        ? "You MAY also use BASIC pantry items only: salt, pepper, oil/olive oil, water, herbs, garlic, lemon juice."
        : "You MAY NOT use any pantry items at all.";

    const mustUse = requireAll
        ? "You MUST use 100% of the listed ingredients. Do NOT omit any."
        : "Use only the most relevant of the listed ingredients.";

    const inventoryText = inv.map(i => `${i.label} (${i.grams}g)`).join(", ");

    const prompt = `
I am building a strict meal planner.

User goal: ${goal}
User inventory (label · grams): ${inventoryText}
${mustUse}
${pantryLine}
NEVER introduce ingredients that are not in the inventory or the allowed pantry list.
If feedback is provided, apply it. Feedback: "${note || "(none)"}"

Return STRICT JSON:
{
  "plan": {
    "title": "string",
    "why": "string",
    "ingredients": [{"label":"string","grams":number}],
    "steps": ["string"]
  },
  "macros": {"totals":{"kcal":number,"protein":number,"carbs":number,"fat":number}},
  "_unused": []
}
Numbers may be rough estimates.
`;

    try {
        const comp = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" },
            temperature: 0.4,
        });

        const raw = comp.choices?.[0]?.message?.content ?? "{}";
        const data = JSON.parse(raw);

        // --- Sanitize: only inventory + pantry allowed
        const used = new Set<string>();
        const filtered = (data?.plan?.ingredients || []).filter((x: any) => {
            const lbl = String(x?.label || "").toLowerCase().replaceAll(" ", "_");
            if (!lbl) return false;
            const ok = allowed.has(lbl) || (allowPantry && PANTRY.has(lbl));
            if (ok) used.add(lbl);
            return ok;
        });

        // If requireAll, ensure all inventory items are present
        if (requireAll) {
            for (const i of inv) {
                if (!used.has(i.label)) {
                    filtered.push({ label: i.label, grams: i.grams }); // add missing back
                    used.add(i.label);
                }
            }
        }

        // write back sanitized list
        if (!data.plan) data.plan = {};
        data.plan.ingredients = filtered;

        // compute _unused from inventory
        data._unused = inv.map(i => i.label).filter(lbl => !used.has(lbl));

        return NextResponse.json(data);
    } catch (e: any) {
        console.error(e);
        return NextResponse.json({ error: e.message || "planning failed" }, { status: 500 });
    }
}
