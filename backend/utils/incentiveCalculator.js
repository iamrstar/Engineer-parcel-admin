/**
 * Hybrid EP Points Incentive Engine (Smooth Linear Scale + Hidden Net Margin Guardrail)
 *
 * Key rules:
 * 1. Exclusions (0 pts):
 *    - Partner / Vendor orders (isVendorBooking, partnerId, partnerName, or non-courier vendorId)
 *    - Direct self-checkout website orders (bookingSource in ['website', 'web'] with NO leadId & NO sales/handling agent)
 *    - Cancelled / RTO / Returned orders
 *    - Orders with bill value < Rs. 300
 * 2. Smooth Linear Scale (solves slab cliff manipulation at Rs. 1,500 / Rs. 2,000):
 *    - 1 EP Point = Rs. 1.00
 *    - Raw order points = Math.round(realizedAmount / 50) -> 2% linear scale, capped at 500 EP pts/order
 *    - Anti-split guard: same-day orders sharing sender phone + receiver phone/pincode share the 500 pt order cap
 * 3. Hidden Net Margin Guardrail (confidential — never exposed to non-admin staff):
 *    - When booking.expenses.totalExpenses > 0:
 *        revenueExclGst = Math.max(0, totalAmount - tax)
 *        netProfit = revenueExclGst - expenses.totalExpenses
 *        marginPct = revenueExclGst > 0 ? (netProfit / revenueExclGst) * 100 : 0
 *        If netProfit <= 0 or marginPct < 10% -> 0 EP points (below min margin)
 *        Else orderPoints = Math.min(rawOrderPoints, Math.floor(netProfit * NET_MARGIN_CAP_RATIO), MAX_ORDER_POINTS)
 * 4. Lock-in State (Pending vs Unlocked):
 *    - Unlocked ONLY when status === 'delivered' AND paymentStatus === 'paid' AND expenses.totalExpenses > 0
 *    - Otherwise points stay in Pending (with lockReason for transparency)
 * 5. Milestone Role Split (40% Lead & Conversion / 35% Packing & Dispatch / 25% Tracking & Delivery):
 *    - Lead & Conversion (40%): 100% if solo or same user in both, else 50/50 split (20% Lead by + 20% Handled by)
 *    - Packing & Dispatch (35%): Dispatch by (0 pts / forfeited if booking.packingPenalty === true)
 *    - Tracking & Delivery (25%): Tracking by
 */

const EP_POINTS_CUTOVER_DATE = new Date("2026-12-01T00:00:00.000+05:30");

function isPreCutoverLegacyBooking(booking) {
  if (!booking || !booking.createdAt) return false;
  const created = new Date(booking.createdAt);
  if (Number.isNaN(created.getTime())) return false;
  return created < EP_POINTS_CUTOVER_DATE;
}

const DEFAULT_INCENTIVE_CONFIG = {
  minEligibleOrderAmount: 300,
  rupeesPerPoint: 50, // Smooth 2% linear scale (1 EP pt per Rs. 50)
  maxOrderPoints: 500,
  minNetMarginPercent: 10,
  netMarginCapPercent: 15, // Max 15% of Net Profit (retains >=85% profit for company)
  walletRedeemThreshold: 1000,
  leadConversionPercent: 40,
  packingDispatchPercent: 35,
  trackingDeliveryPercent: 25,
  bonusReview: 25,
  bonusSla: 300,
  bonusPartner: 500,
};

const MIN_ELIGIBLE_ORDER_AMOUNT = DEFAULT_INCENTIVE_CONFIG.minEligibleOrderAmount;
const RUPEES_PER_POINT = DEFAULT_INCENTIVE_CONFIG.rupeesPerPoint;
const MAX_ORDER_POINTS = DEFAULT_INCENTIVE_CONFIG.maxOrderPoints;
const MIN_NET_MARGIN_PERCENT = DEFAULT_INCENTIVE_CONFIG.minNetMarginPercent;
const NET_MARGIN_CAP_RATIO = DEFAULT_INCENTIVE_CONFIG.netMarginCapPercent / 100;
const WALLET_REDEEM_THRESHOLD = DEFAULT_INCENTIVE_CONFIG.walletRedeemThreshold;

