import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v4 as uuidv4 } from 'uuid';
import * as fs from 'fs';
import * as path from 'path';
import {
  StorageService,
  StoredFile,
  UploadInput,
  UPLOADS_PREFIX,
} from './storage.service';

/** On-disk uploads directory (served statically at /uploads — see main.ts). */
export const LOCAL_UPLOADS_DIR = path.join(process.cwd(), 'uploads');

/**
 * Local-disk storage for development (and any host with a persistent volume).
 *
 * Lets the whole upload flow work without S3 credentials. Files are written under
 * `<cwd>/uploads` and served at `<PUBLIC_BASE_URL>/uploads/<file>`. NOTE: not suitable
 * for ephemeral/multi-instance hosts (e.g. Render free tier) — use the S3 driver there.
 */
@Injectable()
export class LocalStorageService extends StorageService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly publicBaseUrl: string;

  constructor(private readonly config: ConfigService) {
    super();
    const port = config.get('PORT') || 3000;
    this.publicBaseUrl = (
      config.get<string>('PUBLIC_BASE_URL') || `http://localhost:${port}`
    ).replace(/\/$/, '');
    fs.mkdirSync(LOCAL_UPLOADS_DIR, { recursive: true });
  }

  async upload(input: UploadInput, _folder: string = UPLOADS_PREFIX): Promise<StoredFile> {
    const ext = (path.extname(input.originalName) || '').replace('.', '').toLowerCase() || 'bin';
    const fileName = `${uuidv4()}.${ext}`;
    await fs.promises.writeFile(path.join(LOCAL_UPLOADS_DIR, fileName), input.buffer);

    const key = `${UPLOADS_PREFIX}/${fileName}`;
    const url = `${this.publicBaseUrl}/${UPLOADS_PREFIX}/${fileName}`;
    return { url, key };
  }

  async delete(url: string): Promise<void> {
    if (!this.isManaged(url)) return;
    const fileName = decodeURIComponent(url.substring(url.lastIndexOf('/') + 1));
    try {
      await fs.promises.unlink(path.join(LOCAL_UPLOADS_DIR, fileName));
    } catch (e) {
      this.logger.warn(
        `Failed to delete local file "${fileName}": ${e instanceof Error ? e.message : e}`,
      );
    }
  }

  isManaged(url: string): boolean {
    return !!url && url.includes(`/${UPLOADS_PREFIX}/`);
  }
}
