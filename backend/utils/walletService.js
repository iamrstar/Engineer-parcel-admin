const Booking = require("../models/Booking");
const Partner = require("../models/Partner");
const WalletTransaction = require("../models/WalletTransaction");
const WalletRedemption = require("../models/WalletRedemption");
const IncentiveConfig = require("../models/IncentiveConfig");
const { usesPartnerSettlement } = require("./paymentQueryHelpers");
const {
  EP_POINTS_CUTOVER_DATE,
  normalizeIncentiveConfig,
  calculateBookingsIncentivesBatch,
} = require("./incentiveCalculator");

/**
 * Load active IncentiveConfig singleton from DB (creating/falling back to defaults if absent).
 * Strips confidential margin fields when sanitizeForStaff is true.
 */
async function getActiveIncentiveConfig({ sanitizeForStaff = true } = {}) {
  const doc = await IncentiveConfig.findOne({ key: "default" }).lean();
  const cfg = normalizeIncentiveConfig(doc || {});
  const base = {
    minEligibleOrderAmount: cfg.minEligibleOrderAmount,
    rupeesPerPoint: cfg.rupeesPerPoint,
    maxOrderPoints: cfg.maxOrderPoints,
    walletRedeemThreshold: cfg.walletRedeemThreshold,
    leadConversionPercent: cfg.leadConversionPercent,
    packingDispatchPercent: cfg.packingDispatchPercent,
    trackingDeliveryPercent: cfg.trackingDeliveryPercent,
    bonusReview: cfg.bonusReview,
    bonusSla: cfg.bonusSla,
    bonusPartner: cfg.bonusPartner,
    updatedAt: doc?.updatedAt || null,
    updatedByName: doc?.updatedByName || "",
  };

  if (!sanitizeForStaff) {
    base.minNetMarginPercent = cfg.minNetMarginPercent;
    base.netMarginCapPercent = cfg.netMarginCapPercent;
  }

  return base;
}

const BOOKING_WALLET_SELECT =
  "bookingId createdAt status paymentStatus amountReceived pricing salesAgent handlingAgent packagingAgent trackingAgent isVendorBooking partnerId partnerName vendorId vendorName bookingSource leadId expenses packingPenalty packingPenaltyReason senderDetails.phone receiverDetails.phone receiverDetails.pincode";

/**
 * Compute full EP Points wallet breakdown for a staff member.
 * Optional `startDate` / `endDate` filters order entries & bonus transactions for period views
 * (note: redemption deductions always reflect lifetime wallet balance unless computed per-user).
 */
