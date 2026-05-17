# Brevo Email Service Migration Guide

This backend has been updated to use **Brevo** (formerly Sendinblue) instead of SendGrid for email services.

## 🔄 What Changed?

### Code Changes:
- ✅ Updated `src/email/email.module.ts` to use Brevo SMTP configuration
- ✅ Updated `.env.example` with Brevo credentials
- ✅ Updated all documentation files

### Environment Variables:
**Old (SendGrid):**
```env
SENDGRID_API_KEY=SG.your_sendgrid_api_key_here
```

**New (Brevo):**
```env
BREVO_SMTP_USER=your_brevo_smtp_login_email@example.com
BREVO_SMTP_KEY=your_brevo_smtp_key_here
```

---

## 🚀 How to Get Brevo Credentials

### Step 1: Create Brevo Account
1. Go to https://www.brevo.com/
2. Sign up for a free account (300 emails/day on free tier)
3. Verify your email address

### Step 2: Get SMTP Credentials
1. Log in to your Brevo dashboard
2. Go to **Settings** → **SMTP & API**
3. Under **SMTP** section, click "Generate a new SMTP key" or use existing one
4. Copy your credentials:
   - **SMTP Login**: This is usually your email or a generated login
   - **SMTP Key**: The API key/password for SMTP

### Step 3: Update Your .env File
```env
# Email Configuration (Brevo - formerly Sendinblue)
BREVO_SMTP_USER=your-email@example.com
BREVO_SMTP_KEY=xsmtpsib-abc123def456...
EMAIL_FROM=noreply@aumshop.com
EMAIL_FROM_NAME=AUMSHOP
```

---

## ✅ Verify Email Setup

### Test Email Sending:
1. Start your backend server:
   ```powershell
   npm run start:dev
   ```

2. Register a new user (this triggers a verification email):
   ```powershell
   curl -X POST http://localhost:3000/api/v1/auth/register `
     -H "Content-Type: application/json" `
     -d '{
       "email": "test@example.com",
       "password": "Test1234!",
       "confirmPassword": "Test1234!",
       "firstName": "John",
       "lastName": "Doe"
     }'
   ```

3. Check your email inbox or Brevo dashboard for sent emails

### Check Brevo Dashboard:
- Go to **Statistics** → **Email** to see sent emails
- Monitor delivery rates and bounce rates
- View email activity logs

---

## 📊 Brevo vs SendGrid

| Feature | Brevo (Free) | SendGrid (Free) |
|---------|-------------|-----------------|
| **Daily Limit** | 300 emails/day | 100 emails/day |
| **Monthly Limit** | 9,000/month | 3,000/month |
| **SMTP Support** | ✅ Yes | ✅ Yes |
| **Templates** | ✅ Yes | ✅ Yes |
| **Analytics** | ✅ Yes | ✅ Yes |
| **SMS** | ✅ Yes | ❌ No (free) |

### Why Brevo?
- ✅ **Higher free tier**: 300 vs 100 emails/day
- ✅ **More features**: SMS, marketing automation included
- ✅ **Better pricing**: Paid plans start at $25/month
- ✅ **GDPR compliant**: European company, better for EU customers
- ✅ **Easy integration**: Standard SMTP, works with any framework

---

## 🔧 Technical Details

### SMTP Configuration:
```typescript
transport: {
  host: 'smtp-relay.brevo.com',
  port: 587,
  secure: false,  // Use STARTTLS
  auth: {
    user: configService.get('BREVO_SMTP_USER'),
    pass: configService.get('BREVO_SMTP_KEY'),
  },
}
```

### Email Templates:
No changes needed! All existing Handlebars templates still work:
- ✅ `templates/verification.hbs`
- ✅ `templates/order-confirmation.hbs`
- ✅ `templates/password-reset.hbs`
- ✅ `templates/shipping-notification.hbs`

### Email Service Methods:
No changes needed! All existing methods still work:
- ✅ `sendVerificationEmail(user, token)`
- ✅ `sendPasswordResetEmail(user, token)`
- ✅ `sendOrderConfirmation(order)`
- ✅ `sendShippingNotification(order)`

---

## 🚨 Troubleshooting

### Error: "Authentication failed"
**Solution:** 
- Verify your SMTP credentials in Brevo dashboard
- Make sure you're using the SMTP key, not the API key
- Check if your Brevo account is verified

### Error: "Connection timeout"
**Solution:**
- Check if port 587 is open on your firewall
- Try using port 465 with `secure: true`
- Verify network connectivity

### Emails not being sent
**Solution:**
- Check Brevo dashboard → Statistics to see if emails are queued
- Verify `EMAIL_FROM` domain is authorized in Brevo
- Check spam folder in recipient's email
- Review Brevo logs for bounce/rejection reasons

### Rate limit exceeded
**Solution:**
- Free tier: 300 emails/day, 9,000/month
- Upgrade to paid plan if needed
- Implement email queuing for high-volume applications

---

## 📝 Production Checklist

Before going to production:
- [ ] Brevo account verified
- [ ] Sender email domain authenticated (SPF, DKIM)
- [ ] `.env` file has correct production credentials
- [ ] Test all email types (verification, order, password reset)
- [ ] Monitor Brevo dashboard for delivery rates
- [ ] Set up email error handling and logging
- [ ] Consider upgrading to paid plan for higher limits

---

## 🔐 Security Notes

1. **Never commit credentials**: Keep `.env` out of version control
2. **Use environment variables**: Don't hardcode credentials
3. **Rotate keys**: Change SMTP keys periodically
4. **Monitor usage**: Check Brevo dashboard for suspicious activity
5. **Enable 2FA**: Secure your Brevo account with two-factor authentication

---

## 📚 Additional Resources

- **Brevo Documentation**: https://developers.brevo.com/
- **SMTP Guide**: https://help.brevo.com/hc/en-us/articles/209467485
- **Email Best Practices**: https://help.brevo.com/hc/en-us/sections/360004521653
- **API Reference**: https://developers.brevo.com/reference

---

## 🎉 Migration Complete!

Your backend is now using Brevo for email services. The migration is:
- ✅ **Backward compatible**: Same email service interface
- ✅ **Drop-in replacement**: No code changes needed outside email module
- ✅ **Better value**: Higher free tier limits
- ✅ **Production ready**: Used by 500,000+ businesses worldwide

Happy sending! 📧
