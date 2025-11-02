// app/api/remind/route.ts
import { NextResponse } from "next/server";

type ReminderInput = {
    list: { label: string; grams?: number }[]; // grocery items
    channel?: "discord"|"mailto"|"none";
    discordWebhook?: string; // required if channel=discord
    emailTo?: string;        // optional for mailto
    subject?: string;        // optional
    message?: string;        // optional
    frequency?: "3d"|"7d"|"none";
};

function buildMarkdown(list: ReminderInput["list"]) {
    const lines = ["**Grocery List**"];
    for (const it of list) {
        const qty = typeof it.grams === "number" ? ` — ${Math.round(it.grams)}g` : "";
        lines.push(`- ${it.label}${qty}`);
    }
    return lines.join("\n");
}

export async function POST(req: Request) {
    try {
        const body = (await req.json()) as ReminderInput;
        const text = body.message || buildMarkdown(body.list || []);

        if (body.channel === "discord") {
            const url = body.discordWebhook;
            if (!url) return NextResponse.json({ error: "Missing discordWebhook" }, { status: 400 });
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: text }),
            });
            if (!res.ok) {
                const msg = await res.text().catch(() => res.statusText);
                throw new Error(`Discord webhook error: ${res.status} ${msg}`);
            }
            return NextResponse.json({ ok: true, sent: "discord" });
        }

        // mailto & none are client-handled (we return helper URLs)
        return NextResponse.json({
            ok: true,
            mailto: body.emailTo
                ? `mailto:${encodeURIComponent(body.emailTo)}?subject=${encodeURIComponent(body.subject || "Grocery List")}&body=${encodeURIComponent(text)}`
                : null,
        });
    } catch (e: any) {
        return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
    }
}