async function computeUserWallet(userId, options = {}) {
  const {
    startDate = null,
    endDate = null,
    sanitizeForStaff = true,
    includePreCutoverLegacy = false,
  } = options;
  const userIdStr = userId.toString();

  const hasDateRange = Boolean(startDate && endDate);
  const rangeStart = startDate ? new Date(startDate) : null;
  const rangeEnd = endDate ? new Date(endDate) : null;
  const isValidRange =
    hasDateRange &&
    !Number.isNaN(rangeStart.getTime()) &&
    !Number.isNaN(rangeEnd.getTime());

  // EP Points Wallet starts from 1 Dec 2026 onwards (all incentives up to 30 Nov 2026 are paid/settled).
  // Lifetime `availableToRedeem` uses Dec 1+ records even when a custom UI date filter is applied.
  const bookingQuery = {
    ...(includePreCutoverLegacy ? {} : { createdAt: { $gte: EP_POINTS_CUTOVER_DATE } }),
    $or: [
      { salesAgent: userId },
      { handlingAgent: userId },
      { packagingAgent: userId },
      { trackingAgent: userId },
    ],
  };

  const txQuery = {
    userId,
    status: "approved",
    ...(includePreCutoverLegacy ? {} : { createdAt: { $gte: EP_POINTS_CUTOVER_DATE } }),
  };

  const redemptionQuery = {
    userId,
    ...(includePreCutoverLegacy ? {} : { createdAt: { $gte: EP_POINTS_CUTOVER_DATE } }),
  };

  const [bookings, transactions, redemptions, fullCfg] = await Promise.all([
    Booking.find(bookingQuery)
      .select(BOOKING_WALLET_SELECT)
      .sort({ createdAt: -1 })
      .lean(),
    WalletTransaction.find(txQuery).sort({ createdAt: -1 }).lean(),
    WalletRedemption.find(redemptionQuery).sort({ createdAt: -1 }).lean(),
    getActiveIncentiveConfig({ sanitizeForStaff: false }),
  ]);

  const inRange = (d) => {
    if (!isValidRange) return true;
    const t = new Date(d).getTime();
    return t >= rangeStart.getTime() && t <= rangeEnd.getTime();
  };

  const batchResults = calculateBookingsIncentivesBatch(bookings, fullCfg, {
    excludePreCutoverLegacy: !includePreCutoverLegacy,
  });

  // Period totals (match custom date range if active, else lifetime)
  let orderUnlockedPoints = 0;
  let orderPendingPoints = 0;
  let orderForfeitedPoints = 0;
  let unlockedOrderCount = 0;
  let pendingOrderCount = 0;

  // Lifetime totals (always all-time for wallet balance & redemption eligibility)
  let lifetimeOrderUnlocked = 0;

  const orderItems = [];

  bookings.forEach((b) => {
    const res = batchResults.get((b._id || b.bookingId).toString());
    if (!res) return;

    const myEntries = res.entries.filter((e) => e.staffIdStr === userIdStr);
    if (myEntries.length === 0) return;

    const ptsEarned = myEntries.reduce((sum, e) => sum + e.points, 0);
    const roles = myEntries.map((e) => e.role);
    const anyForfeited = myEntries.every((e) => e.forfeited);

    const isForfeitedOrZero =
      anyForfeited || res.lockState === "forfeited" || res.lockState === "ineligible" || ptsEarned <= 0;

    if (!isForfeitedOrZero && res.lockState === "unlocked") {
      lifetimeOrderUnlocked += ptsEarned;
    }

    if (!inRange(b.createdAt)) return;

    if (isForfeitedOrZero) {
      orderForfeitedPoints += ptsEarned;
    } else if (res.lockState === "unlocked") {
      orderUnlockedPoints += ptsEarned;
      unlockedOrderCount += 1;
    } else {
      orderPendingPoints += ptsEarned;
      pendingOrderCount += 1;
    }

    const effectiveLockState = anyForfeited
      ? (res.lockState === "ineligible" ? "ineligible" : "forfeited")
      : res.lockState;
    const effectiveLockReason = anyForfeited
      ? myEntries.find((e) => e.forfeitReason)?.forfeitReason || res.lockReason || "Packing penalty"
      : res.lockReason;

    const item = {
      bookingObjectId: b._id,
      bookingId: b.bookingId,
      date: b.createdAt,
      orderStatus: b.status,
      paymentStatus: b.paymentStatus,
      orderValue: res.totalAmount,
      points: ptsEarned,
      roles: roles.join(", "),
      lockState: effectiveLockState,
      lockReason: effectiveLockReason,
      marginAdjusted: res.marginAdjusted,
    };

    if (!sanitizeForStaff) {
      item.netProfit = res.netProfit;
      item.marginPercent = res.marginPercent;
    }

    orderItems.push(item);
  });

  const lifetimeBonusNet = transactions.reduce((sum, t) => sum + (Number(t.points) || 0), 0);
  const lifetimeUnlockedPoints = Math.max(0, lifetimeOrderUnlocked + lifetimeBonusNet);

  const filteredTransactions = isValidRange ? transactions.filter((t) => inRange(t.createdAt)) : transactions;
  const bonusPointsNet = filteredTransactions.reduce((sum, t) => sum + (Number(t.points) || 0), 0);
  const totalUnlockedPoints = Math.max(0, orderUnlockedPoints + bonusPointsNet);

  let redeemedPaidPoints = 0;
  let requestedPendingPoints = 0;

  redemptions.forEach((r) => {
    if (r.status === "paid") {
      redeemedPaidPoints += Number(r.pointsRequested) || 0;
    } else if (r.status === "pending" || r.status === "approved") {
      requestedPendingPoints += Number(r.pointsRequested) || 0;
    }
  });

  const filteredRedemptions = isValidRange ? redemptions.filter((r) => inRange(r.createdAt)) : redemptions;

  const threshold = fullCfg.walletRedeemThreshold;
  const availableToRedeem = Math.max(
    0,
    lifetimeUnlockedPoints - redeemedPaidPoints - requestedPendingPoints
  );

  const clientConfig = sanitizeForStaff
    ? {
        minEligibleOrderAmount: fullCfg.minEligibleOrderAmount,
        rupeesPerPoint: fullCfg.rupeesPerPoint,
        maxOrderPoints: fullCfg.maxOrderPoints,
        walletRedeemThreshold: fullCfg.walletRedeemThreshold,
        leadConversionPercent: fullCfg.leadConversionPercent,
        packingDispatchPercent: fullCfg.packingDispatchPercent,
        trackingDeliveryPercent: fullCfg.trackingDeliveryPercent,
        bonusReview: fullCfg.bonusReview,
        bonusSla: fullCfg.bonusSla,
        bonusPartner: fullCfg.bonusPartner,
      }
    : fullCfg;

  return {
    userId: userIdStr,
    cutoverDate: EP_POINTS_CUTOVER_DATE.toISOString(),
    periodFiltered: isValidRange,
    threshold,
    canRedeem: availableToRedeem >= threshold,
    orderUnlockedPoints,
    orderPendingPoints,
    orderForfeitedPoints,
    bonusPointsNet,
    totalUnlockedPoints,
    lifetimeUnlockedPoints,
    redeemedPaidPoints,
    requestedPendingPoints,
    availableToRedeem,
    unlockedOrderCount,
    pendingOrderCount,
    orderItems,
    transactions: filteredTransactions,
    redemptions: filteredRedemptions,
    config: clientConfig,
  };
}

