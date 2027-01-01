const mongoose = require("mongoose");

const quotationItemSchema = new mongoose.Schema(
  {
    id: { type: String, default: "" },
    name: { type: String, trim: true, default: "" },
    category: { type: String, trim: true, default: "General" },
    qty: { type: Number, default: 1 },
    unit: { type: String, trim: true, default: "Nos" },
    rate: { type: Number, default: 0 },
    amount: { type: Number, default: 0 },
  },
  { _id: false }
);

const quotationSchema = new mongoose.Schema(
  {
    quotationNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["Draft", "Sent", "Approved", "Converted", "Archived"],
      default: "Draft",
      index: true,
    },
    lookupBookingId: {
      type: String,
      trim: true,
      default: "",
    },
    customer: {
      name: { type: String, trim: true, default: "" },
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, default: "" },
      originCity: { type: String, trim: true, default: "" },
      originAddress: { type: String, trim: true, default: "" },
      originFloor: { type: String, trim: true, default: "Ground" },
      originLift: { type: String, trim: true, default: "Yes" },
      destinationCity: { type: String, trim: true, default: "" },
      destinationAddress: { type: String, trim: true, default: "" },
      destinationFloor: { type: String, trim: true, default: "1st Floor" },
      destinationLift: { type: String, trim: true, default: "Yes" },
      moveScope: { type: String, trim: true, default: "" },
    },
    config: {
      quotationNumber: { type: String, trim: true, default: "" },
      quoteDate: { type: String, default: "" },
      validUntil: { type: String, default: "" },
      moveDate: { type: String, default: "" },
      serviceType: { type: String, trim: true, default: "House Shifting (Packers & Movers)" },
      companyKey: { type: String, trim: true, default: "SRQ" },
      gstRate: { type: Number, default: 18 },
      discountAmount: { type: Number, default: 0 },
      packingCharge: { type: Number, default: 0 },
      loadingCharge: { type: Number, default: 0 },
      unloadingCharge: { type: Number, default: 0 },
      insurancePercent: { type: Number, default: 0 },
      insuranceGoodsValue: { type: Number, default: 0 },
      otherCharges: { type: Number, default: 0 },
      includeStamp: { type: Boolean, default: true },
      terms: { type: String, default: "" },
    },
    items: {
      type: [quotationItemSchema],
      default: [],
    },
    summary: {
      itemsSubtotal: { type: Number, default: 0 },
      insuranceCharge: { type: Number, default: 0 },
      netTaxable: { type: Number, default: 0 },
      gstAmount: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
      totalArticlesCount: { type: Number, default: 0 },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    createdByName: {
      type: String,
      trim: true,
      default: "",
    },
    updatedByName: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

quotationSchema.index({ createdAt: -1 });
quotationSchema.index({ "customer.name": 1, "customer.phone": 1 });

module.exports = mongoose.model("Quotation", quotationSchema);