const BONUS_DEFAULTS = {
  bonus_review: DEFAULT_INCENTIVE_CONFIG.bonusReview,
  bonus_sla: DEFAULT_INCENTIVE_CONFIG.bonusSla,
  bonus_partner: DEFAULT_INCENTIVE_CONFIG.bonusPartner,
};

function normalizeIncentiveConfig(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const minEligibleOrderAmount = Math.max(0, Number(src.minEligibleOrderAmount ?? DEFAULT_INCENTIVE_CONFIG.minEligibleOrderAmount) || 0);
  const rupeesPerPoint = Math.max(5, Number(src.rupeesPerPoint ?? DEFAULT_INCENTIVE_CONFIG.rupeesPerPoint) || DEFAULT_INCENTIVE_CONFIG.rupeesPerPoint);
  const maxOrderPoints = Math.max(10, Number(src.maxOrderPoints ?? DEFAULT_INCENTIVE_CONFIG.maxOrderPoints) || DEFAULT_INCENTIVE_CONFIG.maxOrderPoints);
  const minNetMarginPercent = Math.max(0, Number(src.minNetMarginPercent ?? DEFAULT_INCENTIVE_CONFIG.minNetMarginPercent) || 0);
  const netMarginCapPercent = Math.max(1, Math.min(80, Number(src.netMarginCapPercent ?? DEFAULT_INCENTIVE_CONFIG.netMarginCapPercent) || DEFAULT_INCENTIVE_CONFIG.netMarginCapPercent));
  const walletRedeemThreshold = Math.max(50, Number(src.walletRedeemThreshold ?? DEFAULT_INCENTIVE_CONFIG.walletRedeemThreshold) || DEFAULT_INCENTIVE_CONFIG.walletRedeemThreshold);

  const leadPct = Number(src.leadConversionPercent ?? DEFAULT_INCENTIVE_CONFIG.leadConversionPercent);
  const dispatchPct = Number(src.packingDispatchPercent ?? DEFAULT_INCENTIVE_CONFIG.packingDispatchPercent);
  const trackingPct = Number(src.trackingDeliveryPercent ?? DEFAULT_INCENTIVE_CONFIG.trackingDeliveryPercent);
  const sumPct = leadPct + dispatchPct + trackingPct;
  const validSplit = sumPct > 0 && Math.abs(sumPct - 100) <= 0.01;

  return {
    minEligibleOrderAmount,
    rupeesPerPoint,
    maxOrderPoints,
    minNetMarginPercent,
    netMarginCapPercent,
    netMarginCapRatio: netMarginCapPercent / 100,
    walletRedeemThreshold,
    leadConversionPercent: validSplit ? leadPct : DEFAULT_INCENTIVE_CONFIG.leadConversionPercent,
    packingDispatchPercent: validSplit ? dispatchPct : DEFAULT_INCENTIVE_CONFIG.packingDispatchPercent,
    trackingDeliveryPercent: validSplit ? trackingPct : DEFAULT_INCENTIVE_CONFIG.trackingDeliveryPercent,
    bonusReview: Math.max(0, Number(src.bonusReview ?? DEFAULT_INCENTIVE_CONFIG.bonusReview) || 0),
    bonusSla: Math.max(0, Number(src.bonusSla ?? DEFAULT_INCENTIVE_CONFIG.bonusSla) || 0),
    bonusPartner: Math.max(0, Number(src.bonusPartner ?? DEFAULT_INCENTIVE_CONFIG.bonusPartner) || 0),
  };
}

const COURIER_KEYWORDS = [
  "bluedart",
  "blue dart",
  "dtdc",
  "delhivery",
  "safe express",
  "safex",
  "india post",
  "i carry",
  "icarry",
  "icl",
  "carry",
  "ekart",
  "xpressbees",
  "fedex",
];

