-- Verify the created order
SELECT 
  o."orderNumber",
  o.status,
  o."shippingFullName",
  o."shippingEmail",
  o.subtotal,
  o."shippingCost",
  o.tax,
  o.total,
  o.currency,
  oi."productTitle",
  oi.quantity,
  oi."unitPrice",
  p.status as payment_status,
  p."stripePaymentIntentId"
FROM orders o
LEFT JOIN order_items oi ON o.id = oi."orderId"
LEFT JOIN payments p ON o.id = p."orderId"
WHERE o."shippingEmail" = 'test@test.com'
ORDER BY o."createdAt" DESC
LIMIT 5;
