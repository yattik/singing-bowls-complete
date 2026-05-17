import { Injectable } from '@angular/core';
import { User } from './auth.service';
import { Order, OrderStatus } from '../models/order.model';

interface UserDatabase {
  email: string;
  password: string;
  user: User;
}

@Injectable({
  providedIn: 'root'
})
export class MockDatabaseService {
  private readonly USERS_KEY = 'mock_users_db';
  private readonly ORDERS_KEY = 'mock_orders_db';

  // Initial mock users for testing
  private initialUsers: UserDatabase[] = [
    {
      email: 'john.doe@example.com',
      password: 'password123',
      user: {
        id: 'user-001',
        email: 'john.doe@example.com',
        firstName: 'John',
        lastName: 'Doe',
        displayName: 'John Doe',
        isAdmin: false,
        emailVerified: true,
        authProvider: 'email',
        createdAt: new Date('2024-01-15'),
        lastLogin: new Date()
      }
    },
    {
      email: 'marie.dupont@example.fr',
      password: 'motdepasse123',
      user: {
        id: 'user-002',
        email: 'marie.dupont@example.fr',
        firstName: 'Marie',
        lastName: 'Dupont',
        displayName: 'Marie Dupont',
        isAdmin: false,
        emailVerified: true,
        authProvider: 'email',
        createdAt: new Date('2024-02-20'),
        lastLogin: new Date()
      }
    },
    {
      email: 'test@test.com',
      password: 'test',
      user: {
        id: 'user-003',
        email: 'test@test.com',
        firstName: 'Test',
        lastName: 'User',
        displayName: 'Test User',
        isAdmin: false,
        emailVerified: true,
        authProvider: 'email',
        createdAt: new Date('2024-03-01'),
        lastLogin: new Date()
      }
    }
  ];

  // Initial mock orders
  private initialOrders: Order[] = [
    {
      id: 'ORD-2024-001',
      userId: 'user-001',
      items: [
        {
          id: '1',
          title: 'Bol Chantant Traditionnel 500g',
          price: 45.00,
          quantity: 1,
          image: 'assets/bowl small.jpg'
        },
        {
          id: '2',
          title: 'Bol Chantant Gravé Chakra 800g',
          price: 78.00,
          quantity: 1,
          image: 'assets/bowl big.jpg'
        }
      ],
      subtotal: 123.00,
      shipping: 8.50,
      total: 131.50,
      status: 'delivered',
      orderDate: new Date('2024-10-15'),
      shippingAddress: {
        fullName: 'John Doe',
        addressLine1: '123 Main Street',
        city: 'Paris',
        postalCode: '75001',
        country: 'France',
        phone: '+33 1 23 45 67 89'
      },
      trackingNumber: 'FR123456789',
      estimatedDelivery: new Date('2024-10-20')
    },
    {
      id: 'ORD-2024-002',
      userId: 'user-001',
      items: [
        {
          id: '5',
          title: 'Encens Tibétain Premium',
          price: 12.00,
          quantity: 3,
          image: 'assets/bowl small.jpg'
        }
      ],
      subtotal: 36.00,
      shipping: 5.00,
      total: 41.00,
      status: 'shipped',
      orderDate: new Date('2024-10-28'),
      shippingAddress: {
        fullName: 'John Doe',
        addressLine1: '123 Main Street',
        city: 'Paris',
        postalCode: '75001',
        country: 'France',
        phone: '+33 1 23 45 67 89'
      },
      trackingNumber: 'FR987654321',
      estimatedDelivery: new Date('2024-11-05')
    },
    {
      id: 'ORD-2024-003',
      userId: 'user-002',
      items: [
        {
          id: '3',
          title: 'Gong Solaire 60cm',
          price: 245.00,
          quantity: 1,
          image: 'assets/bowl big.jpg'
        }
      ],
      subtotal: 245.00,
      shipping: 0,
      total: 245.00,
      status: 'processing',
      orderDate: new Date('2024-10-30'),
      shippingAddress: {
        fullName: 'Marie Dupont',
        addressLine1: '45 Rue de la Paix',
        city: 'Lyon',
        postalCode: '69001',
        country: 'France',
        phone: '+33 4 12 34 56 78'
      }
    },
    {
      id: 'ORD-2024-004',
      userId: 'user-003',
      items: [
        {
          id: '1',
          title: 'Bol Chantant Traditionnel 500g',
          price: 45.00,
          quantity: 2,
          image: 'assets/bowl small.jpg'
        }
      ],
      subtotal: 90.00,
      shipping: 6.50,
      total: 96.50,
      status: 'delivered',
      orderDate: new Date('2024-09-20'),
      shippingAddress: {
        fullName: 'Test User',
        addressLine1: '789 Test Avenue',
        city: 'Marseille',
        postalCode: '13001',
        country: 'France',
        phone: '+33 4 98 76 54 32'
      },
      trackingNumber: 'FR555666777',
      estimatedDelivery: new Date('2024-09-25')
    }
  ];

  constructor() {
    this.initializeDatabase();
  }