function isCourierValue(val) {
  if (!val) return false;
  const lower = String(val).toLowerCase();
  return COURIER_KEYWORDS.some((kw) => lower.includes(kw));
}

function isPartnerOrVendorOrder(booking) {
  if (!booking) return false;
  if (booking.isVendorBooking) return true;
  if (booking.partnerId && String(booking.partnerId).trim() !== "") return true;
  if (booking.partnerName && String(booking.partnerName).trim() !== "") return true;
  if (
    booking.vendorId &&
    String(booking.vendorId).trim() !== "" &&
    !isCourierValue(booking.vendorId)
  ) {
    return true;
  }
  return false;
}

function isDirectSelfWebsiteOrder(booking) {
  if (!booking) return false;
  const src = String(booking.bookingSource || "").trim().toLowerCase();
  const isWeb = src === "website" || src === "web";
  if (!isWeb) return false;
  // Abandoned website quote leads converted by staff have leadId / salesAgent / handlingAgent
  const hasRepAttribution = Boolean(
    booking.leadId || booking.salesAgent || booking.handlingAgent
  );
  return !hasRepAttribution;
}

/**
 * Build role-level 0-point entries so assigned staff always see WHY an order yielded 0 pts
 * (e.g. "Partner order", "Website order", "Low margin", "Order cancelled", "Below ₹300 min").
 */
function buildZeroEntriesForBooking(booking, totalAmount, cfg, lockState, lockReason, marginAdjusted = false) {
  if (!booking) return [];
  const salesId = booking.salesAgent ? (booking.salesAgent._id || booking.salesAgent).toString() : null;
  const handlingId = booking.handlingAgent ? (booking.handlingAgent._id || booking.handlingAgent).toString() : null;

  const leadPct = cfg.leadConversionPercent;
  const splitPct = Math.round((leadPct / 2) * 10) / 10;

  const targets = [];
  if (salesId && handlingId && salesId !== handlingId) {
    targets.push({ field: "salesAgent", role: `Lead Generation (${splitPct}%)`, agent: booking.salesAgent });
    targets.push({ field: "handlingAgent", role: `Lead Conversion (${splitPct}%)`, agent: booking.handlingAgent });
  } else if (salesId) {
    targets.push({ field: "salesAgent", role: `Lead Gen & Conversion (${leadPct}%)`, agent: booking.salesAgent });
  } else if (handlingId) {
    targets.push({ field: "handlingAgent", role: `Lead Gen & Conversion (${leadPct}%)`, agent: booking.handlingAgent });
  }
  if (booking.packagingAgent) {
    targets.push({ field: "packagingAgent", role: "Packing & Dispatch", agent: booking.packagingAgent });
  }
  if (booking.trackingAgent) {
    targets.push({ field: "trackingAgent", role: "Tracking & Delivery", agent: booking.trackingAgent });
  }

  return targets.map((t) => {
    const staffId = t.agent._id || t.agent;
    return {
      field: t.field,
      role: t.role,
      staffId,
      staffIdStr: staffId.toString(),
      staffName: t.agent.name || "Unknown",
      orderValue: totalAmount,
      incentiveEarned: 0,
      points: 0,
      forfeited: true,
      forfeitReason: lockReason,
      lockState,
      lockReason,
      marginAdjusted,
    };
  });
}

/**
 * Earlier incentive method for orders created before 1 Dec 2026 (settled/paid till 30 Nov 2026):
 * 5% total capped at Rs. 500 (2.5% Lead+Handled / 2.5% Dispatch+Tracking), Partner orders excluded.
 */
