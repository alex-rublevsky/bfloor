import type { APIRoute } from "astro";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { S3_BUCKET_NAME } from "astro:env/server";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { s3 } from "@/lib/s3";

export const GET: APIRoute = async ({ locals }) => {
  requireAdmin(locals);

  const prefix = "pdfs/";

  const result = await s3.send(
    // TODO: update to V4?
    new ListObjectsV2Command({
      Bucket: S3_BUCKET_NAME,
      Prefix: prefix,
    }),
  );

  const files = (result.Contents ?? [])
    .map((object) => object.Key)
    .filter(
      (key): key is string =>
        !!key && key.toLowerCase().endsWith(".pdf") && key !== prefix,
    )
    .map((key) => key.slice(prefix.length));

  return Response.json({ files });
};
