import type { APIRoute } from "astro";
import { S3_BUCKET_NAME } from "astro:env/server";
import { ALLOWED_IMAGE_TYPES, MAX_SIZE } from "@/constants";
import { s3, storageObjectExists } from "@/lib/s3";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireAdmin } from "@/lib/api/requireAdmin";

export const POST: APIRoute = (async ({ request, locals }) => {
  requireAdmin(locals);

  let body: {
    mode?: unknown;
    fileName?: unknown;
    contentType?: unknown;
    expectedSize?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  if (
    (body.mode !== "images" && body.mode !== "pdf") ||
    typeof body.fileName !== "string" ||
    typeof body.contentType !== "string" ||
    typeof body.expectedSize !== "number"
  ) {
    return Response.json(
      { error: "Некорректные данные запроса" },
      { status: 400 },
    );
  }

  const isPdf = body.mode === "pdf";
  if (
    (isPdf &&
      (body.contentType !== "application/pdf" ||
        !body.fileName.toLowerCase().endsWith(".pdf"))) ||
    (!isPdf && !ALLOWED_IMAGE_TYPES.has(body.contentType))
  ) {
    return Response.json(
      { error: "Формат файла не поддерживается" },
      { status: 400 },
    );
  }

  if (body.expectedSize <= 0) {
    return Response.json(
      {
        error: `Файл не имеет размера — ${body.expectedSize / 1024 / 1024}мб`,
      },
      { status: 400 },
    );
  }

  if (body.expectedSize > MAX_SIZE) {
    return Response.json(
      {
        error: `Файл слишком большой — ${body.expectedSize / 1024 / 1024}мб больше чем максимальный допустимый размер ${MAX_SIZE / 1024 / 1024}мб`,
      },
      { status: 400 },
    );
  }

  //the default slash in PDFs is updated to be a special
  // character slash that does not break the timeweb s3 file format
  // (normal slash either makes a folder or is converted to ":")
  const fileName = (
    isPdf ? body.fileName.replace(/\s*\/\s*/g, "／") : body.fileName
  )
    .split(/[\\/]/)
    .at(-1);

  if (!fileName) {
    return Response.json({ error: "Некорректное имя файла" }, { status: 400 });
  }

  const key = isPdf ? `pdfs/${fileName}` : `images/staging/${fileName}`;

  if (isPdf && (await storageObjectExists(key))) {
    return Response.json(
      { error: "PDF-файл с таким именем уже существует" },
      { status: 409 },
    );
  }
  const command = new PutObjectCommand({
    Bucket: S3_BUCKET_NAME,
    Key: key,
    ContentType: body.contentType,
    //it does not seem to work with AES256 — double check with timeweb dos
    // ServerSideEncryption: "AES256",
    //TODO: what are these? are they needed?
    // ACL: "private"
    // Body: createReadStream(localUploadPath),
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 60 * 5 }); // 5 минут

  return Response.json({ uploadUrl, key });
  //TODO: why not this format below?
  // return new Response(
  //   JSON.stringify({
  //     url,
  //   }),
  //   {
  //     status: 200,
  //   },
  // );
}) satisfies APIRoute;