function calculatePreCutoverLegacyIncentives(booking, totalAmount) {
  if (isPartnerOrVendorOrder(booking)) {
    const reason = "Partner order";
    return {
      eligible: false,
      isLegacyPreCutover: true,
      totalAmount,
      orderPoints: 0,
      lockState: "ineligible",
      lockReason: reason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, DEFAULT_INCENTIVE_CONFIG, "ineligible", reason),
    };
  }

  const maxPool = Math.min(500, totalAmount * 0.05);
  const roleTargets = [];
  const salesId = booking.salesAgent ? (booking.salesAgent._id || booking.salesAgent).toString() : null;
  const handlingId = booking.handlingAgent ? (booking.handlingAgent._id || booking.handlingAgent).toString() : null;

  if (salesId && handlingId && salesId !== handlingId) {
    roleTargets.push({ field: "salesAgent", role: "Lead by (Earlier Method)", agent: booking.salesAgent, share: 0.25 });
    roleTargets.push({ field: "handlingAgent", role: "Handled by (Earlier Method)", agent: booking.handlingAgent, share: 0.25 });
  } else if (salesId) {
    roleTargets.push({ field: "salesAgent", role: "Sales / Lead (Earlier Method)", agent: booking.salesAgent, share: 0.5 });
  } else if (handlingId) {
    roleTargets.push({ field: "handlingAgent", role: "Handled by (Earlier Method)", agent: booking.handlingAgent, share: 0.5 });
  }
  if (booking.packagingAgent) {
    roleTargets.push({ field: "packagingAgent", role: "Dispatch by (Earlier Method)", agent: booking.packagingAgent, share: 0.25 });
  }
  if (booking.trackingAgent) {
    roleTargets.push({ field: "trackingAgent", role: "Tracking by (Earlier Method)", agent: booking.trackingAgent, share: 0.25 });
  }

  const entries = roleTargets.map((t) => {
    const amt = Math.round(maxPool * t.share * 100) / 100;
    const staffId = t.agent._id || t.agent;
    return {
      field: t.field,
      role: t.role,
      staffId,
      staffIdStr: staffId.toString(),
      staffName: t.agent.name || "Unknown",
      orderValue: totalAmount,
      incentiveEarned: amt,
      points: amt,
      forfeited: false,
      forfeitReason: "",
      lockState: "unlocked",
      lockReason: "Paid till 30 Nov (Earlier Method)",
      marginAdjusted: false,
    };
  });

  return {
    eligible: entries.length > 0 && maxPool > 0,
    isLegacyPreCutover: true,
    totalAmount,
    rawOrderPoints: Math.round(maxPool * 100) / 100,
    orderPoints: Math.round(maxPool * 100) / 100,
    marginAdjusted: false,
    marginFlag: "legacy_pre_cutover",
    netProfit: null,
    marginPercent: null,
    lockState: "unlocked",
    lockReason: "Paid till 30 Nov (Earlier Method)",
    entries,
  };
}

/**
 * Evaluate a single booking's EP Points (without cross-order anti-split batching).
 */
