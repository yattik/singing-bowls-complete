# Order Format Summary

> ⚠️ **HISTORICAL / SUPERSEDED — kept for context, do not rely on as current.**
> Describes a one-off test order and an older schema; several details have since drifted:
> order numbers are now `AUM-YYYYMMDD-XXXXXX` (not `ORD-…`), payments support **PayPal as
> well as Stripe**, and orders/payments carry extra fields (`discountCode`,
> `storeCreditApplied`, `stockDeducted`/`stockRestored`, `paymentProvider`,
> `paypalOrderId`). For the current model see `src/orders/MEMORY.md` and
> `src/payments/MEMORY.md`. **The code is the source of truth.**

A pseudo order has been successfully added to the database for **test@test.com**.

## Order Structure

The order system consists of 4 main interconnected entities:

### 1. **User** (`users` table)
- **id**: UUID (primary key)
- **email**: Unique email address
- **passwordHash**: Encrypted password
- **firstName**, **lastName**: User's name
- **authProvider**: 'email' or 'google'
- **emailVerified**: Boolean flag
- **isAdmin**: Admin status
- Timestamps: `createdAt`, `updatedAt`, `deletedAt`

### 2. **Order** (`orders` table)
- **id**: UUID (primary key)
- **orderNumber**: Unique order reference (format: ORD-YYYYMMDD-###)
- **userId**: Foreign key to users table
- **status**: Enum - 'pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded', 'payment_failed'

#### Shipping Address Fields:
- shippingFullName
- shippingEmail
- shippingPhone
- shippingAddressLine1
- shippingAddressLine2
- shippingCity
- shippingState
- shippingPostalCode
- shippingCountry (2-letter country code)

#### Pricing Fields:
- **subtotal**: Decimal(10,2) - Total of all items before shipping/tax
- **shippingCost**: Decimal(10,2) - Delivery cost
- **tax**: Decimal(10,2) - Tax amount
- **discount**: Decimal(10,2) - Discount applied
- **total**: Decimal(10,2) - Final amount (subtotal + shipping + tax - discount)
- **currency**: 3-letter code (default: EUR)

#### Tracking Fields:
- trackingNumber
- carrier
- shippedAt, deliveredAt timestamps

#### Notes:
- customerNotes
- adminNotes

### 3. **OrderItem** (`order_items` table)
- **id**: UUID (primary key)
- **orderId**: Foreign key to orders
- **productId**: Foreign key to products
- **productSku**: Product SKU (snapshot at time of order)
- **productTitle**: Product title (snapshot at time of order)
- **quantity**: Integer - Number of items
- **unitPrice**: Decimal(10,2) - Price per item
- **subtotal**: Decimal(10,2) - quantity × unitPrice

### 4. **Payment** (`payments` table)
- **id**: UUID (primary key)
- **orderId**: Foreign key to orders (one-to-one relationship)
- **stripePaymentIntentId**: Stripe payment reference
- **status**: Enum - 'pending', 'succeeded', 'failed', 'refunded', 'partially_refunded'
- **amount**: Decimal(10,2) - Payment amount
- **amountRefunded**: Decimal(10,2) - Amount refunded
- **currency**: 3-letter code (default: EUR)
- **paymentMethod**: Payment method type (e.g., 'card')
- **metadata**: JSONB - Additional payment data
- **failureReason**: Text - Error message if payment failed
- Timestamps: `createdAt`, `updatedAt`

## Created Test Order Details

**Order Number**: ORD-20251130-001
**Status**: paid
**Email**: test@test.com
**Customer**: Test User

**Shipping Address**:
- 123 Test Street, Apt 4B
- Test City, Test State 12345
- United States (US)
- Phone: +1234567890

**Items**:
- Test Singing Bowl - Heart Chakra (SB-TEST-001)
- Quantity: 1
- Unit Price: €89.99
- Subtotal: €89.99

**Pricing**:
- Subtotal: €89.99
- Shipping: €15.00
- Tax: €9.00
- **Total: €113.99**

**Payment**:
- Status: succeeded
- Method: card (Visa ending in 4242)
- Stripe Payment Intent ID: pi_test_2346344

**Notes**: "This is a test order. Please handle with care."

## Important Notes

1. **UUID Management**: The database uses UUID v4 for all primary keys with `uuid_generate_v4()` as default
2. **Timestamps**: Most tables have `createdAt` and `updatedAt` that auto-populate with `now()`
3. **Cascading Deletes**: Order items and payments cascade delete when an order is deleted
4. **Product Snapshots**: Order items store product details (SKU, title, price) as snapshots to preserve historical data
5. **Foreign Keys**: All relationships are enforced with foreign key constraints
6. **Currency**: Default currency is EUR across the system
7. **Order Number Format**: Auto-generated as ORD-YYYYMMDD-### for uniqueness

## Files Created

1. **sql/add-test-order.sql** - Script to create the pseudo order
2. **sql/verify-order.sql** - Query to verify order details
