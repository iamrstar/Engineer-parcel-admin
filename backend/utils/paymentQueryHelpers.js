/**
 * Partner-aware payment status query & aggregation helpers.
 *
 * Cutover Rule (2026-12-16T00:00:00.000Z onwards):
 * - Partner / Vendor orders created from 2026-12-16 onwards (including EP05719+):
 *     Paid / Partial / Pending evaluates `vendorPaymentStatus` & `vendorPaidAmount`
 *     (Partner -> Engineer's Parcel settlement), independent of Client/Customer-end `paymentStatus`.
 * - Legacy Partner orders (< 2026-12-16) and all Direct Retail orders:
 *     Evaluates `paymentStatus` & `amountReceived` to preserve historical Paid/Pending totals.
 */

const PARTNER_SETTLEMENT_CUTOVER_DATE = new Date("2026-12-16T00:00:00.000Z");

const PARTNER_ORDER_MATCH = {
  $or: [
    { isVendorBooking: true },
    { partnerId: { $exists: true, $nin: ["", null] } },
    { vendorId: { $regex: /^PAT/i } },
  ],
};

const PARTNER_SETTLEMENT_SCOPE_MATCH = {
  $and: [
    PARTNER_ORDER_MATCH,
    { createdAt: { $gte: PARTNER_SETTLEMENT_CUTOVER_DATE } },
  ],
};

const LEGACY_OR_DIRECT_SCOPE_MATCH = {
  $or: [
    {
      isVendorBooking: { $ne: true },
      $and: [
        { $or: [{ partnerId: { $exists: false } }, { partnerId: null }, { partnerId: "" }] },
        { $or: [{ vendorId: { $exists: false } }, { vendorId: null }, { vendorId: "" }, { vendorId: { $not: /^PAT/i } }] },
      ],
    },
    { createdAt: { $lt: PARTNER_SETTLEMENT_CUTOVER_DATE } },
  ],
};

function isPartnerOrderDoc(booking) {
  if (!booking) return false;
  return Boolean(
    booking.isVendorBooking ||
    (booking.partnerId && String(booking.partnerId).trim() !== "") ||
    (booking.vendorId && /^PAT/i.test(String(booking.vendorId).trim()))
  );
}

function usesPartnerSettlement(booking) {
  if (!isPartnerOrderDoc(booking)) return false;
  const created = booking.createdAt ? new Date(booking.createdAt) : new Date();
  return created >= PARTNER_SETTLEMENT_CUTOVER_DATE;
}

/**
 * MongoDB $match / find() condition for effective payment status.
 */
function buildEffectivePaymentCondition(paymentStatus) {
  if (!paymentStatus || paymentStatus === "all") return null;
  const lower = String(paymentStatus).trim().toLowerCase();

  if (lower === "paid") {
    return {
      $or: [
        { $and: [PARTNER_SETTLEMENT_SCOPE_MATCH, { vendorPaymentStatus: /^paid$/i }] },
        { $and: [LEGACY_OR_DIRECT_SCOPE_MATCH, { paymentStatus: "paid" }] },
      ],
    };
  }

  if (lower === "partial" || lower === "partially paid") {
    return {
      $or: [
        { $and: [PARTNER_SETTLEMENT_SCOPE_MATCH, { vendorPaymentStatus: /^partially paid$/i }] },
        { $and: [LEGACY_OR_DIRECT_SCOPE_MATCH, { paymentStatus: "partial" }] },
      ],
    };
  }

  if (lower === "unpaid" || lower === "pending" || lower === "due") {
    return {
      $or: [
        { $and: [PARTNER_SETTLEMENT_SCOPE_MATCH, { vendorPaymentStatus: { $not: /^paid$/i } }] },
        { $and: [LEGACY_OR_DIRECT_SCOPE_MATCH, { paymentStatus: { $ne: "paid" } }] },
      ],
    };
  }

  return {
    $and: [LEGACY_OR_DIRECT_SCOPE_MATCH, { paymentStatus: lower }],
  };
}

function applyEffectivePaymentFilter(query, paymentStatus) {
  const cond = buildEffectivePaymentCondition(paymentStatus);
  if (!cond) return query;
  query.$and = query.$and || [];
  query.$and.push(cond);
  return query;
}

const EFFECTIVE_PAYMENT_ADD_FIELDS_STAGE = {
  $addFields: {
    _totalAmountNum: {
      $convert: { input: "$pricing.totalAmount", to: "double", onError: 0, onNull: 0 },
    },
    _usePartnerSettlement: {
      $and: [
        {
          $or: [
            { $eq: ["$isVendorBooking", true] },
            { $gt: [{ $strLenCP: { $ifNull: ["$partnerId", ""] } }, 0] },
            {
              $eq: [
                { $substrCP: [{ $toUpper: { $ifNull: ["$vendorId", ""] } }, 0, 3] },
                "PAT",
              ],
            },
          ],
        },
        { $gte: ["$createdAt", PARTNER_SETTLEMENT_CUTOVER_DATE] },
      ],
    },
  },
};

const EFFECTIVE_PAYMENT_STATUS_STAGE = {
  $addFields: {
    _effectivePaymentStatus: {
      $cond: [
        "$_usePartnerSettlement",
        {
          $switch: {
            branches: [
              {
                case: { $eq: [{ $toLower: { $ifNull: ["$vendorPaymentStatus", ""] } }, "paid"] },
                then: "paid",
              },
              {
                case: { $eq: [{ $toLower: { $ifNull: ["$vendorPaymentStatus", ""] } }, "partially paid"] },
                then: "partial",
              },
            ],
            default: "pending",
          },
        },
        { $toLower: { $ifNull: ["$paymentStatus", "pending"] } },
      ],
    },
  },
};

const EFFECTIVE_PAID_AMOUNT_STAGE = {
  $addFields: {
    _effectivePaidAmount: {
      $cond: [
        { $eq: ["$_effectivePaymentStatus", "paid"] },
        "$_totalAmountNum",
        {
          $cond: [
            { $eq: ["$_effectivePaymentStatus", "partial"] },
            {
              $cond: [
                "$_usePartnerSettlement",
                { $convert: { input: "$vendorPaidAmount", to: "double", onError: 0, onNull: 0 } },
                { $convert: { input: "$amountReceived", to: "double", onError: 0, onNull: 0 } },
              ],
            },
            0,
          ],
        },
      ],
    },
  },
};

const EFFECTIVE_PAYMENT_PIPELINE_STAGES = [
  EFFECTIVE_PAYMENT_ADD_FIELDS_STAGE,
  EFFECTIVE_PAYMENT_STATUS_STAGE,
  EFFECTIVE_PAID_AMOUNT_STAGE,
];

module.exports = {
  PARTNER_SETTLEMENT_CUTOVER_DATE,
  isPartnerOrderDoc,
  usesPartnerSettlement,
  buildEffectivePaymentCondition,
  applyEffectivePaymentFilter,
  EFFECTIVE_PAYMENT_PIPELINE_STAGES,
};
