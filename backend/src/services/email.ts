import nodemailer from 'nodemailer';

function getTransporter() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASS;

  if (!user || !pass || pass.includes('xxxx')) {
    console.warn('[Email] GMAIL_USER or GMAIL_APP_PASS is not configured. Email will not be sent.');
    return null;
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user,
      pass,
    },
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseDateParts(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const match = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatReadableDate(dateStr?: string | null): string {
  const dt = parseDateParts(dateStr);
  if (!dt) return dateStr ? escapeHtml(dateStr) : '—';
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getOrdinalDay(dateStr?: string | null): string {
  const dt = parseDateParts(dateStr);
  if (!dt) return '1st';
  const day = dt.getUTCDate();
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function formatFloorLabel(floor?: number | null): string {
  if (floor === null || floor === undefined || Number.isNaN(Number(floor))) return '—';
  return Number(floor) === 0 ? 'Ground Floor' : `Floor ${Number(floor)}`;
}

function formatSharingLabel(type?: string | null, capacity?: number | null): string {
  const cap = Number(capacity);
  if (Number.isFinite(cap) && cap > 0) {
    const typeLabel = type ? ` (${escapeHtml(type)})` : '';
    return `${cap}-Sharing${typeLabel}`;
  }
  return type ? escapeHtml(type) : 'Standard';
}

export interface CheckinWelcomePayload {
  tenantEmail: string;
  tenantName: string;
  phone: string;
  roomNumber: string;
  roomType?: string | null;
  roomCapacity?: number | null;
  floor?: number | null;
  checkInDate: string;
  cycleStartDate?: string | null;
  cycleEndDate?: string | null;
  rentDueDate: string;
  rentAmount: number;
  advanceAmount: number;
  rentPaid: boolean;
  rentMethod?: string | null;
  advancePaid: boolean;
  advanceMethod?: string | null;
  hostelName: string;
  hostelType?: string | null;
  hostelAddress?: string | null;
  hostelCity?: string | null;
  hostelState?: string | null;
  hostelPincode?: string | null;
  hostelPhone?: string | null;
  hostelEmail?: string | null;
  hostelRegistrationNumber?: string | null;
  fssaiRegistrationNumber?: string | null;
  gstNumber?: string | null;
  fireNocNumber?: string | null;
}

export function buildCheckinWelcomePayload(
  tenant: any,
  hostel: any,
  room?: any,
  paymentMeta?: {
    collectAdvance?: boolean;
    advanceMethod?: string | null;
    collectRent?: boolean;
    rentMethod?: string | null;
  }
): CheckinWelcomePayload {
  const rentPaid =
    paymentMeta?.collectRent !== undefined ? Boolean(paymentMeta.collectRent) : Boolean(tenant.paid);
  const advancePaid =
    paymentMeta?.collectAdvance !== undefined
      ? Boolean(paymentMeta.collectAdvance)
      : Boolean(tenant.advance_paid ?? tenant.advancePaid);

  return {
    tenantEmail: tenant.email,
    tenantName: tenant.name,
    phone: tenant.phone,
    roomNumber: tenant.room_number ?? tenant.roomNumber,
    roomType: room?.type ?? null,
    roomCapacity: room?.capacity ?? null,
    floor: room?.floor ?? null,
    checkInDate: tenant.check_in ?? tenant.checkIn,
    cycleStartDate: tenant.cycle_start_date ?? tenant.cycleStartDate ?? tenant.check_in ?? tenant.checkIn,
    cycleEndDate: tenant.cycle_end_date ?? tenant.cycleEndDate ?? tenant.rent_due ?? tenant.rentDue,
    rentDueDate: tenant.rent_due ?? tenant.rentDue,
    rentAmount: Number(tenant.rent_amount ?? tenant.rentAmount ?? 0),
    advanceAmount: Number(tenant.advance_amount ?? tenant.advanceAmount ?? 0),
    rentPaid,
    rentMethod: rentPaid ? paymentMeta?.rentMethod || null : null,
    advancePaid,
    advanceMethod: advancePaid ? paymentMeta?.advanceMethod || null : null,
    hostelName: hostel?.name || 'HostelDesk',
    hostelType: hostel?.type || null,
    hostelAddress: hostel?.address || null,
    hostelCity: hostel?.city || null,
    hostelState: hostel?.state || null,
    hostelPincode: hostel?.pincode || null,
    hostelPhone: hostel?.contact_phone ?? hostel?.contactPhone ?? null,
    hostelEmail: hostel?.contact_email ?? hostel?.contactEmail ?? null,
    hostelRegistrationNumber: hostel?.hostel_registration_number ?? hostel?.hostelRegistrationNumber ?? null,
    fssaiRegistrationNumber: hostel?.fssai_registration_number ?? hostel?.fssaiRegistrationNumber ?? null,
    gstNumber: hostel?.gst_number ?? hostel?.gstNumber ?? null,
    fireNocNumber: hostel?.fire_noc_number ?? hostel?.fireNocNumber ?? null,
  };
}

export async function sendCheckinWelcome(payload: CheckinWelcomePayload): Promise<void> {
  const targetEmail = String(payload.tenantEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    throw new Error('Tenant email address is invalid.');
  }

  const transporter = getTransporter();
  if (!transporter) {
    throw new Error(
      'Gmail SMTP is not configured (missing valid GMAIL_USER or GMAIL_APP_PASS in backend environment).'
    );
  }

  const hostelName = escapeHtml(payload.hostelName || 'HostelDesk');
  const hostelTypeLabel = payload.hostelType ? `${escapeHtml(payload.hostelType)} Hostel` : 'Hostel Accommodation';
  const tenantName = escapeHtml(payload.tenantName);
  const roomNumber = escapeHtml(payload.roomNumber);
  const sharingLabel = formatSharingLabel(payload.roomType, payload.roomCapacity);
  const floorLabel = formatFloorLabel(payload.floor);

  const checkInLabel = formatReadableDate(payload.checkInDate);
  const cycleStartLabel = formatReadableDate(payload.cycleStartDate || payload.checkInDate);
  const cycleEndLabel = formatReadableDate(payload.cycleEndDate || payload.rentDueDate);
  const dueDateLabel = formatReadableDate(payload.rentDueDate);
  const dueOrdinal = getOrdinalDay(payload.checkInDate);

  const rentAmt = Math.max(0, Number(payload.rentAmount) || 0);
  const advAmt = Math.max(0, Number(payload.advanceAmount) || 0);
  const collectedTotal = (payload.rentPaid ? rentAmt : 0) + (payload.advancePaid ? advAmt : 0);
  const pendingTotal = (!payload.rentPaid ? rentAmt : 0) + (!payload.advancePaid && advAmt > 0 ? advAmt : 0);

  const rentStatusBadge = payload.rentPaid
    ? `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#DCFCE7;color:#166534;font-size:11px;font-weight:700;">PAID${payload.rentMethod ? ` • ${escapeHtml(payload.rentMethod)}` : ''}</span>`
    : `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#FEF3C7;color:#92400E;font-size:11px;font-weight:700;">PENDING • Due ${dueDateLabel}</span>`;

  const advanceStatusBadge =
    advAmt <= 0
      ? `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#F3F4F6;color:#4B5563;font-size:11px;font-weight:600;">Not Applicable</span>`
      : payload.advancePaid
      ? `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#DCFCE7;color:#166534;font-size:11px;font-weight:700;">PAID${payload.advanceMethod ? ` • ${escapeHtml(payload.advanceMethod)}` : ''}</span>`
      : `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#FEF3C7;color:#92400E;font-size:11px;font-weight:700;">PENDING</span>`;

  const addressParts = [
    payload.hostelAddress,
    payload.hostelCity,
    payload.hostelState,
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  let fullAddress = addressParts.join(', ');
  if (payload.hostelPincode && String(payload.hostelPincode).trim()) {
    fullAddress = fullAddress
      ? `${fullAddress} - ${String(payload.hostelPincode).trim()}`
      : String(payload.hostelPincode).trim();
  }

  const complianceItems: Array<{ label: string; value: string }> = [];
  if (payload.hostelRegistrationNumber?.trim()) {
    complianceItems.push({ label: 'Hostel Reg. No', value: payload.hostelRegistrationNumber.trim() });
  }
  if (payload.fssaiRegistrationNumber?.trim()) {
    complianceItems.push({ label: 'FSSAI Reg. No', value: payload.fssaiRegistrationNumber.trim() });
  }
  if (payload.gstNumber?.trim()) {
    complianceItems.push({ label: 'GST No', value: payload.gstNumber.trim() });
  }
  if (payload.fireNocNumber?.trim()) {
    complianceItems.push({ label: 'Fire NOC No', value: payload.fireNocNumber.trim() });
  }

  const complianceHtml =
    complianceItems.length > 0
      ? `
        <div style="margin-top:12px;padding-top:10px;border-top:1px dashed #E5E7EB;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">Registered Compliance Details</p>
          <p style="margin:0;font-size:12px;color:#374151;line-height:1.6;">
            ${complianceItems.map((c) => `<strong>${escapeHtml(c.label)}:</strong> ${escapeHtml(c.value)}`).join(' &nbsp;•&nbsp; ')}
          </p>
        </div>
      `
      : '';

  const info = await transporter.sendMail({
    from: `"${String(payload.hostelName || 'HostelDesk').replace(/"/g, '')}" <${process.env.GMAIL_USER}>`,
    to: targetEmail,
    subject: `Welcome to ${payload.hostelName || 'HostelDesk'} — Room ${payload.roomNumber} Check-in Confirmed`,
    html: `
      <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #E5E7EB;">
        <div style="background:#0B0B0B;padding:28px 24px;">
          <div style="font-size:20px;font-weight:700;color:#FFFFFF;margin:0;">
            <span style="color:#EEFF2E;">★</span> ${hostelName}
          </div>
          <p style="color:#D1D5DB;margin:6px 0 0;font-size:13px;">Check-in Confirmation &amp; Resident Welcome Pass • ${hostelTypeLabel}</p>
        </div>

        <div style="padding:24px;">
          <p style="color:#111827;font-size:15px;margin:0 0 10px;">Dear <strong>${tenantName}</strong>,</p>
          <p style="color:#4B5563;font-size:13.5px;line-height:1.6;margin:0 0 18px;">
            Welcome to <strong>${hostelName}</strong>! Your check-in has been completed and your bed in <strong>Room ${roomNumber}</strong> is now active. Below is your official allotment, billing cycle, and payment summary for your records.
          </p>

          <p style="margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">1. Room Allotment &amp; Resident Info</p>
          <table style="width:100%;border-collapse:collapse;margin-bottom:18px;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:10px 14px;background:#F9FAFB;color:#6B7280;font-size:13px;border-bottom:1px solid #E5E7EB;width:42%;">Resident Name</td>
              <td style="padding:10px 14px;background:#F9FAFB;color:#111827;font-size:13px;font-weight:600;border-bottom:1px solid #E5E7EB;">${tenantName}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;background:#FFFFFF;color:#6B7280;font-size:13px;border-bottom:1px solid #E5E7EB;">Room &amp; Sharing</td>
              <td style="padding:10px 14px;background:#FFFFFF;color:#111827;font-size:13px;font-weight:600;border-bottom:1px solid #E5E7EB;">Room ${roomNumber} • ${sharingLabel}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;background:#F9FAFB;color:#6B7280;font-size:13px;border-bottom:1px solid #E5E7EB;">Floor</td>
              <td style="padding:10px 14px;background:#F9FAFB;color:#111827;font-size:13px;font-weight:600;border-bottom:1px solid #E5E7EB;">${floorLabel}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;background:#FFFFFF;color:#6B7280;font-size:13px;">Registered Mobile / Email</td>
              <td style="padding:10px 14px;background:#FFFFFF;color:#111827;font-size:13px;">${escapeHtml(payload.phone)} • ${escapeHtml(targetEmail)}</td>
            </tr>
          </table>

          <p style="margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">2. Billing Cycle &amp; Due-Date Rule</p>
          <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:10px;padding:14px 16px;margin-bottom:18px;">
            <table style="width:100%;border-collapse:collapse;">
              <tr>
                <td style="padding:4px 0;color:#6B7280;font-size:13px;">Check-in Date:</td>
                <td style="padding:4px 0;color:#111827;font-size:13px;font-weight:600;text-align:right;">${checkInLabel}</td>
              </tr>
              <tr>
                <td style="padding:4px 0;color:#6B7280;font-size:13px;">Current Billing Cycle:</td>
                <td style="padding:4px 0;color:#111827;font-size:13px;font-weight:600;text-align:right;">${cycleStartLabel} – ${cycleEndLabel}</td>
              </tr>
              <tr>
                <td style="padding:4px 0;color:#6B7280;font-size:13px;">Next Rent Due Date:</td>
                <td style="padding:4px 0;color:#0B0B0B;font-size:13px;font-weight:700;text-align:right;">${dueDateLabel}</td>
              </tr>
            </table>
            <p style="margin:10px 0 0;padding-top:10px;border-top:1px solid #E5E7EB;font-size:12px;color:#4B5563;line-height:1.5;">
              <strong>Monthly Due Rule:</strong> Your monthly rent cycle renews on the <strong>${dueOrdinal}</strong> of every month based on your check-in date. Please settle rent on or before the cycle due date to avoid late reminders.
            </p>
          </div>

          <p style="margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">3. Rent &amp; Security Advance Summary</p>
          <table style="width:100%;border-collapse:collapse;margin-bottom:18px;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:10px 14px;background:#FFFFFF;color:#374151;font-size:13px;border-bottom:1px solid #E5E7EB;">Monthly Room Rent</td>
              <td style="padding:10px 14px;background:#FFFFFF;color:#111827;font-size:13px;font-weight:700;border-bottom:1px solid #E5E7EB;">₹${rentAmt.toLocaleString('en-IN')}</td>
              <td style="padding:10px 14px;background:#FFFFFF;text-align:right;border-bottom:1px solid #E5E7EB;">${rentStatusBadge}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;background:#F9FAFB;color:#374151;font-size:13px;border-bottom:1px solid #E5E7EB;">Security Advance Deposit</td>
              <td style="padding:10px 14px;background:#F9FAFB;color:#111827;font-size:13px;font-weight:700;border-bottom:1px solid #E5E7EB;">₹${advAmt.toLocaleString('en-IN')}</td>
              <td style="padding:10px 14px;background:#F9FAFB;text-align:right;border-bottom:1px solid #E5E7EB;">${advanceStatusBadge}</td>
            </tr>
            <tr>
              <td colspan="2" style="padding:11px 14px;background:#0B0B0B;color:#EEFF2E;font-size:13px;font-weight:700;">Total Paid at Check-in</td>
              <td style="padding:11px 14px;background:#0B0B0B;color:#FFFFFF;font-size:15px;font-weight:700;text-align:right;">₹${collectedTotal.toLocaleString('en-IN')}</td>
            </tr>
            ${
              pendingTotal > 0
                ? `<tr>
                    <td colspan="2" style="padding:9px 14px;background:#FEF2F2;color:#991B1B;font-size:12.5px;font-weight:600;">Remaining Balance Due</td>
                    <td style="padding:9px 14px;background:#FEF2F2;color:#991B1B;font-size:13px;font-weight:700;text-align:right;">₹${pendingTotal.toLocaleString('en-IN')}</td>
                  </tr>`
                : ''
            }
          </table>

          <p style="margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">4. Hostel Branch &amp; Compliance Info</p>
          <div style="background:#F5F5F0;border:1px solid #E5E7EB;border-radius:10px;padding:14px 16px;">
            <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#111827;">${hostelName} <span style="font-weight:500;color:#6B7280;font-size:12px;">(${hostelTypeLabel})</span></p>
            ${fullAddress ? `<p style="margin:0 0 6px;font-size:12.5px;color:#4B5563;">${escapeHtml(fullAddress)}</p>` : ''}
            <p style="margin:0;font-size:12.5px;color:#374151;">
              ${payload.hostelPhone?.trim() ? `<strong>Phone:</strong> ${escapeHtml(payload.hostelPhone.trim())}` : ''}
              ${payload.hostelPhone?.trim() && payload.hostelEmail?.trim() ? ' &nbsp;|&nbsp; ' : ''}
              ${payload.hostelEmail?.trim() ? `<strong>Email:</strong> ${escapeHtml(payload.hostelEmail.trim())}` : ''}
            </p>
            ${complianceHtml}
          </div>

          <p style="color:#9CA3AF;font-size:11.5px;margin:22px 0 0;border-top:1px solid #E5E7EB;padding-top:12px;">
            — ${hostelName} Management • Automated Check-in Confirmation
          </p>
        </div>
      </div>
    `,
  });

  if (Array.isArray(info.rejected) && info.rejected.length > 0) {
    throw new Error(`Mail server rejected recipient address: ${info.rejected.join(', ')}`);
  }
}

export function formatFloorRoomLabel(roomNumber: string, floor?: number | string | null): string {
  const cleanRoom = String(roomNumber || '').trim();
  if (floor === undefined || floor === null || floor === '') {
    return `Room ${cleanRoom}`;
  }
  const num = Number(floor);
  if (!Number.isNaN(num)) {
    const floorText = num === 0 ? 'Ground Floor' : `Floor ${num}`;
    return `${floorText}, Room ${cleanRoom}`;
  }
  return `${String(floor).trim()}, Room ${cleanRoom}`;
}

export async function sendRentReminder(
  tenantEmail: string,
  tenantName: string,
  amount: number,
  dueDate: string,
  roomNumber: string,
  hostelName: string,
  cycleLabel?: string,
  options?: {
    floor?: number | string | null;
    ownerWhatsapp?: string | null;
  }
): Promise<void> {
  if (!tenantEmail || !tenantEmail.includes('@')) {
    throw new Error('Tenant email address is invalid.');
  }

  const transporter = getTransporter();
  if (!transporter) {
    console.log(`[Email Mock] Rent reminder would be sent to ${tenantEmail} for ₹${amount}`);
    return;
  }

  const safeHostel = escapeHtml(hostelName || 'HostelDesk PG');
  const safeTenant = escapeHtml(tenantName);
  const safeRoom = escapeHtml(roomNumber);
  const safeFloorRoom = escapeHtml(formatFloorRoomLabel(roomNumber, options?.floor));
  const safeDue = escapeHtml(dueDate);
  const safeCycle = cycleLabel ? escapeHtml(cycleLabel) : '';
  const whatsappDisplay = (options?.ownerWhatsapp || '').trim() || 'Hostel Owner WhatsApp Number';
  const safeWhatsapp = escapeHtml(whatsappDisplay);

  const info = await transporter.sendMail({
    from: `"${String(hostelName || 'HostelDesk PG').replace(/"/g, '')}" <${process.env.GMAIL_USER}>`,
    to: tenantEmail,
    subject: `Monthly Rent Due Reminder (${cycleLabel || 'Current Cycle'}) — ${hostelName}`,
    html: `
      <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
        <div style="background:#0B0B0B;padding:26px 24px;">
          <h1 style="color:#ffffff;margin:0;font-size:20px;display:flex;align-items:center;gap:6px;">
            <span style="color:#EEFF2E;">★</span> ${safeHostel}
          </h1>
          <p style="color:#9CA3AF;margin:4px 0 0;font-size:13px;">Monthly Rent Notice & Reminder</p>
        </div>
        <div style="padding:24px;">
          <p style="color:#111827;font-size:15px;margin-top:0;">Dear <strong>${safeTenant}</strong>,</p>
          <p style="color:#4B5563;font-size:13px;line-height:1.5;">
            This is a friendly notification that your monthly accommodation fee for your room is due.
          </p>
          <table style="width:100%;border-collapse:collapse;margin:20px 0;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
            ${safeCycle ? `<tr><td style="padding:10px 14px;background:#f9fafb;color:#6B7280;font-size:13px;border-bottom:1px solid #e5e7eb;">Billing Cycle</td>
                <td style="padding:10px 14px;background:#f9fafb;border-bottom:1px solid #e5e7eb;"><strong style="color:#111827;">${safeCycle}</strong></td></tr>` : ''}
            <tr><td style="padding:10px 14px;background:#fff;color:#6B7280;font-size:13px;border-bottom:1px solid #e5e7eb;">Floor &amp; Room No</td>
                <td style="padding:10px 14px;background:#fff;border-bottom:1px solid #e5e7eb;"><strong style="color:#111827;">${safeFloorRoom}</strong></td></tr>
            <tr><td style="padding:10px 14px;background:#f9fafb;color:#6B7280;font-size:13px;border-bottom:1px solid #e5e7eb;">Amount Due</td>
                <td style="padding:10px 14px;background:#f9fafb;border-bottom:1px solid #e5e7eb;"><strong style="color:#0B0B0B;font-size:16px;">₹${Number(amount).toLocaleString('en-IN')}</strong></td></tr>
            <tr><td style="padding:10px 14px;background:#fff;color:#6B7280;font-size:13px;">Due Date</td>
                <td style="padding:10px 14px;background:#fff;"><strong style="color:#DC2626;">${safeDue}</strong></td></tr>
          </table>
          <p style="color:#4B5563;font-size:13px;line-height:1.5;">
            Please clear your dues via UPI, Bank Transfer or at the office counter to continue your room reservation.
          </p>

          <div style="background:#F5F5F0;border:1px solid #E5E7EB;border-left:4px solid #0B0B0B;border-radius:8px;padding:14px 16px;margin:18px 0;">
            <p style="margin:0 0 8px;color:#111827;font-size:13px;font-weight:700;">
              Payment Confirmation Procedure (Important)
            </p>
            <p style="margin:0 0 10px;color:#4B5563;font-size:12.5px;line-height:1.5;">
              After completing your payment, please share the details below on <strong>WhatsApp</strong> with the Owner so we can verify and confirm your rent payment:
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;color:#111827;">
              <tr>
                <td style="padding:3px 0;color:#6B7280;width:130px;"><strong>Name:</strong></td>
                <td style="padding:3px 0;">${safeTenant}</td>
              </tr>
              <tr>
                <td style="padding:3px 0;color:#6B7280;"><strong>Floor &amp; Room No:</strong></td>
                <td style="padding:3px 0;">${safeFloorRoom} (Room ${safeRoom})</td>
              </tr>
              <tr>
                <td style="padding:3px 0;color:#6B7280;"><strong>Payment Screenshot:</strong></td>
                <td style="padding:3px 0;">Attach payment receipt / UPI transaction screenshot</td>
              </tr>
              <tr>
                <td style="padding:3px 0;color:#6B7280;"><strong>Send to WhatsApp:</strong></td>
                <td style="padding:3px 0;"><strong style="color:#0B0B0B;">${safeWhatsapp}</strong> (Owner)</td>
              </tr>
            </table>
          </div>

          <p style="color:#9CA3AF;font-size:12px;margin-top:24px;border-top:1px solid #e5e7eb;padding-top:14px;">
            — ${safeHostel} Management • Automated Monthly Notification
          </p>
        </div>
      </div>
    `,
  });

  if (Array.isArray(info.rejected) && info.rejected.length > 0) {
    throw new Error(`Mail server rejected recipient address: ${info.rejected.join(', ')}`);
  }
}

export async function sendPaymentConfirmation(
  tenantEmail: string,
  tenantName: string,
  amount: number,
  method: string,
  date: string,
  roomNumber: string,
  hostelName: string
): Promise<void> {
  const transporter = getTransporter();
  if (!transporter) {
    console.log(`[Email Mock] Payment confirmation would be sent to ${tenantEmail} for ₹${amount}`);
    return;
  }

  await transporter.sendMail({
    from: `"${hostelName}" <${process.env.GMAIL_USER}>`,
    to: tenantEmail,
    subject: `Payment Received ✅ — ${hostelName}`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="background:linear-gradient(135deg,#22c55e,#16a34a);padding:28px 24px;">
          <h1 style="color:#fff;margin:0;font-size:22px;">✅ Payment Confirmed</h1>
          <p style="color:#dcfce7;margin:4px 0 0;font-size:14px;">${hostelName}</p>
        </div>
        <div style="padding:24px;">
          <p style="color:#1e293b;font-size:16px;">Dear <strong>${tenantName}</strong>,</p>
          <p style="color:#475569;">We have received your rent payment. Thank you!</p>
          <table style="width:100%;border-collapse:collapse;margin:20px 0;">
            <tr><td style="padding:12px 16px;background:#f8fafc;color:#64748b;font-size:14px;">Room No</td>
                <td style="padding:12px 16px;background:#f8fafc;"><strong>${roomNumber}</strong></td></tr>
            <tr><td style="padding:12px 16px;color:#64748b;font-size:14px;">Amount Paid</td>
                <td style="padding:12px 16px;"><strong style="color:#22c55e;font-size:18px;">₹${amount.toLocaleString('en-IN')}</strong></td></tr>
            <tr><td style="padding:12px 16px;background:#f8fafc;color:#64748b;font-size:14px;">Payment Method</td>
                <td style="padding:12px 16px;background:#f8fafc;">${method}</td></tr>
            <tr><td style="padding:12px 16px;color:#64748b;font-size:14px;">Date</td>
                <td style="padding:12px 16px;">${date}</td></tr>
          </table>
          <p style="color:#94a3b8;font-size:13px;margin-top:32px;border-top:1px solid #e2e8f0;padding-top:16px;">— ${hostelName} Management</p>
        </div>
      </div>
    `,
  });
}

export async function sendSupportRequest(payload: {
  senderName: string;
  senderEmail: string;
  topic: string;
  branchName: string;
  subject: string;
  message: string;
}): Promise<void> {
  const transporter = getTransporter();
  if (!transporter) {
    throw new Error('Gmail SMTP is not configured on the backend server.');
  }

  const supportInbox = process.env.SUPPORT_EMAIL || process.env.GMAIL_USER;
  if (!supportInbox) {
    throw new Error('Support recipient email is not configured.');
  }

  await transporter.sendMail({
    from: `"HostelDesk Support Form" <${process.env.GMAIL_USER}>`,
    to: supportInbox,
    replyTo: payload.senderEmail || undefined,
    subject: `[HostelDesk Support • ${payload.topic}] ${payload.subject}`,
    html: `
      <div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
        <div style="background:#0B0B0B;padding:24px;">
          <h1 style="color:#ffffff;margin:0;font-size:18px;">
            <span style="color:#EEFF2E;">★</span> HostelDesk Support Request
          </h1>
          <p style="color:#9CA3AF;margin:4px 0 0;font-size:12px;">Topic: ${escapeHtml(payload.topic)}</p>
        </div>
        <div style="padding:22px;">
          <table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:9px 12px;background:#f9fafb;color:#6B7280;font-size:12.5px;border-bottom:1px solid #e5e7eb;">Sender</td>
              <td style="padding:9px 12px;background:#f9fafb;color:#111827;font-size:12.5px;font-weight:600;border-bottom:1px solid #e5e7eb;">${escapeHtml(payload.senderName)} (${escapeHtml(payload.senderEmail || 'N/A')})</td>
            </tr>
            <tr>
              <td style="padding:9px 12px;background:#fff;color:#6B7280;font-size:12.5px;border-bottom:1px solid #e5e7eb;">Hostel Branch</td>
              <td style="padding:9px 12px;background:#fff;color:#111827;font-size:12.5px;border-bottom:1px solid #e5e7eb;">${escapeHtml(payload.branchName || 'All Hostels')}</td>
            </tr>
            <tr>
              <td style="padding:9px 12px;background:#f9fafb;color:#6B7280;font-size:12.5px;">Subject</td>
              <td style="padding:9px 12px;background:#f9fafb;color:#111827;font-size:12.5px;font-weight:600;">${escapeHtml(payload.subject)}</td>
            </tr>
          </table>
          <div style="background:#F5F5F0;border:1px solid #e5e7eb;border-radius:8px;padding:14px;font-size:13px;color:#111827;white-space:pre-wrap;line-height:1.6;">${escapeHtml(payload.message)}</div>
        </div>
      </div>
    `,
  });
}
