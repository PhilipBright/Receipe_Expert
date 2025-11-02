// app/api/budget-range/route.ts
import { NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const PANTRY = new Set(["salt","pepper","oil","olive_oil","water","herbs","garlic","lemon_juice"]);
const norm = (s: string) => String(s || "").toLowerCase().trim().replaceAll(" ", "_");

type PlanDay = {
    date: string;
    mealType: "Breakfast"|"Lunch"|"Dinner"|"Snack";
    plan: {
        title: string;
        why: string;
        ingredients: { label: string; grams: number; estimatedCostGBP?: number }[];
        steps: string[];
    };
    macros: { totals: { kcal: number; protein: number; carbs: number; fat: number } };
    budget: { estimatedTotalGBP: number };
};

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const goal: string = body.goal ?? "";
        const days: number = Math.max(1, Math.min(30, Number(body.days) || 7));
        const totalBudgetGBP: number = Math.max(1, Number(body.totalBudgetGBP) || 35);
        const dailyMealTypes: string[] = Array.isArray(body.dailyMealTypes) && body.dailyMealTypes.length
            ? body.dailyMealTypes : ["Breakfast","Lunch","Dinner"];
        const allowPantry: boolean = body.allowPantry !== false;

        // Derived targets
        const perDayBudget = totalBudgetGBP / days;
        const perMealBudget = perDayBudget / Math.max(1, dailyMealTypes.length);
        const softUpper = perMealBudget * 2.0;
        const hardUpper = perMealBudget * 3.0;

        const pantryLine = allowPantry
            ? "You MAY use ONLY these pantry basics: salt, pepper, oil/olive oil, water, herbs, garlic, lemon juice."
            : "You may NOT use any pantry items.";

        const prompt = `
You are a strict multi-day UK meal planner under a total budget.

Context:
- User goal: ${goal}
- Days: ${days}
- Meals per day: ${dailyMealTypes.join(", ")}
- Total budget: £${totalBudgetGBP.toFixed(2)} (for ALL days and meals)
- Target per-day ≈ £${perDayBudget.toFixed(2)}, per-meal ≈ £${perMealBudget.toFixed(2)}
${pantryLine}

Rules:
- For each day and meal, include 3–8 ingredients (grams + estimatedCostGBP).
- Use typical UK supermarket prices, avoid luxury/unrealistic pricing.
- Try to keep each meal near £${perMealBudget.toFixed(2)} (±50% ok), cap around £${softUpper.toFixed(2)} when possible.
- Never invent ingredients outside the pantry list if pantry is allowed; otherwise no pantry at all.
- Provide rough macros per meal.
- Keep weekday cooking simple (10–25 min).

Return STRICT JSON only:
{
  "days": [
    {
      "date": "YYYY-MM-DD",
      "mealType": "Breakfast|Lunch|Dinner|Snack",
      "plan": {
        "title": "string",
        "why": "string",
        "ingredients": [
          { "label": "string", "grams": number, "estimatedCostGBP": number }
        ],
        "steps": ["string"]
      },
      "macros": { "totals": { "kcal": number, "protein": number, "carbs": number, "fat": number } },
      "budget": { "estimatedTotalGBP": number }
    }
  ],
  "summary": {
    "estimatedTotalGBP": number,
    "avgPerDayGBP": number
  }
}
No extra text.
`;

        const comp = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            temperature: 0.25,
            response_format: { type: "json_object" },
            messages: [{ role: "user", content: prompt }],
        });

        const raw = comp.choices?.[0]?.message?.content ?? "{}";
        const parsed = JSON.parse(raw);

        // Sanitize & normalize
        const cleanDays: PlanDay[] = (parsed?.days || []).map((d: any) => {
            const ing = (d?.plan?.ingredients || [])
                .map((x: any) => ({
                    label: norm(x?.label),
                    grams: Math.max(1, Math.round(Number(x?.grams) || 0)),
                    estimatedCostGBP: Math.max(0, Number(x?.estimatedCostGBP) || 0),
                }))
                .filter((x: any) => allowPantry || !PANTRY.has(x.label));

            // cap per-meal absurd totals
            let mealCost = ing.reduce((s: number, x: any) => s + (x.estimatedCostGBP || 0), 0);
            mealCost = Math.min(mealCost, hardUpper);
            mealCost = Math.round(mealCost * 100) / 100;

            return {
                date: d?.date || "",
                mealType: (d?.mealType || "Dinner") as PlanDay["mealType"],
                plan: {
                    title: d?.plan?.title || "Meal",
                    why: d?.plan?.why || "",
                    ingredients: ing,
                    steps: Array.isArray(d?.plan?.steps) ? d.plan.steps : [],
                },
                macros: {
                    totals: {
                        kcal: Math.round(Number(d?.macros?.totals?.kcal) || 0),
                        protein: Math.round(Number(d?.macros?.totals?.protein) || 0),
                        carbs: Math.round(Number(d?.macros?.totals?.carbs) || 0),
                        fat: Math.round(Number(d?.macros?.totals?.fat) || 0),
                    },
                },
                budget: { estimatedTotalGBP: mealCost },
            };
        });

        // Totals & groceries
        const estimatedTotalGBP = Math.round(
            cleanDays.reduce((s, d) => s + (d.budget.estimatedTotalGBP || 0), 0) * 100
        ) / 100;

        const groceriesMap = new Map<string, number>();
        for (const d of cleanDays) {
            for (const it of d.plan.ingredients) {
                groceriesMap.set(it.label, (groceriesMap.get(it.label) || 0) + it.grams);
            }
        }
        const groceries = [...groceriesMap.entries()]
            .map(([label, grams]) => ({ label, grams: Math.round(grams) }))
            .sort((a, b) => a.label.localeCompare(b.label));

        return NextResponse.json({
            days: cleanDays,
            summary: {
                estimatedTotalGBP,
                avgPerDayGBP: Math.round((estimatedTotalGBP / Math.max(1, days)) * 100) / 100,
            },
            GROCERIES_NOTE: "This is a consolidated sum across all days/meals.",
            groceries,
            budgetTargets: {
                totalBudgetGBP,
                perDayBudget: Math.round(perDayBudget * 100) / 100,
                perMealBudget: Math.round(perMealBudget * 100) / 100,
            },
        });
    } catch (e: any) {
        console.error("budget-range error:", e?.message || e);
        return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
    }
}
