// src/app/api/images/generate/route.js
import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { requireAdmin } from "@/lib/adminGuard";
import { generateImage, imageBrief } from "@/lib/openaiImages";

// Generation takes ~15–30 s (see src/lib/openaiImages.js).
export const maxDuration = 60;

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Helper to upload base64 buffer to Cloudinary
async function uploadBufferToCloudinary(base64, publicId) {
  // base64 should be like "data:image/png;base64,AAAA..."
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload(
      base64,
      {
        resource_type: "image",
        public_id: publicId,
        folder: "ai_generated",
        overwrite: true,
        quality: "auto:good",
      },
      (err, result) => {
        if (err) return reject(err);
        resolve(result);
      }
    );
  });
}

export async function POST(req) {
  // Admins and editors only, like the other image routes — each call costs money.
  const auth = requireAdmin(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const { text, articleId } = await req.json();

    if (!text) {
      return NextResponse.json({ error: "Missing text" }, { status: 400 });
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "OpenAI API key not configured" }, { status: 500 });
    }

    // Build prompt — keep it clear, instruct "no text". The article arrives as
    // HTML from the editor; the model only needs its words.
    const prompt = `${imageBrief(text)}\n\nCreate a clean scientific illustration (no text on the image) that visually represents the simplified article above. Minimalistic, clear, high-quality, suitable as a magazine-style cover image.`;

    let b64;
    try {
      ({ b64 } = await generateImage(prompt, { size: "1536x1024" }));
    } catch (err) {
      console.error("OpenAI image error:", err.detail || err);
      return NextResponse.json({ error: "Image generation failed", detail: err.detail || String(err) }, { status: 500 });
    }

    const dataUrl = `data:image/png;base64,${b64}`;

    // Upload to Cloudinary
    const publicId = articleId ? `article_${articleId}_ai` : `article_ai_${Date.now()}`;
    const uploadResult = await uploadBufferToCloudinary(dataUrl, publicId);

    return NextResponse.json({ url: uploadResult.secure_url, public_id: uploadResult.public_id });

  } catch (err) {
    console.error("generate image error:", err);
    return NextResponse.json({ error: "Server error", details: String(err) }, { status: 500 });
  }
}
