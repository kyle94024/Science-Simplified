/**
 * Article illustrations from the OpenAI Images API — shared by the image
 * routes. Server-only.
 *
 * OpenAI retires image models on a schedule (gpt-image-1 on 2026-10-23,
 * gpt-image-1.5 on 2026-12-01; dates at platform.openai.com/docs/deprecations).
 * IMAGE_MODELS are tried in order: when OpenAI says one no longer exists, the
 * next is used and a warning is logged, so a retirement doesn't break the
 * "Generate image" button — but update the list when you see that warning.
 * OPENAI_IMAGE_MODEL (env) is tried first when set.
 */
export const IMAGE_MODELS = [
    "gpt-image-2.6-flare", // ~16 s at 1536x1024 (Dec 2026)
    "gpt-image-2.6-sunburst", // more detailed, ~2x slower
    "gpt-image-2.5-flare",
];

/** OpenAI's answer for a model it doesn't have (retired, renamed or never existed). */
function isUnavailableModel(status, error) {
    return (
        status === 404 ||
        error?.code === "model_not_found" ||
        (error?.param === "model" && /does not exist|not found|deprecated|retired|no longer/i.test(error?.message || ""))
    );
}

/**
 * Generate one image; resolves to { b64, model } (b64 = PNG as base64).
 * Throws on failure, with the OpenAI response on `err.detail`.
 */
export async function generateImage(prompt, { size = "1536x1024" } = {}) {
    if (!process.env.OPENAI_API_KEY) throw new Error("OpenAI API key not configured");
    const models = [...new Set([process.env.OPENAI_IMAGE_MODEL, ...IMAGE_MODELS].filter(Boolean))];

    let unavailable = null;
    for (const model of models) {
        const res = await fetch("https://api.openai.com/v1/images/generations", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({ model, prompt, size }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
            const b64 = data?.data?.[0]?.b64_json;
            if (!b64) throw Object.assign(new Error("No image returned from OpenAI"), { detail: data });
            if (unavailable) console.warn(`[images] used ${model}; update IMAGE_MODELS in src/lib/openaiImages.js`);
            return { b64, model };
        }
        if (isUnavailableModel(res.status, data?.error)) {
            console.warn(`[images] ${model} is not available: ${data?.error?.message || res.status}`);
            unavailable = data;
            continue;
        }
        throw Object.assign(new Error(data?.error?.message || `OpenAI image error ${res.status}`), { detail: data });
    }
    throw Object.assign(new Error("None of the configured image models is available"), { detail: unavailable });
}

/** Article text (often HTML) as a short plain-text brief for an image prompt. */
export function imageBrief(text, maxLength = 4000) {
    const plain = String(text ?? "")
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
    return plain.length > maxLength ? plain.slice(0, maxLength).replace(/\s+\S*$/, "") + "…" : plain;
}