  private initializeDatabase(): void {
    // Initialize users if not exists
    if (!localStorage.getItem(this.USERS_KEY)) {
      localStorage.setItem(this.USERS_KEY, JSON.stringify(this.initialUsers));
    }

    // Initialize orders if not exists
    if (!localStorage.getItem(this.ORDERS_KEY)) {
      localStorage.setItem(this.ORDERS_KEY, JSON.stringify(this.initialOrders));
    }
  }

  // User operations
  findUserByEmail(email: string): UserDatabase | null {
    const users = this.getAllUsers();
    return users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  validateCredentials(email: string, password: string): User | null {
    const userDb = this.findUserByEmail(email);
    if (userDb && userDb.password === password) {
      // Update last login
      userDb.user.lastLogin = new Date();
      this.updateUser(userDb);
      return userDb.user;
    }
    return null;
  }

  createUser(email: string, password: string, firstName: string, lastName: string): User {
    const users = this.getAllUsers();
    
    const newUser: User = {
      id: `user-${Date.now()}`,
      email,
      firstName,
      lastName,
      displayName: `${firstName} ${lastName}`,
      isAdmin: false,
      emailVerified: true,
      authProvider: 'email',
      createdAt: new Date(),
      lastLogin: new Date()
    };

    const userDb: UserDatabase = {
      email,
      password,
      user: newUser
    };

    users.push(userDb);
    localStorage.setItem(this.USERS_KEY, JSON.stringify(users));
    
    return newUser;
  }

  createGoogleUser(email: string, firstName: string, lastName: string, photoURL?: string): User {
    const existingUser = this.findUserByEmail(email);
    if (existingUser) {
      existingUser.user.lastLogin = new Date();
      this.updateUser(existingUser);
      return existingUser.user;
    }

    const users = this.getAllUsers();
    
    const newUser: User = {
      id: `user-${Date.now()}`,
      email,
      firstName,
      lastName,
      displayName: `${firstName} ${lastName}`,
      photoURL,
      isAdmin: false,
      emailVerified: true,
      authProvider: 'google',
      createdAt: new Date(),
      lastLogin: new Date()
    };

    const userDb: UserDatabase = {
      email,
      password: '', // Google users don't have password
      user: newUser
    };

    users.push(userDb);
    localStorage.setItem(this.USERS_KEY, JSON.stringify(users));
    
    return newUser;
  }

  private updateUser(userDb: UserDatabase): void {
    const users = this.getAllUsers();
    const index = users.findIndex(u => u.email === userDb.email);
    if (index !== -1) {
      users[index] = userDb;
      localStorage.setItem(this.USERS_KEY, JSON.stringify(users));
    }
  }

  private getAllUsers(): UserDatabase[] {
    const usersJson = localStorage.getItem(this.USERS_KEY);
    if (!usersJson) return [];
    
    try {
      const users = JSON.parse(usersJson);
      // Convert date strings back to Date objects
      return users.map((u: UserDatabase) => ({
        ...u,
        user: {
          ...u.user,
          createdAt: new Date(u.user.createdAt),
          lastLogin: new Date(u.user.lastLogin)
        }
      }));
    } catch (e) {
      console.error('Error parsing users from localStorage', e);
      return [];
    }
  }

  // Order operations
  getUserOrders(userId: string): Order[] {
    const orders = this.getAllOrders();
    return orders
      .filter(order => order.userId === userId)
      .sort((a, b) => b.orderDate.getTime() - a.orderDate.getTime());
  }

  getOrderById(orderId: string): Order | null {
    const orders = this.getAllOrders();
    return orders.find(order => order.id === orderId) || null;
  }

  createOrder(order: Order): Order {
    const orders = this.getAllOrders();
    orders.push(order);
    localStorage.setItem(this.ORDERS_KEY, JSON.stringify(orders));
    return order;
  }

  updateOrderStatus(orderId: string, status: OrderStatus): void {
    const orders = this.getAllOrders();
    const index = orders.findIndex(o => o.id === orderId);
    if (index !== -1) {
      orders[index].status = status;
      localStorage.setItem(this.ORDERS_KEY, JSON.stringify(orders));
    }
  }

  private getAllOrders(): Order[] {
    const ordersJson = localStorage.getItem(this.ORDERS_KEY);
    if (!ordersJson) return [];
    
    try {
      const orders = JSON.parse(ordersJson);
      // Convert date strings back to Date objects
      return orders.map((o: Order) => ({
        ...o,
        orderDate: new Date(o.orderDate),
        estimatedDelivery: o.estimatedDelivery ? new Date(o.estimatedDelivery) : undefined
      }));
    } catch (e) {
      console.error('Error parsing orders from localStorage', e);
      return [];
    }
  }

  // Utility methods for testing
  resetDatabase(): void {
    localStorage.setItem(this.USERS_KEY, JSON.stringify(this.initialUsers));
    localStorage.setItem(this.ORDERS_KEY, JSON.stringify(this.initialOrders));
  }

  clearDatabase(): void {
    localStorage.removeItem(this.USERS_KEY);
    localStorage.removeItem(this.ORDERS_KEY);
  }
}
