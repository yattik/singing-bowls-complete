import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';
import { S3StorageService } from './s3-storage.service';
import { LocalStorageService } from './local-storage.service';

/**
 * Provides the active StorageService implementation, chosen by config:
 *   STORAGE_DRIVER=s3     -> S3 / S3-compatible
 *   STORAGE_DRIVER=local  -> local disk (dev)
 *   (unset)               -> S3 when AWS_S3_BUCKET is configured, else local
 *
 * To add a new provider, implement StorageService and add a branch here — callers
 * (which inject `StorageService`) need no changes.
 */
@Module({
  imports: [ConfigModule],
  providers: [
    S3StorageService,
    LocalStorageService,
    {
      provide: StorageService,
      useFactory: (
        config: ConfigService,
        s3: S3StorageService,
        local: LocalStorageService,
      ): StorageService => {
        const driver = (config.get<string>('STORAGE_DRIVER') || '').toLowerCase();
        if (driver === 's3') return s3;
        if (driver === 'local') return local;
        // Auto-detect: prefer S3 when a bucket is configured (prod), else local (dev).
        return config.get('AWS_S3_BUCKET') ? s3 : local;
      },
      inject: [ConfigService, S3StorageService, LocalStorageService],
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
