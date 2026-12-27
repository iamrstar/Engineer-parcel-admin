const mongoose = require("mongoose");

const walletTransactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    userName: { type: String, default: "" },
    type: {
      type: String,
      enum: [
        "bonus_review",
        "bonus_sla",
        "bonus_partner",
        "bonus_manual",
        "penalty_deduction",
      ],
      required: true,
    },
    points: {
      type: Number,
      required: true, // Positive for bonuses, negative for penalty deductions
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    bookingId: { type: String, default: "", trim: true },
    partnerId: { type: String, default: "", trim: true },
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: ["approved", "pending", "cancelled"],
      default: "approved",
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

walletTransactionSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
