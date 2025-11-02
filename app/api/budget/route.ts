// app/api/budget/route.ts
import { NextResponse } from "next/server";
import OpenAI from "openai";

const PANTRY = new Set(["salt","pepper","oil","olive_oil","water","herbs","garlic","lemon_juice"]);
const norm = (s: string) => String(s || "").toLowerCase().trim().replaceAll(" ", "_");

export async function POST(req: Request) {
    try {
        const {
            goal,
            mealType = "Dinner",
            budgetGBP = 20,         // total budget across the whole period
            allowPantry = true,
            days = 3,               // number of days in the period
            mealsPerDay = 3,        // used to derive a realistic per-meal target
        } = await req.json();

        // Guard rails
        const safeDays = Math.max(1, Math.min(30, Number(days) || 1));
        const safeMealsPerDay = Math.max(1, Math.min(6, Number(mealsPerDay) || 3));
        const safeBudget = Math.max(1, Number(budgetGBP) || 20);

        // Derived budgets
        const perDayBudget = safeBudget / safeDays;
        const perMealBudget = perDayBudget / safeMealsPerDay;

        const pantryLine = allowPantry
            ? "You MAY use ONLY these pantry basics: salt, pepper, oil/olive oil, water, herbs, garlic, lemon juice."
            : "You MAY NOT use any pantry items.";

        const prompt = `
You are a frugal UK meal planner creating ONE ${mealType} that fits a realistic budget.

Context:
- User goal: ${goal}
- Period: ${safeDays} day(s)
- Total budget for the whole period: £${safeBudget.toFixed(2)}
- Meals per day: ${safeMealsPerDay}
- Target per-meal budget: about £${perMealBudget.toFixed(2)} (NOT per ingredient)
${pantryLine}

Rules:
- Keep the ingredient list small (3–8 items), realistic grams.
- Use typical UK supermarket prices. DO NOT use luxury pricing.
- NEVER include ingredients outside the pantry list above (if pantry allowed).
- If pantry is NOT allowed, do not include pantry items.
- Output one meal plan only, with a single meal's cost close to £${perMealBudget.toFixed(2)} (±50% is okay).
- Provide rough macros for the meal.

Return STRICT JSON only:
{
  "plan": {
    "title": "string",
    "why": "string",
    "ingredients": [
      { "label": "string", "grams": number, "unitPriceGBP": number, "estimatedCostGBP": number }
    ],
    "steps": ["string"]
  },
  "macros": { "totals": { "kcal": number, "protein": number, "carbs": number, "fat": number } },
  "budget": {
    "limitGBP": number,          // total budget across ${safeDays} day(s)
    "days": number,
    "mealsPerDay": number,
    "targetPerMealGBP": number,  // ≈ £${perMealBudget.toFixed(2)}
    "estimatedMealGBP": number   // cost of THIS meal only
  }
}
Ensure numbers are reasonable. No text outside JSON.
`;

        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        const comp = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            temperature: 0.25,
            response_format: { type: "json_object" },
            messages: [{ role: "user", content: prompt }],
        });

        const raw = comp.choices?.[0]?.message?.content ?? "{}";
        const data = JSON.parse(raw);

        // --- sanitize & enforce pantry rules
        const kept = (data?.plan?.ingredients || [])
            .map((it: any) => ({
                label: norm(it?.label),
                grams: Math.max(1, Math.round(Number(it?.grams) || 0)),
                unitPriceGBP: Math.max(0, Number(it?.unitPriceGBP) || 0),
                estimatedCostGBP: Math.max(0, Number(it?.estimatedCostGBP) || 0),
            }))
            .filter((it: any) => {
                if (!it.label) return false;
                if (!allowPantry && PANTRY.has(it.label)) return false;
                return true;
            });

        const estimatedMealGBP = Math.round(kept.reduce((s, x) => s + (x.estimatedCostGBP || 0), 0) * 100) / 100;

        data.plan = data.plan || {};
        data.plan.ingredients = kept;

        data.budget = {
            limitGBP: Number(safeBudget),
            days: safeDays,
            mealsPerDay: safeMealsPerDay,
            targetPerMealGBP: Math.round(perMealBudget * 100) / 100,
            estimatedMealGBP,
        };

        // Coerce macros totals to ints
        if (!data.macros) data.macros = { totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 } };
        const t = data.macros.totals || {};
        data.macros.totals = {
            kcal: Math.round(Number(t.kcal) || 0),
            protein: Math.round(Number(t.protein) || 0),
            carbs: Math.round(Number(t.carbs) || 0),
            fat: Math.round(Number(t.fat) || 0),
        };

        return NextResponse.json(data);
    } catch (e: any) {
        console.error("budget error:", e?.message || e);
        return NextResponse.json({
            plan: {
                title: "Fallback chicken rice bowl",
                why: "Affordable, high-protein, simple.",
                ingredients: [
                    { label: "chicken_breast", grams: 180, unitPriceGBP: 0.01, estimatedCostGBP: 1.6 },
                    { label: "brown_rice", grams: 150, unitPriceGBP: 0.003, estimatedCostGBP: 0.45 },
                    { label: "broccoli", grams: 120, unitPriceGBP: 0.004, estimatedCostGBP: 0.48 },
                ],
                steps: ["Cook rice", "Pan-sear chicken", "Steam broccoli", "Serve bowl"],
            },
            macros: { totals: { kcal: 650, protein: 45, carbs: 70, fat: 18 } },
            budget: {
                limitGBP: 20, days: 3, mealsPerDay: 3,
                targetPerMealGBP: 2.22, estimatedMealGBP: 2.53
            }
        }, { status: 200 });
    }
}
