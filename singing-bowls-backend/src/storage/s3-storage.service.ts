import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as AWS from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import {
  StorageService,
  StoredFile,
  UploadInput,
  UPLOADS_PREFIX,
} from './storage.service';

/**
 * AWS S3 (and S3-compatible) storage implementation.
 *
 * Works with real AWS S3 out of the box. To target an S3-compatible service
 * (Cloudflare R2, MinIO, DigitalOcean Spaces) set `AWS_S3_ENDPOINT` — no code change.
 * Credentials are optional: when omitted, the SDK uses the instance/task IAM role.
 */
@Injectable()
export class S3StorageService extends StorageService {
  private readonly logger = new Logger(S3StorageService.name);
  private readonly s3: AWS.S3;
  private readonly bucket: string;
  private readonly endpoint?: string;
  private readonly publicBaseUrl?: string;
  private readonly objectAcl?: string;
  private readonly uploadFolder: string;

  constructor(private readonly config: ConfigService) {
    super();
    const accessKeyId = config.get<string>('AWS_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>('AWS_SECRET_ACCESS_KEY');
    this.endpoint = config.get<string>('AWS_S3_ENDPOINT') || undefined;

    this.s3 = new AWS.S3({
      ...(accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : {}),
      region: config.get('AWS_REGION'),
      ...(this.endpoint ? { endpoint: this.endpoint, s3ForcePathStyle: true } : {}),
    });
    this.bucket = config.get('AWS_S3_BUCKET');
    // Optional CDN / custom host for building public URLs; falls back to the S3 location.
    this.publicBaseUrl = config.get<string>('MEDIA_UPLOAD_BASE_URL') || undefined;
    // Optional object ACL. Omitted by default: modern buckets disable ACLs (and a sent
    // ACL then errors). Set AWS_S3_OBJECT_ACL=public-read only for ACL-enabled buckets.
    this.objectAcl = config.get<string>('AWS_S3_OBJECT_ACL') || undefined;
    // Key prefix for uploads. Defaults under "products/" so uploads land in the same
    // bucket area as the existing seeded media and inherit its public access. The path
    // still contains the "uploads/" marker so isManaged() can recognise app uploads.
    this.uploadFolder = (
      config.get<string>('STORAGE_UPLOAD_FOLDER') || `products/${UPLOADS_PREFIX}`
    ).replace(/^\/+|\/+$/g, '');
  }

  async upload(input: UploadInput, folder?: string): Promise<StoredFile> {
    const ext = (path.extname(input.originalName) || '').replace('.', '').toLowerCase() || 'bin';
    const key = `${folder || this.uploadFolder}/${uuidv4()}.${ext}`;

    const result = await this.s3
      .upload({
        Bucket: this.bucket,
        Key: key,
        Body: input.buffer,
        ContentType: input.mimeType,
        ...(this.objectAcl ? { ACL: this.objectAcl } : {}),
      })
      .promise();

    const url = this.publicBaseUrl
      ? `${this.publicBaseUrl.replace(/\/$/, '')}/${key}`
      : result.Location;

    return { url, key };
  }

  async delete(url: string): Promise<void> {
    if (!this.isManaged(url)) return;
    const key = this.keyFromUrl(url);
    if (!key) return;
    try {
      await this.s3.deleteObject({ Bucket: this.bucket, Key: key }).promise();
    } catch (e) {
      this.logger.warn(
        `Failed to delete "${key}" from S3: ${e instanceof Error ? e.message : e}`,
      );
    }
  }

  isManaged(url: string): boolean {
    return !!url && url.includes(`/${UPLOADS_PREFIX}/`);
  }

  /**
   * Extract the full object key from a public URL. Handles virtual-hosted AWS URLs
   * (`https://bucket.s3.region.amazonaws.com/<key>`), path-style S3-compatible
   * endpoints where the bucket is the first path segment, and a custom CDN host.
   */
  private keyFromUrl(url: string): string | null {
    try {
      let pathname = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '');
      if (pathname === this.bucket) return null;
      if (pathname.startsWith(`${this.bucket}/`)) {
        pathname = pathname.substring(this.bucket.length + 1);
      }
      return pathname || null;
    } catch {
      return null;
    }
  }
}
