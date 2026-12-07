// lib/wixMediaUpload.ts
import { wixAdminClient } from "@/lib/wixAdmin";

export async function uploadPdfToWixMedia(params: {
  pdfBuffer: Buffer;
  fileName: string;
  parentFolderId?: string; // Optional: Wix Media Manager folder ID
}): Promise<{ fileId: string; fileUrl: string }> {
  // 1. Request a one-time signed upload URL using your existing wixAdminClient
  const { uploadUrl } = await wixAdminClient.files.generateFileUploadUrl(
    "application/pdf",
    {
      fileName: params.fileName,
      ...(params.parentFolderId
        ? { parentFolderId: params.parentFolderId }
        : {}),
    }
  );

  if (!uploadUrl) {
    throw new Error("Failed to obtain upload URL from Wix Media Manager");
  }

  // 2. Upload the raw PDF binary buffer to the signed URL
  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf" },
    body: new Uint8Array(params.pdfBuffer),
  });

  if (!uploadResponse.ok) {
    const errorText = await uploadResponse.text();
    throw new Error(
      `Wix Media upload failed (${uploadResponse.status}): ${errorText}`
    );
  }

  const result = await uploadResponse.json();
  return {
    fileId: result.file.id,
    fileUrl: result.file.url,
  };
}