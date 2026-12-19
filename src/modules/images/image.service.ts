const IMGBB_UPLOAD_URL = "https://api.imgbb.com/1/upload";

function getUploadedImageUrl(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || !("data" in payload)) return null;
  const data = payload.data;
  if (typeof data !== "object" || data === null || !("url" in data) || typeof data.url !== "string") {
    return null;
  }

  try {
    const imageUrl = new URL(data.url);
    return imageUrl.protocol === "https:" ? imageUrl.toString() : null;
  } catch {
    return null;
  }
}

export async function uploadImageToImgbb(image: Buffer, apiKey: string): Promise<string> {
  const url = new URL(IMGBB_UPLOAD_URL);
  url.searchParams.set("key", apiKey);

  const formData = new FormData();
  formData.set("image", image.toString("base64"));
  const response = await fetch(url, {
    method: "POST",
    body: formData,
    signal: AbortSignal.timeout(20_000),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("ImgBB returned an invalid response.");
  }

  const imageUrl = getUploadedImageUrl(payload);
  if (!response.ok || !imageUrl) {
    throw new Error("ImgBB rejected the uploaded image.");
  }
  return imageUrl;
}
