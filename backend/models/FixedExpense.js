const mongoose = require("mongoose");

const fixedExpenseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Fixed expense title is required"],
      trim: true,
    },
    roomOrUnit: {
      type: String,
      trim: true,
      default: "",
    },
    category: {
      type: String,
      default: "Monthly Rent",
      trim: true,
    },
    monthlyAmount: {
      type: Number,
      required: [true, "Monthly amount is required"],
      min: [0, "Amount must be non-negative"],
    },
    dueDay: {
      type: Number,
      min: 1,
      max: 31,
      default: 5,
    },
    landlordOrVendor: {
      type: String,
      trim: true,
      default: "",
    },
    effectiveFromMonth: {
      type: String, // "YYYY-MM", optional start month
      trim: true,
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
    },
    createdByName: {
      type: String,
      default: "Admin",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("FixedExpense", fixedExpenseSchema);
