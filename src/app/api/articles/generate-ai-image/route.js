import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { requireAdmin } from "@/lib/adminGuard";
import { generateImage, imageBrief } from "@/lib/openaiImages";

// Generation takes ~15–30 s (see src/lib/openaiImages.js).
export const maxDuration = 60;

// Configure Cloudinary
cloudinary.config({
    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function POST(req) {
    // Admins and editors only — each call costs money and changes the article.
    const auth = requireAdmin(req);
    if (auth instanceof NextResponse) return auth;

    try {
        const { articleId, simplifiedText } = await req.json();

        if (!articleId || !simplifiedText) {
            return NextResponse.json(
                { success: false, message: "Missing articleId or simplifiedText" },
                { status: 400 }
            );
        }

        // ------------------------------
        // 1️⃣ Generate AI IMAGE (model: src/lib/openaiImages.js)
        // ------------------------------
        const prompt = `
Create a clean, high-quality scientific illustration based on the following text:

"${imageBrief(simplifiedText)}"

IMPORTANT:
- Do NOT include text in the image.
- Style should match NF Simplified's existing illustration style.
- The image should be informative, modern, and visually clean.
- Medium-quality tier.
`;

        const { b64: base64Image } = await generateImage(prompt, { size: "1536x1024" });

        // ------------------------------
        // 2️⃣ Upload to Cloudinary
        // ------------------------------
        const uploadResult = await cloudinary.uploader.upload(
            `data:image/png;base64,${base64Image}`,
            {
                folder: "article-images",
                use_filename: true,
                unique_filename: true,
            }
        );

        const cloudinaryUrl = uploadResult.secure_url;

        // ------------------------------
        // 3️⃣ Update article in DB (PATCH)
        // ------------------------------
        const patchResult = await fetch(
            `${process.env.APIHOSTNAME}/api/articles/${articleId}`,
            {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ imageUrl: cloudinaryUrl }),
            }
        );

        const updatedArticle = await patchResult.json();

        // ------------------------------
        // 4️⃣ Return Response
        // ------------------------------
        return NextResponse.json({
            success: true,
            imageUrl: cloudinaryUrl,
            article: updatedArticle.article,
        });

    } catch (err) {
        console.error("AI IMAGE GENERATION ERROR:", err);
        return NextResponse.json(
            { success: false, message: "Failed to generate AI image" },
            { status: 500 }
        );
    }
}