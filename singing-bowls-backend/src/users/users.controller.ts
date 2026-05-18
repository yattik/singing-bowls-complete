import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getProfile(@Request() req) {
    return this.usersService.findOne(req.user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update user profile' })
  async updateProfile(@Request() req, @Body() updateData: any) {
    // Strip privileged / sensitive fields — users must never self-promote
    const {
      isAdmin,
      passwordHash,
      emailVerificationToken,
      emailVerificationOtp,
      passwordResetToken,
      passwordResetOtp,
      id,
      createdAt,
      updatedAt,
      deletedAt,
      googleId,
      authProvider,
      ...safeData
    } = updateData;

    return this.usersService.update(req.user.id, safeData);
  }

  @Get('me/addresses')
  @ApiOperation({ summary: 'Get user addresses' })
  async getAddresses(@Request() req) {
    return this.usersService.findAddresses(req.user.id);
  }

  @Post('me/addresses')
  @ApiOperation({ summary: 'Create new address' })
  async createAddress(@Request() req, @Body() addressData: any) {
    return this.usersService.createAddress(req.user.id, addressData);
  }

  @Patch('me/addresses/:id')
  @ApiOperation({ summary: 'Update address' })
  async updateAddress(
    @Param('id') id: string,
    @Request() req,
    @Body() updateData: any,
  ) {
    return this.usersService.updateAddress(id, req.user.id, updateData);
  }

  @Delete('me/addresses/:id')
  @ApiOperation({ summary: 'Delete address' })
  async deleteAddress(@Param('id') id: string, @Request() req) {
    await this.usersService.deleteAddress(id, req.user.id);
    return { message: 'Address deleted successfully' };
  }
}
