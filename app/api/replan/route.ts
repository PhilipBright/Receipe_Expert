import { NextResponse } from "next/server";
import OpenAI from "openai";

const PANTRY = ["salt","pepper","water","olive oil","oil","herbs","garlic","lemon juice"];
const norm = s => String(s || "").toLowerCase().trim();

function sanitizeAndMark(plan, allowedSet, providedSet, pantrySet) {
    const kept = [];
    const removed = [];
    for (const it of plan?.plan?.ingredients || []) {
        const label = norm(it.label);
        if (allowedSet.has(label)) {
            kept.push({ label, grams: Math.max(1, Math.round(Number(it.grams) || 0)) });
        } else {
            removed.push(label);
        }
    }
    const used = new Set(kept.map(x => x.label));
    const providedOnly = [...providedSet].filter(x => !pantrySet.has(x));
    const unused = providedOnly.filter(x => !used.has(x));

    const out = { ...plan, plan: { ...plan.plan, ingredients: kept }, _unused: unused };
    if (removed.length) out._note = `Removed disallowed: ${removed.join(", ")}.`;
    return out;
}

export async function POST(req) {
    try {
        const { lastPlan, items = [], feedback = "", allowPantry = false, requireAll = false } = await req.json();
        if (!lastPlan) return NextResponse.json({ error: "lastPlan required" }, { status: 400 });
        if (!Array.isArray(items) || items.length === 0) {
            return NextResponse.json({ error: "items array required" }, { status: 400 });
        }

        const provided = new Set(items.map(x => norm(x.label)));
        const pantry = new Set(allowPantry ? PANTRY.map(norm) : []);
        const allowed = new Set([...provided, ...pantry]);

        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

        const RULE = requireAll
            ? "You MUST use every provided ingredient at least once."
            : "Prefer using as many provided ingredients as reasonable. Do NOT invent ingredients outside the allowed list.";

        const SYS = `Revise the meal plan based on feedback. Allowed ingredients only:
${[...allowed].join(", ")}.
${RULE}
Return the same STRICT JSON schema as before.`;

        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            temperature: 0.2,
            response_format: { type: "json_object" },
            messages: [
                { role: "system", content: SYS },
                { role: "user", content: JSON.stringify({ lastPlan, feedback, items }) },
            ],
        });

        const raw = JSON.parse(completion.choices?.[0]?.message?.content?.trim() || "{}");
        const data = sanitizeAndMark(raw, allowed, provided, pantry);
        return NextResponse.json(data);
    } catch (e) {
        console.error("replan error:", e);
        return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
    }
}
