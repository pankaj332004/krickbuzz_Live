// SMTP email service using Nodemailer (gracefully falls back when SMTP env vars are unset)
const Logger = require("../utils/utilLogger");

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function createTransporter() {
  const nodemailer = require("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER.trim(),
      // Strip any spaces in case a 16-char Google App Password was pasted with spaces
      pass: process.env.SMTP_PASS.replace(/\s+/g, ""),
    },
  });
}

async function sendPasswordResetEmail({ to, name, resetToken }) {
  if (!isSmtpConfigured()) {
    Logger.info(`SMTP not configured; password reset email skipped for ${to}`);
    return { sent: false };
  }

  const from = (process.env.SMTP_FROM || process.env.SMTP_USER).trim();
  const frontendBase = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || "http://localhost:5173")
    .trim()
    .replace(/\/$/, "");
  const resetUrl = `${frontendBase}/?resetToken=${encodeURIComponent(resetToken)}`;

  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to,
    subject: "Krikbuzz Live — Reset Your Password",
    text: `Hi ${name || "Fan"},\n\nClick the link below to reset your Krikbuzz Live password (expires in 15 minutes):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;background:#0b1411;color:#f3f7f5;border-radius:12px;">
        <h2 style="color:#10b981;margin-top:0;">Krikbuzz Live — Password Reset</h2>
        <p>Hi ${name || "Fan"},</p>
        <p>Click the button below within <strong>15 minutes</strong> to choose a new password:</p>
        <p style="margin:20px 0;">
          <a href="${resetUrl}" style="display:inline-block;background:#10b981;color:#03150e;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;">Reset Password</a>
        </p>
        <p style="font-size:12px;color:#9ab3a8;">If the button doesn't work, copy and open this link in your browser:<br/>${resetUrl}</p>
        <p style="font-size:12px;color:#9ab3a8;">If you didn't request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  Logger.info(`Password reset email sent to ${to}`);
  return { sent: true };
}

module.exports = { isSmtpConfigured, sendPasswordResetEmail };
