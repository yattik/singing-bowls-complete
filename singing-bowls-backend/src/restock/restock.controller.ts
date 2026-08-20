import {
  Controller,
  Post,
  Body,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { RestockService } from './restock.service';
import { RequestRestockDto } from './dto/request-restock.dto';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

@ApiTags('restock')
@Controller('restock')
@UseGuards(OptionalJwtAuthGuard)
export class RestockController {
  constructor(private readonly restockService: RestockService) {}

  @Post('request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request a notification when an out-of-stock product is restocked',
  })
  @ApiResponse({ status: 200, description: 'Request recorded (email sent, unless throttled)' })
  @ApiResponse({ status: 400, description: 'Invalid input / no email available' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async requestRestock(@Body() dto: RequestRestockDto, @Request() req) {
    // Signed-in shoppers get a true one-click flow: their account email is
    // used automatically, no form field needed. Guests must supply one.
    const email = req.user?.email || dto.email;
    if (!email) {
      throw new BadRequestException('An email address is required.');
    }
    return this.restockService.requestRestock(dto.productId, email, req.user?.id ?? null);
  }
}