function calculateBookingIncentives(booking, options = {}) {
  const cfg = normalizeIncentiveConfig(options.config);

  if (!booking) {
    return { eligible: false, totalAmount: 0, orderPoints: 0, lockState: "ineligible", lockReason: "Missing booking", entries: [] };
  }

  const totalAmount = Number(booking.pricing?.totalAmount) || 0;

  if (isPreCutoverLegacyBooking(booking)) {
    if (options.excludePreCutoverLegacy) {
      const reason = "Paid till 30 Nov (Settled)";
      return {
        eligible: false,
        isLegacyPreCutover: true,
        totalAmount,
        orderPoints: 0,
        lockState: "ineligible",
        lockReason: reason,
        entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, "ineligible", reason),
      };
    }
    return calculatePreCutoverLegacyIncentives(booking, totalAmount);
  }

  if (isPartnerOrVendorOrder(booking)) {
    const reason = "Partner order";
    return {
      eligible: false,
      totalAmount,
      orderPoints: 0,
      lockState: "ineligible",
      lockReason: reason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, "ineligible", reason),
    };
  }

  if (isDirectSelfWebsiteOrder(booking)) {
    const reason = "Website order";
    return {
      eligible: false,
      totalAmount,
      orderPoints: 0,
      lockState: "ineligible",
      lockReason: reason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, "ineligible", reason),
    };
  }

  const orderStatus = String(booking.status || "").trim().toLowerCase();
  if (["cancelled", "rto", "returned"].includes(orderStatus)) {
    const reason = `Order ${orderStatus}`;
    return {
      eligible: false,
      totalAmount,
      orderPoints: 0,
      lockState: "forfeited",
      lockReason: reason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, "forfeited", reason),
    };
  }

  if (totalAmount < cfg.minEligibleOrderAmount) {
    const reason = `Below ₹${cfg.minEligibleOrderAmount} min`;
    return {
      eligible: false,
      totalAmount,
      orderPoints: 0,
      lockState: "ineligible",
      lockReason: reason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, "ineligible", reason),
    };
  }

  const payStatus = String(booking.paymentStatus || "pending").trim().toLowerCase();
  const amountRecv = Number(booking.amountReceived) || 0;
  const realizedAmount =
    payStatus === "paid"
      ? Math.min(totalAmount, amountRecv > 0 ? amountRecv : totalAmount)
      : totalAmount;

  // Smooth linear points (configurable Rs. per point, capped at maxOrderPoints)
  const rawOrderPoints = Math.min(cfg.maxOrderPoints, Math.round(realizedAmount / cfg.rupeesPerPoint));

  // Hidden Net Margin Guardrail (aligned with PUT /api/bookings/:id/expenses)
  const expensesTotal = Number(booking.expenses?.totalExpenses || 0);
  const explicitTax = Number(booking.pricing?.tax || 0);
  const isWithoutGstMode = booking.expenses?.taxCalculationMode === "without_gst";
  const taxAmount = explicitTax > 0
    ? explicitTax
    : isWithoutGstMode
      ? Math.round(totalAmount - totalAmount / 1.18)
      : 0;
  const effectiveRevenue = Math.max(0, totalAmount - taxAmount);

  let orderPoints = rawOrderPoints;
  let marginAdjusted = false;
  let marginFlag = "pending_cost_log";
  let netProfit = null;
  let marginPercent = null;

  if (expensesTotal > 0) {
    netProfit = Math.round((effectiveRevenue - expensesTotal) * 100) / 100;
    marginPercent = effectiveRevenue > 0 ? Math.round(((netProfit / effectiveRevenue) * 100) * 10) / 10 : 0;

    if (netProfit <= 0 || marginPercent < cfg.minNetMarginPercent) {
      orderPoints = 0;
      marginAdjusted = true;
      marginFlag = "below_min_margin";
    } else {
      const maxAllowedByMargin = Math.floor(netProfit * cfg.netMarginCapRatio);
      if (maxAllowedByMargin < orderPoints) {
        orderPoints = maxAllowedByMargin;
        marginAdjusted = true;
        marginFlag = "margin_capped";
      } else {
        marginFlag = "healthy_margin";
      }
    }
  }

  // Optional anti-split remaining cap passed from batch evaluator
  const hitBatchCap = typeof options.remainingBatchCap === "number" && options.remainingBatchCap <= 0;
  if (typeof options.remainingBatchCap === "number") {
    orderPoints = Math.min(orderPoints, Math.max(0, options.remainingBatchCap));
  }

  // Lock-in check: Delivered + Paid + Expenses Entered (Admin Verified)
  const missingPayment = payStatus !== "paid";
  const missingDelivery = orderStatus !== "delivered";
  const missingCostLog = expensesTotal <= 0;
  const missingParts = [];
  if (missingPayment) missingParts.push("payment");
  if (missingDelivery) missingParts.push("delivery");
  if (missingCostLog) missingParts.push("verification");

  const isUnlocked = !missingPayment && !missingDelivery && !missingCostLog && orderPoints > 0;
  let lockState = "pending";
  let lockReason = "Unlocked";

  if (marginFlag === "below_min_margin") {
    lockState = "ineligible";
    lockReason = "Low margin";
  } else if (hitBatchCap && orderPoints <= 0) {
    lockState = "ineligible";
    lockReason = "Daily split cap reached";
  } else if (isUnlocked) {
    lockState = "unlocked";
    lockReason = "Unlocked";
  } else if (missingParts.length === 1) {
    lockReason = `Pending ${missingParts[0]}`;
  } else if (missingParts.length > 1) {
    // Prioritize surfacing Pending payment first if payment is still pending
    lockReason = missingPayment
      ? `Pending payment + ${missingParts.filter((p) => p !== "payment").join(" & ")}`
      : `Pending ${missingParts.join(" & ")}`;
  }

  if (orderPoints <= 0) {
    return {
      eligible: false,
      totalAmount,
      rawOrderPoints,
      orderPoints: 0,
      marginAdjusted,
      marginFlag,
      netProfit,
      marginPercent,
      lockState,
      lockReason,
      entries: buildZeroEntriesForBooking(booking, totalAmount, cfg, lockState, lockReason, marginAdjusted),
    };
  }

  // Build role breakdown according to 40% Lead & Conversion / 35% Dispatch / 25% Tracking
  const salesId = booking.salesAgent ? (booking.salesAgent._id || booking.salesAgent).toString() : null;
  const handlingId = booking.handlingAgent ? (booking.handlingAgent._id || booking.handlingAgent).toString() : null;

  const roleTargets = [];
  const leadPct = cfg.leadConversionPercent;
  const splitPct = Math.round((leadPct / 2) * 10) / 10;
  const leadWeight = leadPct / 100;
  const dispatchWeight = cfg.packingDispatchPercent / 100;
  const trackingWeight = cfg.trackingDeliveryPercent / 100;

  if (salesId && handlingId && salesId !== handlingId) {
    roleTargets.push({
      field: "salesAgent",
      role: `Lead Generation (${splitPct}%)`,
      agent: booking.salesAgent,
      weight: leadWeight / 2,
      isLeadSplit: true,
    });
    roleTargets.push({
      field: "handlingAgent",
      role: `Lead Conversion (${splitPct}%)`,
      agent: booking.handlingAgent,
      weight: leadWeight / 2,
      isLeadSplit: true,
    });
  } else if (salesId) {
    roleTargets.push({
      field: "salesAgent",
      role: `Lead Gen & Conversion (${leadPct}%)`,
      agent: booking.salesAgent,
      weight: leadWeight,
    });
  } else if (handlingId) {
    roleTargets.push({
      field: "handlingAgent",
      role: `Lead Gen & Conversion (${leadPct}%)`,
      agent: booking.handlingAgent,
      weight: leadWeight,
    });
  }

  if (booking.packagingAgent) {
    roleTargets.push({
      field: "packagingAgent",
      role: "Packing & Dispatch",
      agent: booking.packagingAgent,
      weight: dispatchWeight,
      forfeited: Boolean(booking.packingPenalty),
      forfeitReason: booking.packingPenaltyReason || "Packing / Weight penalty",
    });
  }

  if (booking.trackingAgent) {
    roleTargets.push({
      field: "trackingAgent",
      role: "Tracking & Delivery",
      agent: booking.trackingAgent,
      weight: trackingWeight,
    });
  }

  // Allocate exact integer points against fixed 1.00 total pool proportions
  // so unassigned roles do not inflate other roles' points above their milestone share
  const allocated = roleTargets.map((r) => Math.round(orderPoints * r.weight));

  // Ensure sum of active assigned roles never exceeds orderPoints while keeping
  // 20%/20% Lead Generation & Conversion splits strictly equal whenever possible
  let totalAllocated = allocated.reduce((a, b) => a + b, 0);
  while (totalAllocated > orderPoints && allocated.some((v) => v > 0)) {
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < allocated.length; i++) {
      if (allocated[i] <= 0) continue;
      const overshoot = allocated[i] - orderPoints * roleTargets[i].weight;
      // Prefer trimming non-split roles before touching an equal 20%/20% lead split pair
      const score = overshoot + (roleTargets[i].isLeadSplit ? -10 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    allocated[bestIdx] -= 1;
    totalAllocated -= 1;
  }

  const entries = [];
  roleTargets.forEach((target, idx) => {
    const rawPts = Math.max(0, allocated[idx]);
    const isForfeited = Boolean(target.forfeited);
    const pts = isForfeited ? 0 : rawPts;
    const staffId = target.agent._id || target.agent;

    entries.push({
      field: target.field,
      role: target.role,
      staffId,
      staffIdStr: staffId.toString(),
      staffName: target.agent.name || "Unknown",
      orderValue: totalAmount,
      incentiveEarned: pts,
      points: pts,
      forfeited: isForfeited,
      forfeitReason: isForfeited ? target.forfeitReason : "",
      lockState: isForfeited ? "forfeited" : lockState,
      lockReason: isForfeited ? target.forfeitReason : lockReason,
      marginAdjusted,
    });
  });

  return {
    eligible: true,
    totalAmount,
    rawOrderPoints,
    orderPoints,
    marginAdjusted,
    marginFlag,
    netProfit,
    marginPercent,
    lockState,
    lockReason,
    entries,
  };
}

