import { Router, Request, Response } from 'express';
import {
  buildCheckinWelcomePayload,
  sendCheckinWelcome,
  sendRentReminder,
  sendPaymentConfirmation,
  sendSupportRequest,
} from '../services/email.js';
import nodemailer from 'nodemailer';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { getDailyEmailQuotaStatus, incrementDailyEmailCount } from '../services/dailyEmailQuota.js';
import { supabase } from '../db/supabase.js';
import { getUserHostelIds } from '../utils/hostelScope.js';
import { isUUID } from '../utils/uuid.js';

const router = Router();

// Test Nodemailer connection & send test email
router.post('/test', async (req: Request, res: Response): Promise<void> => {
  try {
    const user = process.env.GMAIL_USER;
    const pass = process.env.GMAIL_APP_PASS;

    if (!user || !pass || pass.includes('xxxx')) {
      res.status(400).json({
        success: false,
        error: 'GMAIL_USER or GMAIL_APP_PASS is not properly configured in backend/.env',
      });
      return;
    }

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    });

    // Verify SMTP connection
    await transporter.verify();

    const targetEmail = req.body.to || user;

    await transporter.sendMail({
      from: `"HostelDesk" <${user}>`,
      to: targetEmail,
      subject: 'HostelDesk — Gmail / Nodemailer Connected Successfully 🎉',
      html: `
        <div style="font-family:Inter,sans-serif;max-width:520px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
          <div style="background:#0B0B0B;padding:28px 24px;">
            <h1 style="color:#FFFFFF;margin:0;font-size:22px;display:flex;align-items:center;gap:8px;">
              <span style="color:#EEFF2E;">★</span> HostelDesk
            </h1>
            <p style="color:#9CA3AF;margin:6px 0 0;font-size:13px;">Email Service Verification</p>
          </div>
          <div style="padding:24px;">
            <p style="color:#111827;font-size:15px;font-weight:600;margin-top:0;">Your Nodemailer Setup is Active!</p>
            <p style="color:#4B5563;font-size:14px;line-height:1.6;">
              Gmail App Password authentication succeeded. HostelDesk is now ready to send automated monthly rent reminders, payment confirmations, and checkout receipts.
            </p>
            <div style="background:#F5F5F0;border:1px solid #E5E7EB;border-radius:8px;padding:12px 16px;margin:20px 0;font-size:13px;color:#374151;">
              <strong>Sender Account:</strong> ${user}<br/>
              <strong>Delivered To:</strong> ${targetEmail}
            </div>
            <p style="color:#9CA3AF;font-size:12px;margin:24px 0 0;border-top:1px solid #E5E7EB;padding-top:12px;">
              HostelDesk Property Management System • Automated Notification
            </p>
          </div>
        </div>
      `,
    });

    res.json({
      success: true,
      message: `Test email sent successfully to ${targetEmail}`,
    });
  } catch (error: any) {
    console.error('Error testing Nodemailer connection:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to authenticate with Gmail',
    });
  }
});

// Send rent reminder email (Free for all plans via Nodemailer; capped at 1,000 free emails/day)
router.post(
  '/rent-reminder',
  authMiddleware,
  requireOwnerRole,
  async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantEmail, tenantName, amount, dueDate, roomNumber, hostelName, cycleLabel, floor, ownerWhatsapp, hostelId } = req.body;

    if (!tenantEmail || !tenantName || !amount || !dueDate || !roomNumber || !hostelName) {
      res.status(400).json({ error: 'Missing required fields for rent reminder' });
      return;
    }

    const quota = await getDailyEmailQuotaStatus();
    if (!quota.allowed) {
      res.status(429).json({
        error: `Today's daily limit of ${quota.limit.toLocaleString('en-IN')} free emails has been exceeded. Please try reminding the resident tomorrow.`,
        code: 'DAILY_EMAIL_LIMIT_EXCEEDED',
        used: quota.used,
        limit: quota.limit,
      });
      return;
    }

    let resolvedWhatsapp = typeof ownerWhatsapp === 'string' ? ownerWhatsapp.trim() : '';
    let resolvedFloor: number | string | null | undefined = floor;

    if (!resolvedWhatsapp && req.user?.id) {
      const ownedIds = await getUserHostelIds(req.user.id);
      const targetHostelId = isUUID(hostelId) && ownedIds.includes(String(hostelId)) ? String(hostelId) : ownedIds[0];
      if (targetHostelId) {
        const { data: hRow } = await supabase
          .from('hostels')
          .select('contact_phone')
          .eq('id', targetHostelId)
          .maybeSingle();
        resolvedWhatsapp = String(hRow?.contact_phone || '').trim();
      }
      if (!resolvedWhatsapp) {
        const { data: uRow } = await supabase
          .from('users')
          .select('phone')
          .eq('id', req.user.id)
          .maybeSingle();
        resolvedWhatsapp = String(uRow?.phone || '').trim();
      }
    }

    await sendRentReminder(
      tenantEmail,
      tenantName,
      Number(amount),
      dueDate,
      roomNumber,
      hostelName,
      cycleLabel,
      {
        floor: resolvedFloor ?? null,
        ownerWhatsapp: resolvedWhatsapp || null,
      }
    );

    const usedToday = incrementDailyEmailCount();
    res.json({
      success: true,
      message: 'Rent reminder email sent successfully',
      dailyUsed: usedToday,
      dailyLimit: quota.limit,
    });
  } catch (error) {
    console.error('Error sending rent reminder:', error);
    res.status(500).json({ error: 'Failed to send rent reminder email' });
  }
});

