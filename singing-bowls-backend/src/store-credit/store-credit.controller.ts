import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { StoreCreditService } from './store-credit.service';
import { IssueStoreCreditDto } from './dto/store-credit.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';

@ApiTags('store-credit')
@Controller('store-credit')
export class StoreCreditController {
  constructor(private readonly service: StoreCreditService) {}

  // ─── Customer: view own balance + ledger ──────────────────

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user store-credit balance and history' })
  async getMine(@Request() req: any) {
    const userId = req.user?.id || req.user?.sub;
    return this.service.getBalanceAndHistory(userId);
  }

  // ─── Admin: issue store credit (e.g. for a returned item) ──

  @Post('issue')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Issue store credit to a customer (admin)' })
  async issue(@Body() dto: IssueStoreCreditDto, @Request() req: any) {
    const adminId = req.user?.id || req.user?.sub;
    const result = await this.service.issueCredit({
      userId: dto.userId,
      amount: dto.amount,
      reason: 'return_refund',
      orderId: dto.orderId ?? null,
      note: dto.note ?? null,
      createdByAdminId: adminId ?? null,
    });
    return result;
  }
}
