import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';

/**
 * Automatically promotes users listed in the ADMIN_EMAILS env variable
 * to admin status every time the server starts.
 *
 * Usage: set `ADMIN_EMAILS=alice@example.com,bob@example.com` in .env
 */
@Injectable()
export class AdminBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    private configService: ConfigService,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const raw = this.configService.get<string>('ADMIN_EMAILS');
    if (!raw) {
      return; // No admin emails configured — skip silently
    }

    const emails = raw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    if (emails.length === 0) return;

    this.logger.log(`Checking admin status for: ${emails.join(', ')}`);

    for (const email of emails) {
      try {
        const user = await this.usersRepository.findOne({
          where: { email },
        });

        if (!user) {
          this.logger.warn(
            `Admin bootstrap: user "${email}" not found — register first, then restart the server.`,
          );
          continue;
        }

        if (user.isAdmin) {
          this.logger.log(`✔ "${email}" is already an admin.`);
          continue;
        }

        user.isAdmin = true;
        await this.usersRepository.save(user);
        this.logger.log(`✅ Promoted "${email}" to admin.`);
      } catch (error) {
        this.logger.error(
          `Failed to promote "${email}" to admin: ${error.message}`,
        );
      }
    }
  }
}
