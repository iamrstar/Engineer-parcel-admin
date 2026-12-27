const mongoose = require("mongoose");

const riderFuelLogSchema = new mongoose.Schema(
  {
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    riderName: {
      type: String,
      required: true,
      trim: true,
    },
    vehicleType: {
      type: String,
      enum: ["", "two_wheeler", "four_wheeler"],
      default: "",
    },
    ratePerKm: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    entryMode: {
      type: String,
      enum: ["odometer", "manual"],
      default: "odometer",
    },
    startKm: {
      type: Number,
      default: null,
      min: 0,
    },
    endKm: {
      type: Number,
      default: null,
      min: 0,
    },
    distanceKm: {
      type: Number,
      default: 0,
      min: 0,
    },
    fuelAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    bookingIds: {
      type: String,
      default: "",
      trim: true,
    },
    routeOrNotes: {
      type: String,
      default: "",
      trim: true,
    },
    odometerPhoto: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["started", "pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    rejectionReason: {
      type: String,
      default: "",
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    reviewedByName: {
      type: String,
      default: "",
    },
    reviewedAt: {
      type: Date,
    },
    submittedById: {
      type: mongoose.Schema.Types.ObjectId,
    },
    submittedByName: {
      type: String,
      default: "",
    },
    submittedByRole: {
      type: String,
      default: "",
    },
    officeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Office",
      default: null,
    },
  },
  { timestamps: true }
);

riderFuelLogSchema.index({ riderId: 1, date: -1 });

module.exports = mongoose.model("RiderFuelLog", riderFuelLogSchema);