/**
 * Evaluate a collection of bookings with same-day Anti-Split Batch Protection
 * (same senderPhone + receiverPhone/pincode on same calendar day share 500 pt max).
 */
function calculateBookingsIncentivesBatch(bookings, config = null, options = {}) {
  const cfg = normalizeIncentiveConfig(config);
  const excludePreCutoverLegacy = Boolean(options.excludePreCutoverLegacy);
  const batchRemainingCap = new Map();
  const sorted = [...(bookings || [])].sort(
    (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
  );

  const results = new Map();
  for (const booking of sorted) {
    const senderPhone = String(booking.senderDetails?.phone || "").replace(/\D/g, "").slice(-10);
    const receiverKey =
      String(booking.receiverDetails?.phone || "").replace(/\D/g, "").slice(-10) ||
      String(booking.receiverDetails?.pincode || "").trim();
    const dayKey = booking.createdAt
      ? new Date(booking.createdAt).toISOString().slice(0, 10)
      : "";

    let remainingCap = cfg.maxOrderPoints;
    let batchKey = null;
    if (senderPhone && receiverKey && dayKey && !isPreCutoverLegacyBooking(booking)) {
      batchKey = `${senderPhone}|${receiverKey}|${dayKey}`;
      if (batchRemainingCap.has(batchKey)) {
        remainingCap = batchRemainingCap.get(batchKey);
      }
    }

    const res = calculateBookingIncentives(booking, {
      remainingBatchCap: remainingCap,
      config: cfg,
      excludePreCutoverLegacy,
    });
    results.set((booking._id || booking.bookingId || Math.random()).toString(), res);

    if (batchKey && res.eligible && res.orderPoints > 0 && !res.isLegacyPreCutover) {
      batchRemainingCap.set(batchKey, Math.max(0, remainingCap - res.orderPoints));
    }
  }

  return results;
}

module.exports = {
  EP_POINTS_CUTOVER_DATE,
  DEFAULT_INCENTIVE_CONFIG,
  MIN_ELIGIBLE_ORDER_AMOUNT,
  RUPEES_PER_POINT,
  MAX_ORDER_POINTS,
  MIN_NET_MARGIN_PERCENT,
  NET_MARGIN_CAP_RATIO,
  WALLET_REDEEM_THRESHOLD,
  BONUS_DEFAULTS,
  normalizeIncentiveConfig,
  isPreCutoverLegacyBooking,
  isPartnerOrVendorOrder,
  isDirectSelfWebsiteOrder,
  calculateBookingIncentives,
  calculateBookingsIncentivesBatch,
};
