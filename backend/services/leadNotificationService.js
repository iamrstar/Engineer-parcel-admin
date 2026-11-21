const { sendEmail } = require('./emailService');

/**
 * Format a Date object into a readable Indian Standard Time string
 */
const formatIndianDateTime = (date) => {
  if (!date) return 'Not set';
  const d = new Date(date);
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

/**
 * Send an email notification to the assigned staff member when a follow-up is scheduled or updated
 */
const sendFollowUpNotificationEmail = async ({ handler, lead, followUpDate, followUpNote, loggedBy }) => {
  if (!handler || !handler.email) {
    console.warn(`[LeadNotification] No email address found for handler ${handler?.name || 'unknown'}. Skipping email.`);
    return null;
  }

  const cleanPhone = (lead.phone || '').replace(/\D/g, '');
  const waPhone = cleanPhone.startsWith('91') ? cleanPhone : `91${cleanPhone}`;
  const whatsappUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${lead.name || 'there'}, following up from Engineers Parcel regarding your inquiry.`)}`;
  const formattedFollowUp = formatIndianDateTime(followUpDate);

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 24px; }
          .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
          .header { background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 28px 24px; text-align: center; color: #ffffff; }
          .header h1 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
          .header p { margin: 6px 0 0 0; font-size: 13px; opacity: 0.9; }
          .body { padding: 28px 24px; }
          .alert-banner { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 14px 18px; margin-bottom: 24px; display: flex; align-items: center; }
          .alert-banner strong { color: #065f46; font-size: 15px; }
          .card { background: #f8fafc; border-radius: 12px; padding: 18px; border: 1px solid #e2e8f0; margin-bottom: 20px; }
          .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
          .row:last-child { border-bottom: none; }
          .label { color: #64748b; font-weight: 600; }
          .val { color: #0f172a; font-weight: 700; text-align: right; }
          .notes-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 14px; margin-top: 14px; color: #92400e; font-size: 13px; line-height: 1.5; }
          .actions { text-align: center; margin-top: 28px; }
          .btn-wa { display: inline-block; background: #25d366; color: #ffffff !important; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 10px; margin-right: 10px; }
          .btn-call { display: inline-block; background: #2563eb; color: #ffffff !important; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 10px; }
          .footer { background: #f1f5f9; padding: 16px 24px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Engineers Parcel CRM</h1>
            <p>New Follow-up Task Assigned to You</p>
          </div>
          <div class="body">
            <p style="font-size: 15px; margin-top: 0;">Hi <strong>${handler.name || handler.username}</strong>,</p>
            <p style="font-size: 13px; color: #475569; line-height: 1.5;">
              A follow-up task has been scheduled for you with the following lead. Please ensure timely contact.
            </p>

            <div class="alert-banner">
              <div>
                <strong>⏰ Scheduled For: ${formattedFollowUp}</strong>
              </div>
            </div>

            <div class="card">
              <div class="row">
                <span class="label">Customer Name</span>
                <span class="val">${lead.name || 'Guest Lead'}</span>
              </div>
              <div class="row">
                <span class="label">Phone / WhatsApp</span>
                <span class="val">${lead.phone}</span>
              </div>
              ${lead.company ? `
              <div class="row">
                <span class="label">Company</span>
                <span class="val">${lead.company}</span>
              </div>` : ''}
              ${(lead.pickupCity || lead.deliveryCity) ? `
              <div class="row">
                <span class="label">Route</span>
                <span class="val">${lead.pickupCity || 'N/A'} → ${lead.deliveryCity || 'N/A'}</span>
              </div>` : ''}
              <div class="row">
                <span class="label">Lead Channel</span>
                <span class="val">${lead.channel || lead.source || 'WhatsApp'}</span>
              </div>
              <div class="row">
                <span class="label">Lead Temperature</span>
                <span class="val" style="color: ${lead.temperature === 'Hot' ? '#dc2626' : lead.temperature === 'Warm' ? '#d97706' : '#2563eb'};">${lead.temperature || 'Normal'}</span>
              </div>
              <div class="row">
                <span class="label">Logged By</span>
                <span class="val">${loggedBy || 'System / Admin'}</span>
              </div>
            </div>

            ${followUpNote ? `
            <div class="notes-box">
              <strong>📝 Follow-up Agenda / Notes:</strong><br />
              ${followUpNote}
            </div>` : ''}

            <div class="actions">
              <a href="${whatsappUrl}" class="btn-wa" target="_blank">💬 Open WhatsApp Chat</a>
              <a href="tel:${lead.phone}" class="btn-call">📞 Call Customer</a>
            </div>
          </div>
          <div class="footer">
            Engineers Parcel Admin Portal &bull; Internal CRM Notification &bull; Confidential
          </div>
        </div>
      </body>
    </html>
  `;

  const text = `Engineers Parcel CRM - Follow-up Task\n\nHi ${handler.name || handler.username},\n\nA follow-up is scheduled for: ${formattedFollowUp}\nCustomer: ${lead.name} (${lead.phone})\nChannel: ${lead.channel || lead.source}\nNotes: ${followUpNote || 'None'}\n\nCall: ${lead.phone}\nWhatsApp: ${whatsappUrl}\n`;

  try {
    const info = await sendEmail({
      to: handler.email,
      subject: `🔔 Follow-up Reminder: ${lead.name || 'Lead'} (${lead.phone}) - ${formattedFollowUp}`,
      text,
      html
    });
    console.log(`[LeadNotification] Email notification sent to ${handler.email} for lead ${lead._id}`);
    return info;
  } catch (err) {
    console.error(`[LeadNotification] Failed to send email to ${handler.email}:`, err.message);
    return null;
  }
};

module.exports = {
  sendFollowUpNotificationEmail
};
