import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { UserAddress } from './entities/user-address.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserAddress)
    private addressesRepository: Repository<UserAddress>,
  ) {}

  async findOne(id: string): Promise<User> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async update(id: string, updateData: Partial<User>): Promise<User> {
    await this.usersRepository.update(id, updateData);
    return this.findOne(id);
  }

  async findAddresses(userId: string): Promise<UserAddress[]> {
    return this.addressesRepository.find({
      where: { userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  async createAddress(userId: string, addressData: Partial<UserAddress>): Promise<UserAddress> {
    // If this is set as default, unset other defaults
    if (addressData.isDefault) {
      await this.addressesRepository.update(
        { userId, isDefault: true },
        { isDefault: false },
      );
    }

    const address = this.addressesRepository.create({
      ...addressData,
      userId,
    });

    return this.addressesRepository.save(address);
  }

  async updateAddress(
    addressId: string,
    userId: string,
    updateData: Partial<UserAddress>,
  ): Promise<UserAddress> {
    const address = await this.addressesRepository.findOne({
      where: { id: addressId, userId },
    });

    if (!address) {
      throw new Error('Address not found');
    }

    // If setting as default, unset other defaults
    if (updateData.isDefault && !address.isDefault) {
      await this.addressesRepository.update(
        { userId, isDefault: true },
        { isDefault: false },
      );
    }

    await this.addressesRepository.update(addressId, updateData);
    return this.addressesRepository.findOne({ where: { id: addressId } });
  }

  async deleteAddress(addressId: string, userId: string): Promise<void> {
    await this.addressesRepository.delete({ id: addressId, userId });
  }
}
