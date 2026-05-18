import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { CartService } from './cart.service';
import { AddToCartDto, UpdateCartItemDto } from './dto/cart.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

@ApiTags('cart')
@Controller('cart')
@UseGuards(OptionalJwtAuthGuard)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({ summary: 'Get cart' })
  @ApiQuery({ name: 'sessionId', required: false })
  async getCart(@Request() req, @Query('sessionId') sessionId?: string) {
    const userId = req.user?.id;
    return this.cartService.getCart(userId, sessionId);
  }

  @Post()
  @ApiOperation({ summary: 'Add item to cart' })
  async addToCart(@Body() addToCartDto: AddToCartDto, @Request() req) {
    const userId = req.user?.id;
    return this.cartService.addToCart(addToCartDto, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update cart item quantity' })
  async updateCartItem(
    @Param('id') id: string,
    @Body() updateDto: UpdateCartItemDto,
    @Request() req,
    @Query('sessionId') sessionId?: string,
  ) {
    const userId = req.user?.id;
    return this.cartService.updateCartItem(id, updateDto, userId, sessionId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove item from cart' })
  async removeFromCart(
    @Param('id') id: string,
    @Request() req,
    @Query('sessionId') sessionId?: string,
  ) {
    const userId = req.user?.id;
    return this.cartService.removeFromCart(id, userId, sessionId);
  }

  @Delete()
  @ApiOperation({ summary: 'Clear cart' })
  async clearCart(@Request() req, @Query('sessionId') sessionId?: string) {
    const userId = req.user?.id;
    return this.cartService.clearCart(userId, sessionId);
  }

  @Post('merge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Merge guest cart with user cart' })
  async mergeCart(@Body() body: { sessionId: string }, @Request() req) {
    return this.cartService.mergeGuestCart(body.sessionId, req.user.id);
  }
}
