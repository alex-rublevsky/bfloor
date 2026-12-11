import {
  S3_URL,
  S3_REGION,
  S3_ACCESS_KEY,
  S3_SECRET_ACCESS_KEY,
} from "astro:env/server";
import { S3Client } from "@aws-sdk/client-s3";

export const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const MAX_SIZE = Number(12 * 1024 * 1024); //12mb

let client: S3Client | undefined;

export function getStorageClient(): S3Client {
  if (!client) {
    client = new S3Client({
      region: S3_REGION,
      endpoint: S3_URL,
      forcePathStyle: true,
      credentials: {
        accessKeyId: S3_ACCESS_KEY,
        secretAccessKey: S3_SECRET_ACCESS_KEY,
      },
    });
  }

  return client;
}

export const s3 = getStorageClient();
