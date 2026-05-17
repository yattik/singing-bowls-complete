-- Clear all existing user data
DELETE FROM cart_items;
DELETE FROM order_items;
DELETE FROM payments;
DELETE FROM orders;
DELETE FROM user_addresses;
DELETE FROM users;
DELETE FROM pending_registrations;

-- Verify tables are empty
SELECT COUNT(*) as user_count FROM users;
SELECT COUNT(*) as pending_count FROM pending_registrations;
