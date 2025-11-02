// app/lib/reminders.ts
export type Grocery = { label: string; grams?: number };

function pad(n: number) { return String(n).padStart(2, "0"); }
function toUTC(dt: Date) {
    return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth()+1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00Z`;
}

export function downloadICS(
    title: string,
    description: string,
    frequency: "3d"|"7d"|"none" = "7d",
    firstAt: Date = new Date(),
) {
    // default: remind at 18:00 UTC today or next day
    const start = new Date(firstAt);
    if (start.getHours() === 0) start.setHours(18, 0, 0, 0);
    const DTSTART = toUTC(start);

    const RRULE =
        frequency === "3d" ? "RRULE:FREQ=DAILY;INTERVAL=3" :
            frequency === "7d" ? "RRULE:FREQ=WEEKLY;INTERVAL=1" :
                ""; // single reminder

    const uid = Math.random().toString(36).slice(2) + "@lifely";
    const now = toUTC(new Date());
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Lifely//Groceries//EN",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${now}`,
        `DTSTART:${DTSTART}`,
        ...(RRULE ? [RRULE] : []),
        `SUMMARY:${escapeICS(title)}`,
        `DESCRIPTION:${escapeICS(description)}`,
        "END:VEVENT",
        "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([lines], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "groceries-reminder.ics";
    a.click();
    URL.revokeObjectURL(url);
}

function escapeICS(s: string) {
    return String(s).replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function buildMailto(list: Grocery[], to = "", subject = "Grocery List") {
    const body = list.map(g => `• ${g.label}${g.grams ? ` — ${Math.round(g.grams)}g` : ""}`).join("\n");
    return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function sendDiscord(list: Grocery[], webhook: string, header = "**Grocery List**") {
    const content = [header, ...list.map(g => `- ${g.label}${g.grams ? ` — ${Math.round(g.grams)}g` : ""}`)].join("\n");
    const res = await fetch("/api/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "discord", discordWebhook: webhook, list, message: content }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) throw new Error(data?.error || "Failed to send Discord reminder");
    return true;
}
