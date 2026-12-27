/**
 * Canonical booking-date helpers so bookings always stay in their Booking Date / Month
 * (even when a Partner/Vendor is assigned later in another month or pickupDate changes).
 */

const EFFECTIVE_BOOKING_DATE_EXPR = { $ifNull: ["$bookingDate", "$createdAt"] };

function getEffectiveBookingDate(booking) {
  if (!booking) return null;
  return booking.bookingDate || booking.createdAt || null;
}

function buildBookingDateRangeCondition(start, end) {
  const dateBounds = {};
  if (start) dateBounds.$gte = start;
  if (end) dateBounds.$lte = end;

  if (!start && !end) return null;

  return {
    $or: [
      { bookingDate: dateBounds },
      {
        $or: [{ bookingDate: { $exists: false } }, { bookingDate: null }],
        createdAt: dateBounds,
      },
    ],
  };
}

function parseBookingDateInput(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parsed = new Date(`${s}T12:00:00.000+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

module.exports = {
  EFFECTIVE_BOOKING_DATE_EXPR,
  getEffectiveBookingDate,
  buildBookingDateRangeCondition,
  parseBookingDateInput,
};
