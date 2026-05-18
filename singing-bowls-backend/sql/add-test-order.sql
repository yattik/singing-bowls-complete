-- Create a pseudo order for test@test.com
-- This script demonstrates the complete order structure with all related entities

BEGIN;

-- First, check if the user exists, if not create it
INSERT INTO users (id, email, "passwordHash", "firstName", "lastName", "authProvider", "emailVerified")
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'test@test.com',
  '$2b$10$EpRnTzVlqHNP0.fUbXUwSOyuiXe/OBLGQH05C7KGaMTJbH4nrKNFe', -- password: "test123"
  'Test',
  'User',
  'email',
  true
)
ON CONFLICT (email) DO UPDATE SET id = users.id RETURNING id;

-- Get or verify we have at least one product (you may need to adjust product IDs based on your data)
-- For this example, I'll create a sample product if needed
INSERT INTO products (id, sku, slug, "categorySlug", "typeSlug", chakra, price, "originalPrice", "stockQuantity", "isActive")
VALUES (
  '10000000-0000-0000-0000-000000000001',
  'SB-TEST-001',
  'test-singing-bowl-001',
  'therapeutic',
  'hand-hammered',
  'heart',
  89.99,
  119.99,
  10,
  true
)
ON CONFLICT (sku) DO NOTHING;

-- Add product translation
INSERT INTO product_translations (id, "productId", language, title, description, "shortDescription")
VALUES (
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'en',
  'Test Singing Bowl - Heart Chakra',
  'A beautiful hand-hammered singing bowl perfect for meditation and sound healing. Crafted with traditional techniques, this bowl produces rich, harmonic tones that resonate with the heart chakra.',
  'Hand-hammered singing bowl for heart chakra meditation'
)
ON CONFLICT ("productId", language) DO NOTHING;

-- Get the actual user ID
DO $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id FROM users WHERE email = 'test@test.com';
  
  -- Create the order
  INSERT INTO orders (
    id,
    "orderNumber",
    "userId",
    status,
    "shippingFullName",
    "shippingEmail",
    "shippingPhone",
    "shippingAddressLine1",
    "shippingAddressLine2",
    "shippingCity",
    "shippingState",
    "shippingPostalCode",
    "shippingCountry",
    subtotal,
    "shippingCost",
    tax,
    discount,
    total,
    currency,
    "trackingNumber",
    carrier,
    "customerNotes"
  )
  VALUES (
    '30000000-0000-0000-0000-000000000001',
    'ORD-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-001',
    v_user_id,
    'paid',
    'Test User',
    'test@test.com',
    '+1234567890',
    '123 Test Street',
    'Apt 4B',
    'Test City',
    'Test State',
    '12345',
    'US',
    89.99,
    15.00,
    9.00,
    0.00,
    113.99,
    'EUR',
    NULL,
    NULL,
    'This is a test order. Please handle with care.'
  );

  -- Create order items
  INSERT INTO order_items (
    id,
    "orderId",
    "productId",
    "productSku",
    "productTitle",
    quantity,
    "unitPrice",
    subtotal
  )
  VALUES (
    '40000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'SB-TEST-001',
    'Test Singing Bowl - Heart Chakra',
    1,
    89.99,
    89.99
  );

  -- Create payment record
  INSERT INTO payments (
    id,
    "orderId",
    "stripePaymentIntentId",
    status,
    amount,
    "amountRefunded",
    currency,
    "paymentMethod",
    metadata
  )
  VALUES (
    '50000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    'pi_test_' || FLOOR(RANDOM() * 1000000000)::TEXT,
    'succeeded',
    113.99,
    0.00,
    'EUR',
    'card',
    '{"payment_method_types": ["card"], "last4": "4242", "brand": "visa"}'
  );
END $$;

-- Display the created order
SELECT 
  o.id as order_id,
  o."orderNumber",
  o."shippingEmail",
  o.status,
  o.total,
  o.currency,
  COUNT(oi.id) as item_count
FROM orders o
LEFT JOIN order_items oi ON o.id = oi."orderId"
WHERE o."shippingEmail" = 'test@test.com'
GROUP BY o.id, o."orderNumber", o."shippingEmail", o.status, o.total, o.currency
ORDER BY o."createdAt" DESC
LIMIT 1;

COMMIT;
