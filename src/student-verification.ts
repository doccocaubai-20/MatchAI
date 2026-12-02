import sharp from "sharp";
import { now } from "./db.js";
import type { Queries } from "./queries.js";

export const STUDENT_IMAGE_LIMIT = 4 * 1024 * 1024;
export const STUDENT_REVIEW_WINDOW = 7 * 86400;
export const STUDENT_IMAGE_TYPES = ["image/jpeg", "image/png"];

export type VerificationDocumentType =
  | "student_card"
  | "enrollment_certificate"
  | "citizen_id";

export function isVerificationDocumentType(
  value: string,
): value is VerificationDocumentType {
  return value === "student_card" || value === "enrollment_certificate" || value === "citizen_id";
}

export async function expireStudentVerifications(c: Queries) {
  await c.run(
    `UPDATE student_verifications SET status='expired',image=NULL
     WHERE status='pending' AND created<=?`,
    now() - STUDENT_REVIEW_WINDOW,
  );
}

export async function prepareStudentImage(input: Buffer, contentType: string) {
  try {
    const image = sharp(input, {
      limitInputPixels: 24_000_000,
      failOn: "warning",
    });
    const metadata = await image.metadata();
    const expected = contentType === "image/jpeg" ? "jpeg" : "png";
    if (metadata.format !== expected || (metadata.pages ?? 1) > 1) return null;
    return await image
      .autoOrient()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
}
