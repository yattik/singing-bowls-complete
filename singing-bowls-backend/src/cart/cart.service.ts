import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { CartItem } from './entities/cart-item.entity';
import { Product } from '../products/entities/product.entity';
import { AddToCartDto, UpdateCartItemDto } from './dto/cart.dto';
import { resolveMediaUrl } from '../common/media-url.util';

@Injectable()
export class CartService {
  private readonly mediaBaseUrl: string | undefined;

  constructor(
    @InjectRepository(CartItem)
    private cartItemsRepository: Repository<CartItem>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    private configService: ConfigService,
  ) {
    this.mediaBaseUrl = this.configService.get<string>('MEDIA_BASE_URL');
  }

  async getCart(userId?: string, sessionId?: string) {
    if (!userId && !sessionId) {
      throw new BadRequestException('User ID or Session ID required');
    }

    const where = userId ? { userId } : { sessionId };

    const cartItems = await this.cartItemsRepository.find({
      where,
      relations: ['product', 'product.translations', 'product.media'],
    });

    const items = cartItems.map((item) => {
      const sortedImages = item.product.media
        ?.filter((m) => m.mediaType === 'image')
        .sort((a, b) => a.displayOrder - b.displayOrder) || [];
      const primaryImage = sortedImages.find((m) => m.isPrimary)?.url || sortedImages[0]?.url || '';

      return {
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        price: parseFloat(item.priceAtAdd.toString()),
        product: {
          id: item.product.id,
          title: item.product.translations?.[0]?.title || '',
          image: resolveMediaUrl(primaryImage, this.mediaBaseUrl),
          stockQuantity: item.product.stockQuantity,
          weightKg: item.product.weightKg ? parseFloat(item.product.weightKg.toString()) : null,
        },
      };
    });

    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

    return {
      items,
      subtotal,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    };
  }

  async addToCart(addToCartDto: AddToCartDto, userId?: string) {
    const { productId, quantity, sessionId } = addToCartDto;

    if (!userId && !sessionId) {
      throw new BadRequestException('User ID or Session ID required');
    }

    const product = await this.productsRepository.findOne({
      where: { id: productId },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.stockQuantity < quantity) {
      throw new BadRequestException('Insufficient stock');
    }

    // Check if item already in cart
    const existingItem = await this.cartItemsRepository.findOne({
      where: userId ? { userId, productId } : { sessionId, productId },
    });

    if (existingItem) {
      existingItem.quantity += quantity;
      await this.cartItemsRepository.save(existingItem);
      return existingItem;
    }

    const cartItem = this.cartItemsRepository.create({
      userId,
      sessionId,
      productId,
      quantity,
      priceAtAdd: product.price,
    });

    await this.cartItemsRepository.save(cartItem);
    return cartItem;
  }

  async updateCartItem(cartItemId: string, updateDto: UpdateCartItemDto, userId?: string, sessionId?: string) {
    const cartItem = await this.cartItemsRepository.findOne({
      where: { id: cartItemId },
      relations: ['product'],
    });

    if (!cartItem) {
      throw new NotFoundException('Cart item not found');
    }

    // Verify ownership
    if (userId && cartItem.userId !== userId) {
      throw new BadRequestException('Unauthorized');
    } else if (!userId && sessionId && cartItem.sessionId !== sessionId) {
      throw new BadRequestException('Unauthorized');
    }

    if (updateDto.quantity === 0) {
      await this.cartItemsRepository.remove(cartItem);
      return { message: 'Item removed from cart' };
    }

    if (cartItem.product.stockQuantity < updateDto.quantity) {
      throw new BadRequestException('Insufficient stock');
    }

    cartItem.quantity = updateDto.quantity;
    await this.cartItemsRepository.save(cartItem);

    return cartItem;
  }

  async removeFromCart(cartItemId: string, userId?: string, sessionId?: string) {
    const cartItem = await this.cartItemsRepository.findOne({
      where: { id: cartItemId },
    });

    if (!cartItem) {
      throw new NotFoundException('Cart item not found');
    }

    // Verify ownership
    if (userId && cartItem.userId !== userId) {
      throw new BadRequestException('Unauthorized');
    } else if (!userId && sessionId && cartItem.sessionId !== sessionId) {
      throw new BadRequestException('Unauthorized');
    }

    await this.cartItemsRepository.remove(cartItem);
    return { message: 'Item removed from cart' };
  }

  async clearCart(userId?: string, sessionId?: string) {
    const where = userId ? { userId } : { sessionId };
    await this.cartItemsRepository.delete(where);
    return { message: 'Cart cleared' };
  }

  async mergeGuestCart(sessionId: string, userId: string) {
    const guestCartItems = await this.cartItemsRepository.find({
      where: { sessionId },
    });

    for (const item of guestCartItems) {
      const existingItem = await this.cartItemsRepository.findOne({
        where: { userId, productId: item.productId },
      });

      if (existingItem) {
        existingItem.quantity += item.quantity;
        await this.cartItemsRepository.save(existingItem);
        await this.cartItemsRepository.remove(item);
      } else {
        item.userId = userId;
        item.sessionId = null;
        await this.cartItemsRepository.save(item);
      }
    }
  }
}