// Send payment confirmation email
router.post('/payment-confirmation', async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantEmail, tenantName, amount, method, date, roomNumber, hostelName } = req.body;

    if (!tenantEmail || !tenantName || !amount || !method || !date || !roomNumber || !hostelName) {
      res.status(400).json({ error: 'Missing required fields for payment confirmation' });
      return;
    }

    await sendPaymentConfirmation(
      tenantEmail,
      tenantName,
      Number(amount),
      method,
      date,
      roomNumber,
      hostelName
    );

    res.json({ success: true, message: 'Payment confirmation email sent successfully' });
  } catch (error) {
    console.error('Error sending payment confirmation:', error);
    res.status(500).json({ error: 'Failed to send payment confirmation email' });
  }
});

// Send or resend check-in welcome email for an owned tenant
router.post('/checkin-welcome', authMiddleware, requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { tenantId } = req.body || {};
    if (!tenantId || !isUUID(tenantId)) {
      res.status(400).json({ error: 'Valid tenantId is required' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'No owned hostels found' });
      return;
    }

    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('*')
      .eq('id', tenantId)
      .in('hostel_id', ownedHostelIds)
      .maybeSingle();

    if (tenantErr) throw tenantErr;
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found in your hostel branches' });
      return;
    }

    const { data: hostelRow, error: hostelErr } = await supabase
      .from('hostels')
      .select(
        'name, type, address, city, state, pincode, contact_phone, contact_email, hostel_registration_number, fssai_registration_number, gst_number, fire_noc_number'
      )
      .eq('id', tenant.hostel_id)
      .single();

    if (hostelErr || !hostelRow) {
      res.status(404).json({ error: 'Hostel branch details not found' });
      return;
    }

    let roomRow: any = null;
    if (tenant.room_id) {
      const { data } = await supabase
        .from('rooms')
        .select('type, capacity, floor')
        .eq('id', tenant.room_id)
        .maybeSingle();
      roomRow = data;
    } else {
      const { data } = await supabase
        .from('rooms')
        .select('type, capacity, floor')
        .eq('hostel_id', tenant.hostel_id)
        .eq('room_number', tenant.room_number)
        .maybeSingle();
      roomRow = data;
    }

    const payload = buildCheckinWelcomePayload(tenant, hostelRow, roomRow);
    await sendCheckinWelcome(payload);

    res.json({
      success: true,
      message: `Check-in welcome email sent to ${tenant.email}`,
    });
  } catch (error: any) {
    console.error('Error sending check-in welcome email:', error?.message || error);
    res.status(502).json({
      error: error?.message || 'Failed to send check-in welcome email',
    });
  }
});

// Send owner support message from Contact Us page
router.post('/support', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const { senderName, senderEmail, topic, branchName, subject, message } = req.body || {};
    if (!subject || !message) {
      res.status(400).json({ error: 'Subject and message are required' });
      return;
    }

    await sendSupportRequest({
      senderName: String(senderName || req.user?.name || 'HostelDesk Owner').trim(),
      senderEmail: String(senderEmail || req.user?.email || '').trim(),
      topic: String(topic || 'General Support').trim(),
      branchName: String(branchName || 'All Hostels').trim(),
      subject: String(subject).trim(),
      message: String(message).trim(),
    });

    res.json({ success: true, message: 'Support message sent successfully' });
  } catch (error: any) {
    console.error('Error sending support request:', error?.message || error);
    res.status(502).json({
      error: error?.message || 'Failed to send support message',
    });
  }
});

export default router;