/**
 * Evaluate Corporate Partner Onboarding (+500 pts) eligibility:
 * Required: MOU signed AND at least 3 orders delivered AND payment received.
 */
async function evaluatePartnerBonusEligibility(partnerRef) {
  if (!partnerRef || !String(partnerRef).trim()) {
    return { found: false, eligible: false, missingReasons: ["Partner ID is required"] };
  }

  const refStr = String(partnerRef).trim();
  const mongoose = require("mongoose");
  const orConds = [
    { partnerId: { $regex: `^${refStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } },
    { vendorId: { $regex: `^${refStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } },
  ];
  if (mongoose.Types.ObjectId.isValid(refStr)) {
    orConds.push({ _id: refStr });
  }

  const partner = await Partner.findOne({ $or: orConds }).lean();
  if (!partner) {
    return { found: false, eligible: false, missingReasons: [`Partner "${refStr}" not found`] };
  }

  const partnerKeys = [partner.partnerId, partner.vendorId, String(partner._id)].filter(Boolean);
  const bookings = await Booking.find({
    status: { $nin: ["cancelled", "rto", "returned"] },
    $or: [
      { partnerId: { $in: partnerKeys } },
      { vendorId: { $in: partnerKeys } },
    ],
  })
    .select("bookingId status paymentStatus vendorPaymentStatus createdAt isVendorBooking partnerId vendorId")
    .lean();

  let deliveredOrders = 0;
  let deliveredAndPaidOrders = 0;

  bookings.forEach((b) => {
    const isDel = String(b.status || "").toLowerCase() === "delivered";
    if (!isDel) return;
    deliveredOrders += 1;

    const isPaid = usesPartnerSettlement(b)
      ? b.vendorPaymentStatus === "Paid"
      : b.vendorPaymentStatus === "Paid" || String(b.paymentStatus || "").toLowerCase() === "paid";

    if (isPaid) {
      deliveredAndPaidOrders += 1;
    }
  });

  const requiredOrders = 3;
  const mouOk = Boolean(partner.mouSigned);
  const ordersOk = deliveredAndPaidOrders >= requiredOrders;

  const priorBonus = await WalletTransaction.findOne({
    type: "bonus_partner",
    status: "approved",
    partnerId: { $in: partnerKeys },
  })
    .select("userName points createdAt")
    .lean();

  const missingReasons = [];
  if (!mouOk) missingReasons.push("MOU not marked signed");
  if (!ordersOk) missingReasons.push(`Only ${deliveredAndPaidOrders}/${requiredOrders} delivered & paid orders`);

  return {
    found: true,
    partner: {
      _id: partner._id,
      partnerId: partner.partnerId || partner.vendorId || String(partner._id),
      name: partner.name,
      mouSigned: mouOk,
      mouSignedDate: partner.mouSignedDate || null,
      mouNotes: partner.mouNotes || "",
    },
    totalOrders: bookings.length,
    deliveredOrders,
    deliveredAndPaidOrders,
    requiredDeliveredPaidOrders: requiredOrders,
    mouOk,
    ordersOk,
    eligible: mouOk && ordersOk,
    alreadyAwarded: Boolean(priorBonus),
    priorBonus,
    missingReasons,
  };
}

module.exports = {
  BOOKING_WALLET_SELECT,
  getActiveIncentiveConfig,
  computeUserWallet,
  evaluatePartnerBonusEligibility,
};
