const mongoose = require("mongoose");

const walletRedemptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    userName: { type: String, default: "" },
    userPhone: { type: String, default: "" },
    userRole: { type: String, default: "" },
    pointsRequested: {
      type: Number,
      required: true,
      min: 1000,
    },
    rupeeValue: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "paid", "rejected"],
      default: "pending",
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ["Salary Add-on", "Payroll", "UPI", "Bank Transfer", "Cash", ""],
      default: "",
    },
    payoutDetails: { type: String, default: "" },
    paymentReference: { type: String, default: "" },
    salarySlipId: { type: mongoose.Schema.Types.ObjectId, ref: "SalarySlip", default: null },
    salarySlipNumber: { type: String, default: "" },
    staffNote: { type: String, default: "" },
    adminNote: { type: String, default: "" },
    processedBy: { type: mongoose.Schema.Types.ObjectId },
    processedByName: { type: String, default: "" },
    processedAt: { type: Date },
  },
  { timestamps: true }
);

walletRedemptionSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("WalletRedemption", walletRedemptionSchema);
