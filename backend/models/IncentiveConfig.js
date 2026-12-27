const mongoose = require("mongoose");

const incentiveConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "default",
      unique: true,
    },
    minEligibleOrderAmount: { type: Number, default: 300, min: 0 },
    rupeesPerPoint: { type: Number, default: 50, min: 5 }, // 50 = 1 EP pt per Rs. 50 (2%)
    maxOrderPoints: { type: Number, default: 500, min: 10 },
    minNetMarginPercent: { type: Number, default: 10, min: 0, max: 90 },
    netMarginCapPercent: { type: Number, default: 15, min: 1, max: 80 }, // 15 = 15% of net profit
    walletRedeemThreshold: { type: Number, default: 1000, min: 50 },
    leadConversionPercent: { type: Number, default: 40, min: 0, max: 100 },
    packingDispatchPercent: { type: Number, default: 35, min: 0, max: 100 },
    trackingDeliveryPercent: { type: Number, default: 25, min: 0, max: 100 },
    bonusReview: { type: Number, default: 25, min: 0 },
    bonusSla: { type: Number, default: 300, min: 0 },
    bonusPartner: { type: Number, default: 500, min: 0 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId },
    updatedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("IncentiveConfig", incentiveConfigSchema);
