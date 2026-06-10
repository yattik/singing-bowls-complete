import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as AWS from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class MediaService {
  private s3: AWS.S3;
  private bucket: string;

  constructor(private configService: ConfigService) {
    const accessKeyId = configService.get('AWS_ACCESS_KEY_ID');
    const secretAccessKey = configService.get('AWS_SECRET_ACCESS_KEY');

    // Only pass explicit credentials when both are provided. When omitted (e.g.
    // running on ECS/EC2 with an IAM role), the AWS SDK resolves credentials from
    // the instance/task role automatically.
    this.s3 = new AWS.S3({
      ...(accessKeyId && secretAccessKey
        ? { accessKeyId, secretAccessKey }
        : {}),
      region: configService.get('AWS_REGION'),
    });
    this.bucket = configService.get('AWS_S3_BUCKET');
  }

  async uploadFile(
    file: any,
    folder: string = 'products',
  ): Promise<string> {
    const fileExt = file.originalname.split('.').pop();
    const fileName = `${folder}/${uuidv4()}.${fileExt}`;

    const params = {
      Bucket: this.bucket,
      Key: fileName,
      Body: file.buffer,
      ContentType: file.mimetype,
      ACL: 'public-read',
    };

    const result = await this.s3.upload(params).promise();
    return result.Location;
  }

  async deleteFile(fileUrl: string): Promise<void> {
    const key = fileUrl.split('.com/')[1];

    const params = {
      Bucket: this.bucket,
      Key: key,
    };

    await this.s3.deleteObject(params).promise();
  }
}
