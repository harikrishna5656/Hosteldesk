import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { supabase } from '../db/supabase.js';

const BUCKET = process.env.S3_BUCKET || process.env.SUPABASE_STORAGE_BUCKET || 'tenant-id-proofs';

function getS3Client(): S3Client | null {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION || 'ap-northeast-1';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    forcePathStyle: true,
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function extensionForMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'jpg';
  }
}

export async function uploadIdProof(
  hostelId: string,
  tenantId: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ storagePath: string; mimeType: string }> {
  const ext = extensionForMime(mimeType);
  const storagePath = `aadhaar/${hostelId}/${tenantId}/${Date.now()}.${ext}`;
  const s3 = getS3Client();

  if (s3) {
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: storagePath,
        Body: buffer,
        ContentType: mimeType,
      })
    );
    return { storagePath, mimeType };
  }

  const { error } = await supabase.storage.from(BUCKET).upload(storagePath, buffer, {
    contentType: mimeType,
    upsert: true,
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  return { storagePath, mimeType };
}

export async function getIdProofSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string> {
  const s3 = getS3Client();
  if (s3) {
    return getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: BUCKET, Key: storagePath }),
      { expiresIn: expiresInSeconds }
    );
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to generate signed ID proof URL');
  }
  return data.signedUrl;
}

export async function deleteIdProof(storagePath: string): Promise<void> {
  if (!storagePath) return;
  const s3 = getS3Client();
  if (s3) {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: storagePath }));
    return;
  }
  const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
  if (error) {
    throw new Error(`Storage delete failed: ${error.message}`);
  }
}
