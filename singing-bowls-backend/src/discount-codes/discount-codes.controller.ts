import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DiscountCodesService } from './discount-codes.service';
import { CreateDiscountCodeDto, UpdateDiscountCodeDto, ValidateDiscountCodeDto } from './dto/discount-code.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';

@ApiTags('discount-codes')
@Controller('discount-codes')
export class DiscountCodesController {
  constructor(private readonly service: DiscountCodesService) {}

  // ─── Public: validate a code (requires auth to check per-user limits) ───

  @Post('validate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Validate a discount code for the cart' })
  async validate(@Body() dto: ValidateDiscountCodeDto, @Request() req: any) {
    const userId = req.user?.id || req.user?.sub;
    return this.service.validate(dto.code, dto.subtotal, userId);
  }

  // ─── Admin CRUD ─────────────────────────────────────────────

  @Get()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all discount codes (admin)' })
  async findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get a single discount code (admin)' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new discount code (admin)' })
  async create(@Body() dto: CreateDiscountCodeDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a discount code (admin)' })
  async update(@Param('id') id: string, @Body() dto: UpdateDiscountCodeDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a discount code (admin)' })
  async remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
