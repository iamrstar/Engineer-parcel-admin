const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/auth");
const Quotation = require("../models/Quotation");

function computeSummary(items = [], config = {}) {
  const itemsSubtotal = items.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  const packingCharge = parseFloat(config.packingCharge) || 0;
  const loadingCharge = parseFloat(config.loadingCharge) || 0;
  const unloadingCharge = parseFloat(config.unloadingCharge) || 0;
  const otherCharges = parseFloat(config.otherCharges) || 0;
  const insuranceGoodsVal = parseFloat(config.insuranceGoodsValue) || 0;
  const insuranceRate = parseFloat(config.insurancePercent) || 0;
  const insuranceCharge =
    insuranceGoodsVal > 0 && insuranceRate > 0
      ? Math.round(insuranceGoodsVal * (insuranceRate / 100) * 100) / 100
      : 0;
  const discountAmount = parseFloat(config.discountAmount) || 0;

  const netTaxable = Math.max(
    0,
    itemsSubtotal +
      packingCharge +
      loadingCharge +
      unloadingCharge +
      otherCharges +
      insuranceCharge -
      discountAmount
  );
  const gstRate = parseFloat(config.gstRate) || 0;
  const gstAmount = gstRate > 0 ? Math.round(netTaxable * (gstRate / 100) * 100) / 100 : 0;
  const grandTotal = Math.round((netTaxable + gstAmount) * 100) / 100;
  const totalArticlesCount = items.reduce((sum, item) => sum + (parseFloat(item.qty) || 0), 0);

  return {
    itemsSubtotal: Math.round(itemsSubtotal * 100) / 100,
    insuranceCharge,
    netTaxable: Math.round(netTaxable * 100) / 100,
    gstAmount,
    grandTotal,
    totalArticlesCount,
  };
}

// List all saved quotations
router.get("/", authMiddleware, async (req, res) => {
  try {
    const { search = "", status = "all" } = req.query;
    const query = {};

    if (status && status !== "all") {
      query.status = status;
    }

    if (String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [
        { quotationNumber: rx },
        { title: rx },
        { lookupBookingId: rx },
        { "customer.name": rx },
        { "customer.phone": rx },
        { "customer.originCity": rx },
        { "customer.destinationCity": rx },
      ];
    }

    const quotations = await Quotation.find(query)
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ success: true, quotations });
  } catch (err) {
    console.error("List quotations error:", err);
    res.status(500).json({ success: false, message: "Failed to load saved quotations" });
  }
});

// Get single quotation by ID
router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const quotation = await Quotation.findById(req.params.id).lean();
    if (!quotation) {
      return res.status(404).json({ success: false, message: "Quotation not found" });
    }
    res.json({ success: true, quotation });
  } catch (err) {
    console.error("Get quotation error:", err);
    res.status(500).json({ success: false, message: "Failed to load quotation" });
  }
});

// Create a new saved quotation (multiple saved quotations allowed)
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { customer = {}, config = {}, items = [], status = "Draft", lookupBookingId = "", title = "" } = req.body;

    const quoteNo = String(config.quotationNumber || req.body.quotationNumber || "").trim();
    if (!quoteNo) {
      return res.status(400).json({ success: false, message: "Quotation number is required" });
    }

    const actorName = req.user?.name || req.user?.username || req.admin?.username || "Admin";
    const summary = computeSummary(Array.isArray(items) ? items : [], config);
    const derivedTitle =
      String(title || "").trim() ||
      `${customer.name || "Valued Client"}${customer.moveScope ? ` • ${customer.moveScope}` : ""}`;

    const quotation = await Quotation.create({
      quotationNumber: quoteNo,
      title: derivedTitle,
      status: ["Draft", "Sent", "Approved", "Converted", "Archived"].includes(status) ? status : "Draft",
      lookupBookingId: String(lookupBookingId || "").trim(),
      customer,
      config: { ...config, quotationNumber: quoteNo },
      items: Array.isArray(items) ? items : [],
      summary,
      createdBy: req.admin?._id || req.user?._id || null,
      createdByName: actorName,
      updatedByName: actorName,
    });

    res.status(201).json({
      success: true,
      message: `Saved quotation ${quotation.quotationNumber}!`,
      quotation,
    });
  } catch (err) {
    console.error("Create quotation error:", err);
    res.status(500).json({ success: false, message: err.message || "Failed to save quotation" });
  }
});

// Update existing saved quotation (full save or status update)
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const existing = await Quotation.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Saved quotation not found" });
    }

    const { customer, config, items, status, lookupBookingId, title } = req.body;
    const actorName = req.user?.name || req.user?.username || req.admin?.username || "Admin";

    if (customer !== undefined) existing.customer = customer;
    if (config !== undefined) {
      const quoteNo = String(config.quotationNumber || existing.quotationNumber || "").trim();
      existing.config = { ...config, quotationNumber: quoteNo };
      if (quoteNo) existing.quotationNumber = quoteNo;
    }
    if (Array.isArray(items)) existing.items = items;
    if (lookupBookingId !== undefined) existing.lookupBookingId = String(lookupBookingId || "").trim();
    if (status && ["Draft", "Sent", "Approved", "Converted", "Archived"].includes(status)) {
      existing.status = status;
    }
    if (title !== undefined) {
      existing.title =
        String(title || "").trim() ||
        `${existing.customer?.name || "Valued Client"}${existing.customer?.moveScope ? ` • ${existing.customer.moveScope}` : ""}`;
    } else if (customer !== undefined) {
      existing.title = `${existing.customer?.name || "Valued Client"}${existing.customer?.moveScope ? ` • ${existing.customer.moveScope}` : ""}`;
    }

    existing.summary = computeSummary(existing.items, existing.config);
    existing.updatedByName = actorName;

    await existing.save();

    res.json({
      success: true,
      message: `Updated quotation ${existing.quotationNumber}!`,
      quotation: existing,
    });
  } catch (err) {
    console.error("Update quotation error:", err);
    res.status(500).json({ success: false, message: err.message || "Failed to update quotation" });
  }
});

// Delete a saved quotation
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const deleted = await Quotation.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Quotation not found" });
    }
    res.json({ success: true, message: `Deleted quotation ${deleted.quotationNumber}` });
  } catch (err) {
    console.error("Delete quotation error:", err);
    res.status(500).json({ success: false, message: "Failed to delete quotation" });
  }
});

module.exports = router;
