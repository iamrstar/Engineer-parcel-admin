const mongoose = require("mongoose");

const pettyCashEntrySchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    staffName: {
      type: String,
      trim: true,
      default: "",
    },
    type: {
      type: String,
      enum: ["cash_received", "expense_deduction", "settled_to_company", "admin_adjustment"],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ["in", "out"],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, "Amount must be greater than 0"],
    },
    sourceType: {
      type: String,
      trim: true,
      default: "COD", // e.g., COD, Customer Cash, Admin Float, Expense Deduction, Collected by Company, Other
    },
    receivedFrom: {
      type: String,
      trim: true,
      default: "",
    },
    bookingId: {
      type: String,
      trim: true,
      default: "",
    },
    expenseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Expense",
      default: null,
    },
    date: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    recordedByName: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

pettyCashEntrySchema.index({ staffId: 1, date: -1 });

module.exports = mongoose.model("PettyCashEntry", pettyCashEntrySchema);
