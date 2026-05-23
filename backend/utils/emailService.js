const nodemailer = require('nodemailer');

// ─── Gmail SMTP Transporter ───────────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// ─── Base HTML Template ───────────────────────────────────────────────────────
const baseTemplate = (content) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <style>
    body { font-family: Arial, sans-serif; background: #f4f4f4; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 30px auto; background: #fff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
    .header { background: linear-gradient(135deg, #28a745, #20c997); padding: 30px; text-align: center; }
    .header h1 { color: #fff; margin: 0; font-size: 24px; }
    .header p { color: #d4edda; margin: 5px 0 0; font-size: 14px; }
    .body { padding: 30px; color: #333; line-height: 1.6; }
    .body h2 { color: #28a745; margin-top: 0; }
    .info-box { background: #f8f9fa; border-left: 4px solid #28a745; padding: 15px; border-radius: 5px; margin: 20px 0; }
    .info-box p { margin: 5px 0; }
    .badge { display: inline-block; padding: 5px 15px; border-radius: 20px; font-weight: bold; font-size: 14px; }
    .badge-success { background: #d4edda; color: #155724; }
    .badge-danger  { background: #f8d7da; color: #721c24; }
    .badge-warning { background: #fff3cd; color: #856404; }
    .btn { display: inline-block; padding: 12px 28px; background: #28a745; color: #fff; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 15px; }
    .footer { background: #f8f9fa; padding: 20px; text-align: center; font-size: 12px; color: #888; border-top: 1px solid #eee; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🍱 We Don't Waste Food</h1>
      <p>Fighting hunger, reducing waste</p>
    </div>
    <div class="body">${content}</div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} We Don't Waste Food. All rights reserved.</p>
      <p>This is an automated email. Please do not reply.</p>
    </div>
  </div>
</body>
</html>
`;

// ─── Send Email Helper ────────────────────────────────────────────────────────
const sendEmail = async ({ to, subject, html }) => {
  try {
    await transporter.sendMail({
      from: `"We Don't Waste Food" <${process.env.GMAIL_USER}>`,
      to,
      subject,
      html,
    });
    console.log(`✅ Email sent to ${to}: ${subject}`);
  } catch (err) {
    console.log(`❌ Email failed to ${to}:`, err.message);
  }
};

// ─── Get all admin emails from DB + ADMIN_NOTIFY_EMAIL ───────────────────────
const getAllAdminEmails = async () => {
  try {
    const User = require('./models/user') || require('../models/user');
    const admins = await User.find({ isAdmin: true }, 'email');
    const dbEmails = admins.map(a => a.email).filter(Boolean);

    // Always include ADMIN_NOTIFY_EMAIL from .env
    const envEmail = process.env.ADMIN_NOTIFY_EMAIL;
    const allEmails = envEmail ? [...new Set([...dbEmails, envEmail])] : dbEmails;
    return allEmails;
  } catch (err) {
    console.log('getAllAdminEmails error:', err.message);
    // Fallback to just the .env email
    return process.env.ADMIN_NOTIFY_EMAIL ? [process.env.ADMIN_NOTIFY_EMAIL] : [];
  }
};

// ─── Send to all admins helper ────────────────────────────────────────────────
const sendToAllAdmins = async ({ subject, html }) => {
  const adminEmails = await getAllAdminEmails();
  for (const email of adminEmails) {
    await sendEmail({ to: email, subject, html });
  }
};

// ─── 1. Welcome Email ─────────────────────────────────────────────────────────
const sendWelcomeEmail = async (user) => {
  const html = baseTemplate(`
    <h2>Welcome, ${user.fullname}! 👋</h2>
    <p>Thank you for joining <strong>We Don't Waste Food</strong>. Together we can fight hunger and reduce food waste.</p>
    <div class="info-box">
      <p><strong>Your Account Details:</strong></p>
      <p>📧 Email: ${user.email}</p>
      <p>👤 Role: ${user.role}</p>
    </div>
    <p>${user.role === 'donor' ? '🍱 Start donating food and make a difference today!' : '🙏 Browse available food donations and request what you need.'}</p>
  `);
  await sendEmail({ to: user.email, subject: "Welcome to We Don't Waste Food! 🍱", html });

  const adminHtml = baseTemplate(`
    <h2>New User Registered 👤</h2>
    <div class="info-box">
      <p><strong>Name:</strong> ${user.fullname}</p>
      <p><strong>Email:</strong> ${user.email}</p>
      <p><strong>Role:</strong> ${user.role}</p>
      <p><strong>Mobile:</strong> ${user.mobile || 'N/A'}</p>
      <p><strong>City:</strong> ${user.city || 'N/A'}</p>
    </div>
  `);
  await sendToAllAdmins({ subject: `New User Registered: ${user.fullname}`, html: adminHtml });
};

// ─── 2. Password Reset Email ──────────────────────────────────────────────────
const sendPasswordResetEmail = async (user, resetToken) => {
  // Works for both regular users and admins
  const isAdmin = user.isAdmin;
  const resetLink = isAdmin
    ? `http://localhost:3000/admin-reset-password/${resetToken}`
    : `http://localhost:3000/reset-password/${resetToken}`;

  const html = baseTemplate(`
    <h2>Reset Your Password 🔐</h2>
    <p>Hi <strong>${user.fullname}</strong>, we received a request to reset your password.</p>
    <div class="info-box">
      <p>Click the button below to reset your password. This link expires in <strong>1 hour</strong>.</p>
    </div>
    <a href="${resetLink}" class="btn">Reset Password</a>
    <p style="margin-top:20px; color:#888; font-size:13px;">If you did not request this, please ignore this email.</p>
  `);
  await sendEmail({ to: user.email, subject: "Password Reset Request - We Don't Waste Food", html });
};

// ─── 3. Food Request Received (to Donor) ─────────────────────────────────────
const sendFoodRequestedEmail = async (donor, receiver, food) => {
  const html = baseTemplate(`
    <h2>Someone Requested Your Food! 📥</h2>
    <p>Hi <strong>${donor.fullname}</strong>, a receiver has requested your food donation.</p>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Requested By:</strong> ${receiver.fullname}</p>
      <p><strong>Receiver Email:</strong> ${receiver.email}</p>
      <p><strong>Receiver Mobile:</strong> ${receiver.mobile || 'N/A'}</p>
    </div>
    <p>Please log in to <span class="badge badge-warning">Accept</span> or <span class="badge badge-danger">Reject</span> the request.</p>
  `);
  await sendEmail({ to: donor.email, subject: `Food Request Received for "${food.name}"`, html });

  const adminHtml = baseTemplate(`
    <h2>New Food Request 📬</h2>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname} (${donor.email})</p>
      <p><strong>Receiver:</strong> ${receiver.fullname} (${receiver.email})</p>
    </div>
  `);
  await sendToAllAdmins({ subject: `Food Request: "${food.name}" by ${receiver.fullname}`, html: adminHtml });
};

// ─── 4. Request Accepted (to Receiver) ───────────────────────────────────────
const sendRequestAcceptedEmail = async (receiver, donor, food) => {
  const html = baseTemplate(`
    <h2>Your Request Was Accepted! ✅</h2>
    <p>Hi <strong>${receiver.fullname}</strong>, great news! Your food request has been accepted.</p>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname}</p>
      <p><strong>Donor Mobile:</strong> ${donor.mobile || 'N/A'}</p>
      <p><strong>Pickup Address:</strong> ${food.address || 'N/A'}, ${food.city || ''}</p>
      <p><strong>Expiry Time:</strong> ${food.expirytime || 'N/A'}</p>
    </div>
    <p>Please collect the food before it expires. <span class="badge badge-success">Go collect it! 🎉</span></p>
  `);
  await sendEmail({ to: receiver.email, subject: `✅ Request Accepted for "${food.name}"`, html });

  const adminHtml = baseTemplate(`
    <h2>Request Accepted 🤝</h2>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname} (${donor.email})</p>
      <p><strong>Receiver:</strong> ${receiver.fullname} (${receiver.email})</p>
    </div>
  `);
  await sendToAllAdmins({ subject: `Request Accepted: "${food.name}"`, html: adminHtml });
};

// ─── 5. Request Rejected (to Receiver) ───────────────────────────────────────
const sendRequestRejectedEmail = async (receiver, donor, food) => {
  const html = baseTemplate(`
    <h2>Your Request Was Rejected ❌</h2>
    <p>Hi <strong>${receiver.fullname}</strong>, unfortunately your food request could not be fulfilled.</p>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname}</p>
    </div>
    <p>Don't worry — there are more donations available. Please browse and request another one!</p>
  `);
  await sendEmail({ to: receiver.email, subject: `❌ Request Rejected for "${food.name}"`, html });

  const adminHtml = baseTemplate(`
    <h2>Request Rejected ❌</h2>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname} (${donor.email})</p>
      <p><strong>Receiver:</strong> ${receiver.fullname} (${receiver.email})</p>
    </div>
  `);
  await sendToAllAdmins({ subject: `Request Rejected: "${food.name}"`, html: adminHtml });
};

// ─── 6. Food Collected (to Donor) ────────────────────────────────────────────
const sendFoodCollectedEmail = async (donor, receiver, food) => {
  const html = baseTemplate(`
    <h2>Your Food Was Collected! 🎉</h2>
    <p>Hi <strong>${donor.fullname}</strong>, your food donation has been successfully collected.</p>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Collected By:</strong> ${receiver.fullname}</p>
      <p><strong>Receiver Email:</strong> ${receiver.email}</p>
    </div>
    <p>Thank you for your kindness! <span class="badge badge-success">You made a difference 💚</span></p>
  `);
  await sendEmail({ to: donor.email, subject: `🎉 Your food "${food.name}" was collected!`, html });

  const adminHtml = baseTemplate(`
    <h2>Food Collected 🎉</h2>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname} (${donor.email})</p>
      <p><strong>Receiver:</strong> ${receiver.fullname} (${receiver.email})</p>
    </div>
  `);
  await sendToAllAdmins({ subject: `Food Collected: "${food.name}"`, html: adminHtml });
};

// ─── 7. Contact Us (to ALL admins + confirmation to user) ────────────────────
const sendContactUsEmail = async ({ name, email, query, isDonor, isReceiver, aboutYourself, concern }) => {
  // To ALL admins in DB + .env email
  const adminHtml = baseTemplate(`
    <h2>New Contact Us Query 📩</h2>
    <div class="info-box">
      <p><strong>Name:</strong> ${name}</p>
      <p><strong>Email:</strong> ${email}</p>
      <p><strong>Query Type:</strong> ${query || 'N/A'}</p>
      <p><strong>Are you a Donor?</strong> ${isDonor ? 'Yes' : 'No'}</p>
      <p><strong>Are you a Receiver?</strong> ${isReceiver ? 'Yes' : 'No'}</p>
      <p><strong>About Yourself:</strong> ${aboutYourself || 'N/A'}</p>
      <p><strong>Concern:</strong></p>
      <p style="background:#fff; padding:10px; border-radius:5px; border:1px solid #ddd;">${concern || 'N/A'}</p>
    </div>
    <p>Please respond to the user at <strong>${email}</strong>.</p>
  `);
  await sendToAllAdmins({ subject: `Contact Us Query from ${name}: ${query || 'General'}`, html: adminHtml });

  // Confirmation to user
  const userHtml = baseTemplate(`
    <h2>We Received Your Message! 📬</h2>
    <p>Hi <strong>${name}</strong>, thank you for reaching out to us.</p>
    <div class="info-box">
      <p><strong>Your Query:</strong> ${query || 'N/A'}</p>
      <p><strong>Your Concern:</strong> ${concern || 'N/A'}</p>
    </div>
    <p>Our team will get back to you shortly at <strong>${email}</strong>.</p>
  `);
  await sendEmail({ to: email, subject: "We received your message! - We Don't Waste Food", html: userHtml });
};

// ─── 8. Rating Received (to Donor) ───────────────────────────────────────────
const sendRatingEmail = async (donor, receiver, food, rating, review) => {
  const stars = '⭐'.repeat(rating);
  const html = baseTemplate(`
    <h2>You Received a Rating! ${stars}</h2>
    <p>Hi <strong>${donor.fullname}</strong>, a receiver has rated your food donation.</p>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Rated By:</strong> ${receiver.fullname}</p>
      <p><strong>Rating:</strong> ${stars} (${rating}/5)</p>
      ${review ? `<p><strong>Review:</strong> ${review}</p>` : ''}
    </div>
    <p>Thank you for your continued contributions! 💚</p>
  `);
  await sendEmail({ to: donor.email, subject: `You got a ${rating}-star rating for "${food.name}"`, html });

  const adminHtml = baseTemplate(`
    <h2>New Rating Submitted ${stars}</h2>
    <div class="info-box">
      <p><strong>Food:</strong> ${food.name}</p>
      <p><strong>Donor:</strong> ${donor.fullname} (${donor.email})</p>
      <p><strong>Receiver:</strong> ${receiver.fullname} (${receiver.email})</p>
      <p><strong>Rating:</strong> ${stars} (${rating}/5)</p>
      ${review ? `<p><strong>Review:</strong> ${review}</p>` : ''}
    </div>
  `);
  await sendToAllAdmins({ subject: `New Rating: ${rating}/5 for "${food.name}"`, html: adminHtml });
};

// ─── 9. Promoted to Admin ─────────────────────────────────────────────────────
const sendPromotedToAdminEmail = async (user) => {
  const html = baseTemplate(`
    <h2>You've Been Promoted to Admin! 🛡️</h2>
    <p>Hi <strong>${user.fullname}</strong>, congratulations! You have been granted admin access.</p>
    <div class="info-box">
      <p><strong>Email:</strong> ${user.email}</p>
      <p><strong>New Role:</strong> Admin</p>
    </div>
    <p>You can now log in at <a href="http://localhost:3000/admin">the Admin Panel</a> using your email and password.</p>
  `);
  await sendEmail({ to: user.email, subject: "🛡️ You've been promoted to Admin!", html });
};

module.exports = {
  sendEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendFoodRequestedEmail,
  sendRequestAcceptedEmail,
  sendRequestRejectedEmail,
  sendFoodCollectedEmail,
  sendContactUsEmail,
  sendRatingEmail,
  sendPromotedToAdminEmail,
};