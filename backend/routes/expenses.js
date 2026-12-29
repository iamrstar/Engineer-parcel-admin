const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const mongoose = require("mongoose");
const Expense = require("../models/Expense");
const FixedExpense = require("../models/FixedExpense");
const Booking = require("../models/Booking");
const User = require("../models/User");
const SalarySlip = require("../models/SalarySlip");
const WalletRedemption = require("../models/WalletRedemption");
const RiderFuelLog = require("../models/RiderFuelLog");
const PettyCashEntry = require("../models/PettyCashEntry");
const authMiddleware = require("../middleware/auth");

const classifySlipEarnings = (earnings = []) => {
  let orderIncentive = 0;
  let fuelAllowance = 0;
  (earnings || []).forEach((item) => {
    const n = String(item.name || "").toLowerCase();
    const amt = Number(item.amount) || 0;
    if (n.includes("fuel")) {
      fuelAllowance += amt;
    } else if (n.includes("incentive")) {
      orderIncentive += amt;
    }
  });
  return { orderIncentive, fuelAllowance };
};
const adminAuth = require("../middleware/adminAuth");

// Ensure upload directory exists for receipts
const uploadDir = path.join(__dirname, "../uploads/expenses");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage configuration
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "receipt-" + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

/**
 * @route   GET /api/expenses/categories
 * @desc    Get predefined expense categories
 */
router.get("/categories", authMiddleware, (req, res) => {
  res.json({ success: true, categories: Expense.expenseCategories });
});

/**
 * @route   GET /api/expenses/pnl-analytics
 * @desc    Calculate comprehensive Profit & Loss (P&L) and Actual Net Profit
 */
router.get("/pnl-analytics", authMiddleware, async (req, res) => {
  try {
    const { startDate, endDate, officeId } = req.query;

    // Build Date Filter
    let dateQuery = {};
    let start, end;

    if (startDate || endDate) {
      start = startDate ? new Date(startDate) : new Date("2020-01-01");
      start.setHours(0, 0, 0, 0);

      end = endDate ? new Date(endDate) : new Date();
      end.setHours(23, 59, 59, 999);

      dateQuery = { $gte: start, $lte: end };
    }

    // 1. Build Booking Match Filter (Exclude cancelled)
    const bookingMatch = {
      status: { $not: /^\s*cancelled\s*$/i }
    };
    if (startDate || endDate) {
      bookingMatch.createdAt = dateQuery;
    }
    if (officeId && officeId !== "all") {
      bookingMatch.officeId = new mongoose.Types.ObjectId(officeId);
    } else if (req.admin && req.admin.officeId) {
      bookingMatch.officeId = req.admin.officeId;
    }

    // 2. Build Expense Match Filter (exclude pending/rejected staff claims from P&L)
    const expenseMatch = {
      approvalStatus: { $nin: ["pending", "rejected"] }
    };
    if (startDate || endDate) {
      expenseMatch.date = dateQuery;
    }
    if (officeId && officeId !== "all") {
      expenseMatch.officeId = new mongoose.Types.ObjectId(officeId);
    } else if (req.admin && req.admin.officeId) {
      expenseMatch.officeId = req.admin.officeId;
    }

    // Run parallel aggregations
    const [bookingStatsResult, expenseStatsResult, categoryBreakdown, timeSeriesBookings, timeSeriesExpenses] = await Promise.all([
      // A. Booking Revenue & Direct Shipment Costs
      Booking.aggregate([
        { $match: bookingMatch },
        {
          $group: {
            _id: null,
            totalBookings: { $sum: 1 },
            grossRevenue: {
              $sum: {
                $ifNull: [
                  "$pricing.totalAmount",
                  { $ifNull: ["$totalAmount", 0] }
                ]
              }
            },
            cashCollected: {
              $sum: { $ifNull: ["$amountReceived", 0] }
            },
            courierCost: {
              $sum: { $ifNull: ["$expenses.courierCost", 0] }
            },
            packagingCost: {
              $sum: { $ifNull: ["$expenses.packagingCost", 0] }
            },
            riderCost: {
              $sum: { $ifNull: ["$expenses.riderCost", 0] }
            },
            labourCost: {
              $sum: { $ifNull: ["$expenses.labourCost", 0] }
            },
            commissionAmount: {
              $sum: { $ifNull: ["$expenses.commissionAmount", 0] }
            },
            otherCost: {
              $sum: { $ifNull: ["$expenses.otherCost", 0] }
            },
            totalDirectCosts: {
              $sum: {
                $add: [
                  { $ifNull: ["$expenses.courierCost", 0] },
                  { $ifNull: ["$expenses.packagingCost", 0] },
                  { $ifNull: ["$expenses.riderCost", 0] },
                  { $ifNull: ["$expenses.labourCost", 0] },
                  { $ifNull: ["$expenses.commissionAmount", 0] },
                  { $ifNull: ["$expenses.otherCost", 0] }
                ]
              }
            }
          }
        }
      ]),

      // B. Overall Operational Expenses
      Expense.aggregate([
        { $match: expenseMatch },
        {
          $group: {
            _id: null,
            totalOperatingExpenses: { $sum: "$amount" },
            paidOperatingExpenses: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$amount", 0]
              }
            },
            pendingOperatingExpenses: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "Pending"] }, "$amount", 0]
              }
            },
            expenseCount: { $sum: 1 }
          }
        }
      ]),

      // C. Expense Breakdown by Category
      Expense.aggregate([
        { $match: expenseMatch },
        {
          $group: {
            _id: "$category",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 }
          }
        },
        { $sort: { totalAmount: -1 } }
      ]),

      // D. Booking Daily Trends
      Booking.aggregate([
        { $match: bookingMatch },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            revenue: {
              $sum: {
                $ifNull: ["$pricing.totalAmount", { $ifNull: ["$totalAmount", 0] }]
              }
            },
            collected: { $sum: { $ifNull: ["$amountReceived", 0] } },
            directCosts: {
              $sum: {
                $add: [
                  { $ifNull: ["$expenses.courierCost", 0] },
                  { $ifNull: ["$expenses.packagingCost", 0] },
                  { $ifNull: ["$expenses.riderCost", 0] },
                  { $ifNull: ["$expenses.labourCost", 0] },
                  { $ifNull: ["$expenses.commissionAmount", 0] },
                  { $ifNull: ["$expenses.otherCost", 0] }
                ]
              }
            },
            orders: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]),

      // E. Expense Daily Trends
      Expense.aggregate([
        { $match: expenseMatch },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
            operatingExpenses: { $sum: "$amount" },
            expenseCount: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ])
    ]);

    const bStats = bookingStatsResult[0] || {
      totalBookings: 0,
      grossRevenue: 0,
      cashCollected: 0,
      courierCost: 0,
      packagingCost: 0,
      riderCost: 0,
      labourCost: 0,
      commissionAmount: 0,
      otherCost: 0,
      totalDirectCosts: 0
    };

    const eStats = expenseStatsResult[0] || {
      totalOperatingExpenses: 0,
      paidOperatingExpenses: 0,
      pendingOperatingExpenses: 0,
      expenseCount: 0
    };

    // Calculate core P&L figures
    const grossRevenue = Math.round(bStats.grossRevenue);
    const cashCollected = Math.round(bStats.cashCollected);
    const totalDirectCosts = Math.round(bStats.totalDirectCosts);
    const totalOperatingExpenses = Math.round(eStats.totalOperatingExpenses);
    const totalAllExpenses = totalDirectCosts + totalOperatingExpenses;

    const grossProfit = grossRevenue - totalDirectCosts;
    const grossMarginPercent = grossRevenue > 0 ? Number(((grossProfit / grossRevenue) * 100).toFixed(2)) : 0;

    const actualNetProfit = grossRevenue - totalAllExpenses;
    const netProfitMarginPercent = grossRevenue > 0 ? Number(((actualNetProfit / grossRevenue) * 100).toFixed(2)) : 0;

    const cashRealizedNetProfit = cashCollected - totalAllExpenses;

    // Merge time series for chart display
    const trendMap = {};
    timeSeriesBookings.forEach(item => {
      trendMap[item._id] = {
        date: item._id,
        revenue: Math.round(item.revenue || 0),
        collected: Math.round(item.collected || 0),
        directCosts: Math.round(item.directCosts || 0),
        operatingExpenses: 0,
        totalExpenses: Math.round(item.directCosts || 0),
        netProfit: Math.round((item.revenue || 0) - (item.directCosts || 0)),
        orders: item.orders || 0
      };
    });

    timeSeriesExpenses.forEach(item => {
      if (!trendMap[item._id]) {
        trendMap[item._id] = {
          date: item._id,
          revenue: 0,
          collected: 0,
          directCosts: 0,
          operatingExpenses: Math.round(item.operatingExpenses || 0),
          totalExpenses: Math.round(item.operatingExpenses || 0),
          netProfit: -Math.round(item.operatingExpenses || 0),
          orders: 0
        };
      } else {
        trendMap[item._id].operatingExpenses = Math.round(item.operatingExpenses || 0);
        trendMap[item._id].totalExpenses += Math.round(item.operatingExpenses || 0);
        trendMap[item._id].netProfit -= Math.round(item.operatingExpenses || 0);
      }
    });

    const timeSeries = Object.values(trendMap).sort((a, b) => a.date.localeCompare(b.date));

    // Combine category breakdown including direct shipment costs for comprehensive donut chart
    const fullCategoryBreakdown = [...categoryBreakdown.map(c => ({
      name: c._id,
      amount: Math.round(c.totalAmount),
      count: c.count,
      isDirectShipment: false
    }))];

    if (bStats.courierCost > 0) {
      fullCategoryBreakdown.push({
        name: "Shipment Courier Freight",
        amount: Math.round(bStats.courierCost),
        count: bStats.totalBookings,
        isDirectShipment: true
      });
    }
    if (bStats.packagingCost > 0) {
      fullCategoryBreakdown.push({
        name: "Shipment Packaging",
        amount: Math.round(bStats.packagingCost),
        count: bStats.totalBookings,
        isDirectShipment: true
      });
    }
    if (bStats.riderCost > 0) {
      fullCategoryBreakdown.push({
        name: "Rider Payouts / Fuel",
        amount: Math.round(bStats.riderCost),
        count: bStats.totalBookings,
        isDirectShipment: true
      });
    }
    if (bStats.labourCost > 0) {
      fullCategoryBreakdown.push({
        name: "Labour Costs (Shifting/Handling)",
        amount: Math.round(bStats.labourCost),
        count: bStats.totalBookings,
        isDirectShipment: true
      });
    }
    if (bStats.commissionAmount > 0) {
      fullCategoryBreakdown.push({
        name: "Commissions / Referral Payouts",
        amount: Math.round(bStats.commissionAmount),
        count: bStats.totalBookings,
        isDirectShipment: true
      });
    }

    fullCategoryBreakdown.sort((a, b) => b.amount - a.amount);

    res.json({
      success: true,
      summary: {
        grossRevenue,
        cashCollected,
        pendingCollection: Math.max(0, grossRevenue - cashCollected),
        totalBookings: bStats.totalBookings,
        
        // Direct Costs
        directCosts: {
          courierCost: Math.round(bStats.courierCost),
          packagingCost: Math.round(bStats.packagingCost),
          riderCost: Math.round(bStats.riderCost),
          labourCost: Math.round(bStats.labourCost || 0),
          commissionAmount: Math.round(bStats.commissionAmount || 0),
          otherCost: Math.round(bStats.otherCost),
          total: totalDirectCosts
        },

        grossProfit,
        grossMarginPercent,

        // Operational Expenses
        operatingExpenses: {
          total: totalOperatingExpenses,
          paid: Math.round(eStats.paidOperatingExpenses),
          pending: Math.round(eStats.pendingOperatingExpenses),
          count: eStats.expenseCount
        },

        // Bottom Line
        totalAllExpenses,
        actualNetProfit,
        netProfitMarginPercent,
        cashRealizedNetProfit
      },
      categoryBreakdown: fullCategoryBreakdown,
      timeSeries
    });
  } catch (error) {
    console.error("Error in P&L analytics:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to calculate P&L analytics" });
  }
});

/**
 * @route   GET /api/expenses
 * @desc    Get paginated expenses with filters
 */
router.get("/", authMiddleware, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = "",
      category = "all",
      paymentMode = "all",
      paymentStatus = "all",
      startDate,
      endDate,
      officeId
    } = req.query;

    const query = {
      approvalStatus: { $nin: ["pending", "rejected"] }
    };

    if (category && category !== "all") {
      query.category = category;
    }

    if (paymentMode && paymentMode !== "all") {
      query.paymentMode = paymentMode;
    }

    if (paymentStatus && paymentStatus !== "all") {
      query.paymentStatus = paymentStatus;
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        query.date.$gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }

    if (officeId && officeId !== "all") {
      query.officeId = officeId;
    } else if (req.admin && req.admin.officeId) {
      query.officeId = req.admin.officeId;
    }

    if (search) {
      const regex = new RegExp(search, "i");
      query.$or = [
        { title: regex },
        { paidTo: regex },
        { notes: regex },
        { expenseId: regex }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [expenses, totalCount, totalAmountAgg] = await Promise.all([
      Expense.find(query)
        .populate("officeId", "name")
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Expense.countDocuments(query),
      Expense.aggregate([
        { $match: query },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ])
    ]);

    const totalAmount = totalAmountAgg.length > 0 ? totalAmountAgg[0].total : 0;

    res.json({
      success: true,
      expenses,
      pagination: {
        total: totalCount,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(totalCount / parseInt(limit))
      },
      filteredTotalAmount: Math.round(totalAmount)
    });
  } catch (error) {
    console.error("Error fetching expenses:", error);
    res.status(500).json({ success: false, message: "Server error fetching expenses" });
  }
});

/**
 * @route   POST /api/expenses
 * @desc    Create a new expense
 */
router.post("/", authMiddleware, upload.single("receipt"), async (req, res) => {
  try {
    const {
      title,
      category,
      amount,
      paymentMode,
      paymentStatus,
      date,
      paidTo,
      staffId,
      staffName,
      recipientType,
      roomOrUnit,
      officeId,
      notes
    } = req.body;

    if (!title || !category || amount === undefined) {
      return res.status(400).json({ success: false, message: "Title, category, and amount are required" });
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount < 0) {
      return res.status(400).json({ success: false, message: "Amount must be a valid positive number" });
    }

    const userName = req.admin ? req.admin.username : (req.user ? req.user.name : "Admin");
    const userId = req.admin ? req.admin._id : (req.user ? req.user._id : null);

    let resolvedStaffName = staffName ? String(staffName).trim() : "";
    if (staffId && !resolvedStaffName && mongoose.Types.ObjectId.isValid(staffId)) {
      const sDoc = await User.findById(staffId).select("name").lean();
      if (sDoc?.name) resolvedStaffName = sDoc.name;
    }

    const expense = new Expense({
      title: title.trim(),
      category,
      amount: numAmount,
      paymentMode: paymentMode || "UPI",
      paymentStatus: paymentStatus || "Paid",
      date: date ? new Date(date) : new Date(),
      paidTo: paidTo ? paidTo.trim() : resolvedStaffName,
      staffId: staffId && mongoose.Types.ObjectId.isValid(staffId) ? staffId : null,
      staffName: resolvedStaffName,
      recipientType: recipientType || (staffId ? "staff" : "other"),
      roomOrUnit: roomOrUnit ? String(roomOrUnit).trim() : "",
      source: "admin_entry",
      approvalStatus: "approved",
      reimbursementStatus: "not_applicable",
      officeId: officeId || (req.admin?.officeId || req.user?.officeId || null),
      receiptImage: req.file ? `/uploads/expenses/${req.file.filename}` : "",
      notes: notes ? notes.trim() : "",
      createdBy: userId,
      createdByName: userName
    });

    await expense.save();

    res.status(201).json({
      success: true,
      message: "Expense recorded successfully",
      expense
    });
  } catch (error) {
    console.error("Error creating expense:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to create expense" });
  }
});

// ============================================================================
// EXPENSE TRACKER: MONTHLY REVENUE DILUTION, FIXED COSTS & DRILL-DOWN BREAKUPS
// ============================================================================

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FUEL_TRAVEL_CATEGORIES = new Set(["Rider & Fuel", "Travel Allowances", "Fuel & Conveyance"]);
const SALARY_CATEGORIES = new Set(["Salaries & Staff", "Salaries & Incentives"]);
const RENT_CATEGORIES = new Set(["Monthly Rent", "Office Rent & Utilities"]);
const ELECTRICITY_CATEGORIES = new Set(["Electricity & Utilities"]);
const INCENTIVE_CATEGORIES = new Set(["Incentives"]);

function getUserMonthlyBaseSalary(u) {
  const s = u?.salaryDetails || {};
  return (
    (Number(s.basicSalary) || 0) +
    (Number(s.hra) || 0) +
    (Number(s.conveyanceAllowance) || 0) +
    (Number(s.specialAllowance) || 0) +
    (Number(s.medicalAllowance) || 0)
  );
}

function getMonthBoundsIst(ym) {
  const [yStr, mStr] = String(ym).split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, "0");
  const dd = String(lastDay).padStart(2, "0");
  return {
    start: new Date(`${y}-${mm}-01T00:00:00.000+05:30`),
    end: new Date(`${y}-${mm}-${dd}T23:59:59.999+05:30`),
  };
}

/**
 * @route   GET /api/expenses/tracker/monthly?month=YYYY-MM&year=YYYY
 * @desc    Full Month Revenue Dilution, Fixed Recurring, Auto-Salaries, Drill-Down Breakups & 12-Month Trend
 */
router.get("/tracker/monthly", adminAuth, async (req, res) => {
  try {
    const now = new Date();
    const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const selectedMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ""))
      ? String(req.query.month)
      : defaultYm;
    const selectedYear = /^\d{4}$/.test(String(req.query.year || ""))
      ? Number(req.query.year)
      : Number(selectedMonth.split("-")[0]);

    const { start: mStart, end: mEnd } = getMonthBoundsIst(selectedMonth);
    const yStart = new Date(`${selectedYear}-01-01T00:00:00.000+05:30`);
    const yEnd = new Date(`${selectedYear}-12-31T23:59:59.999+05:30`);

    const [
      monthBookings,
      monthExpenses,
      monthSlips,
      monthWalletRedemptions,
      activeStaff,
      fixedExpenses,
      yearBookings,
      yearExpenses,
      yearSlips,
      yearRedemptions,
      monthFuelLogs,
      yearFuelLogs,
    ] = await Promise.all([
      Booking.find({
        createdAt: { $gte: mStart, $lte: mEnd },
        status: { $not: /^\s*cancelled\s*$/i },
      })
        .select("bookingId createdAt pricing totalAmount amountReceived expenses")
        .lean(),
      Expense.find({
        date: { $gte: mStart, $lte: mEnd },
        approvalStatus: { $nin: ["pending", "rejected"] },
      })
        .populate("staffId", "name role designation")
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      SalarySlip.find({ month: selectedMonth }).lean(),
      WalletRedemption.find({
        status: { $in: ["paid", "approved"] },
        createdAt: { $gte: mStart, $lte: mEnd },
      }).lean(),
      User.find({ isActive: true })
        .select("name username role designation salaryDetails")
        .lean(),
      FixedExpense.find().sort({ createdAt: 1 }).lean(),
      Booking.aggregate([
        {
          $match: {
            createdAt: { $gte: yStart, $lte: yEnd },
            status: { $not: /^\s*cancelled\s*$/i },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m",
                date: "$createdAt",
                timezone: "+05:30",
              },
            },
            revenue: {
              $sum: { $ifNull: ["$pricing.totalAmount", { $ifNull: ["$totalAmount", 0] }] },
            },
            directCosts: {
              $sum: {
                $add: [
                  { $ifNull: ["$expenses.courierCost", 0] },
                  { $ifNull: ["$expenses.packagingCost", 0] },
                  { $ifNull: ["$expenses.riderCost", 0] },
                  { $ifNull: ["$expenses.labourCost", 0] },
                  { $ifNull: ["$expenses.commissionAmount", 0] },
                  { $ifNull: ["$expenses.otherCost", 0] },
                ],
              },
            },
            orders: { $sum: 1 },
          },
        },
      ]),
      Expense.aggregate([
        {
          $match: {
            date: { $gte: yStart, $lte: yEnd },
            approvalStatus: { $nin: ["pending", "rejected"] },
          },
        },
        {
          $group: {
            _id: {
              ym: {
                $dateToString: {
                  format: "%Y-%m",
                  date: "$date",
                  timezone: "+05:30",
                },
              },
              category: "$category",
            },
            amount: { $sum: "$amount" },
          },
        },
      ]),
      SalarySlip.find({ month: { $regex: `^${selectedYear}-` } })
        .select("month grossEarnings earnings netPay")
        .lean(),
      WalletRedemption.aggregate([
        {
          $match: {
            status: { $in: ["paid", "approved"] },
            createdAt: { $gte: yStart, $lte: yEnd },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m",
                date: "$createdAt",
                timezone: "+05:30",
              },
            },
            amount: { $sum: { $ifNull: ["$rupeeValue", "$pointsRequested"] } },
          },
        },
      ]),
      RiderFuelLog.find({
        status: "approved",
        date: { $gte: mStart, $lte: mEnd },
      }).lean(),
      RiderFuelLog.aggregate([
        {
          $match: {
            status: "approved",
            date: { $gte: yStart, $lte: yEnd },
          },
        },
        {
          $group: {
            _id: {
              ym: {
                $dateToString: {
                  format: "%Y-%m",
                  date: "$date",
                  timezone: "+05:30",
                },
              },
              riderId: "$riderId",
            },
            amount: { $sum: "$fuelAmount" },
          },
        },
      ]),
    ]);

    // 1. Monthly Booking Revenue & Direct Costs
    let totalRevenue = 0;
    let cashCollected = 0;
    let directShipmentBreakdown = {
      courierCost: 0,
      packagingCost: 0,
      riderCost: 0,
      labourCost: 0,
      commissionAmount: 0,
      otherCost: 0,
      total: 0,
    };

    monthBookings.forEach((b) => {
      const rev = Number(b.pricing?.totalAmount ?? b.totalAmount ?? 0) || 0;
      totalRevenue += rev;
      cashCollected += Number(b.amountReceived || 0) || 0;
      const e = b.expenses || {};
      const c = Number(e.courierCost || 0);
      const p = Number(e.packagingCost || 0);
      const r = Number(e.riderCost || 0);
      const l = Number(e.labourCost || 0);
      const cm = Number(e.commissionAmount || 0);
      const o = Number(e.otherCost || 0);
      directShipmentBreakdown.courierCost += c;
      directShipmentBreakdown.packagingCost += p;
      directShipmentBreakdown.riderCost += r;
      directShipmentBreakdown.labourCost += l;
      directShipmentBreakdown.commissionAmount += cm;
      directShipmentBreakdown.otherCost += o;
      directShipmentBreakdown.total += c + p + r + l + cm + o;
    });

    // 2. Auto-fetched Salaries (SalarySlips for month + User Management structure fallback)
    const salaryBreakup = [];
    const slipByUserId = new Map();
    const incentiveLinesFromSlips = [];
    const fuelLinesFromSlips = [];
    const ridersWithFuelSlipThisMonth = new Set();

    monthSlips.forEach((slip) => {
      slipByUserId.set(String(slip.userId), slip);
      const { orderIncentive: slipIncentive, fuelAllowance: slipFuel } = classifySlipEarnings(slip.earnings);
      const salaryExclIncentive = Math.max(0, (Number(slip.grossEarnings) || 0) - slipIncentive - slipFuel);
      salaryBreakup.push({
        userId: slip.userId,
        name: slip.employeeName,
        designation: slip.designation || "Staff",
        source: "Generated Salary Slip",
        slipNumber: slip.slipNumber,
        salaryAmount: Math.round(salaryExclIncentive),
        incentiveIncluded: Math.round(slipIncentive + slipFuel),
        deductions: Math.round(Number(slip.totalDeductions) || 0),
        netPay: Math.round(Number(slip.netPay) || 0),
        status: slip.status,
      });

      if (slipIncentive > 0) {
        incentiveLinesFromSlips.push({
          personName: slip.employeeName,
          source: `Payroll (${slip.slipNumber})`,
          amount: Math.round(slipIncentive),
          date: slip.payDate || slip.createdAt,
        });
      }
      if (slipFuel > 0) {
        ridersWithFuelSlipThisMonth.add(String(slip.userId));
        fuelLinesFromSlips.push({
          personName: slip.employeeName,
          source: `Payroll Fuel (${slip.slipNumber})`,
          amount: Math.round(slipFuel),
          date: slip.payDate || slip.createdAt,
        });
      }
    });

    // Add active staff who don't have a generated slip yet from User Management salaryDetails
    activeStaff.forEach((u) => {
      if (slipByUserId.has(String(u._id))) return;
      const baseSal = getUserMonthlyBaseSalary(u);
      if (baseSal > 0) {
        salaryBreakup.push({
          userId: u._id,
          name: u.name || u.username,
          designation: u.designation || u.role,
          source: "User Management Structure",
          salaryAmount: Math.round(baseSal),
          incentiveIncluded: 0,
          deductions: 0,
          netPay: Math.round(baseSal),
          status: "Pending Slip",
        });
      }
    });

    // 3. Fixed Recurring Monthly Costs (Room Rents & Fixed Bills)
    const activeFixedForMonth = fixedExpenses.filter(
      (f) => f.isActive && (!f.effectiveFromMonth || f.effectiveFromMonth <= selectedMonth)
    );

    const rentBreakup = [];
    const fixedElectricityItems = [];
    const fixedOtherItems = [];

    activeFixedForMonth.forEach((fx) => {
      const amt = Math.round(Number(fx.monthlyAmount) || 0);
      if (RENT_CATEGORIES.has(fx.category) || String(fx.category).toLowerCase().includes("rent") || fx.roomOrUnit) {
        rentBreakup.push({
          id: fx._id,
          roomOrUnit: fx.roomOrUnit || fx.title,
          title: fx.title,
          landlordOrVendor: fx.landlordOrVendor || "Landlord",
          dueDay: fx.dueDay || 5,
          amount: amt,
          source: "Fixed Recurring",
        });
      } else if (ELECTRICITY_CATEGORIES.has(fx.category) || String(fx.category).toLowerCase().includes("electric")) {
        fixedElectricityItems.push({
          title: fx.title,
          paidTo: fx.landlordOrVendor || "Utility Provider",
          amount: amt,
          date: mStart,
          source: "Fixed Recurring",
        });
      } else {
        fixedOtherItems.push({
          title: fx.title,
          category: fx.category,
          paidTo: fx.landlordOrVendor || "",
          amount: amt,
          date: mStart,
          source: "Fixed Recurring",
        });
      }
    });

    // 4. Daily Expenses & Approved Staff Claims in Month
    const fuelByPersonMap = new Map();
    const incentivesByPersonMap = new Map();
    const electricityItems = [...fixedElectricityItems];
    const otherItems = [...fixedOtherItems];
    const manualSalaryItems = [];

    const addPersonItem = (map, keyName, recipientType, item) => {
      const cleanName = String(keyName || "Unassigned").trim() || "Unassigned";
      const mapKey = `${recipientType}:${cleanName.toLowerCase()}`;
      if (!map.has(mapKey)) {
        map.set(mapKey, {
          personName: cleanName,
          recipientType: recipientType || "other",
          totalAmount: 0,
          count: 0,
          items: [],
        });
      }
      const entry = map.get(mapKey);
      entry.totalAmount += item.amount;
      entry.count += 1;
      entry.items.push(item);
    };

    monthExpenses.forEach((exp) => {
      const amt = Math.round(Number(exp.amount) || 0);
      const personLabel =
        exp.staffName ||
        exp.staffId?.name ||
        exp.paidTo ||
        (exp.recipientType === "admin" ? `Admin (${exp.createdByName || "Admin"})` : exp.createdByName || "General");
      const rType = exp.recipientType || (exp.staffId ? "staff" : "other");

      if (SALARY_CATEGORIES.has(exp.category)) {
        manualSalaryItems.push({
          _id: exp._id,
          name: personLabel,
          designation: exp.title,
          source: "Manual Expense Entry",
          salaryAmount: amt,
          incentiveIncluded: 0,
          deductions: 0,
          netPay: amt,
          status: exp.paymentStatus,
          date: exp.date,
        });
      } else if (RENT_CATEGORIES.has(exp.category)) {
        rentBreakup.push({
          id: exp._id,
          roomOrUnit: exp.roomOrUnit || exp.title,
          title: exp.title,
          landlordOrVendor: exp.paidTo || "Landlord",
          amount: amt,
          date: exp.date,
          receiptImage: exp.receiptImage,
          notes: exp.notes || "",
          source: exp.source === "staff_claim" ? "Staff Claim" : "Daily Expense Entry",
        });
      } else if (FUEL_TRAVEL_CATEGORIES.has(exp.category)) {
        addPersonItem(fuelByPersonMap, personLabel, rType, {
          _id: exp._id,
          date: exp.date,
          title: exp.title,
          category: exp.category,
          amount: amt,
          source: exp.source === "staff_claim" ? "Staff Claim (Approved)" : "Daily Entry",
          receiptImage: exp.receiptImage,
          notes: exp.notes || "",
        });
      } else if (ELECTRICITY_CATEGORIES.has(exp.category)) {
        electricityItems.push({
          _id: exp._id,
          date: exp.date,
          title: exp.title,
          paidTo: personLabel,
          amount: amt,
          receiptImage: exp.receiptImage,
          notes: exp.notes || "",
          source: exp.source === "staff_claim" ? "Staff Claim" : "Daily Entry",
        });
      } else if (INCENTIVE_CATEGORIES.has(exp.category)) {
        addPersonItem(incentivesByPersonMap, personLabel, rType, {
          date: exp.date,
          title: exp.title,
          amount: amt,
          source: "Manual Expense Entry",
          receiptImage: exp.receiptImage,
          notes: exp.notes || "",
        });
      } else {
        otherItems.push({
          _id: exp._id,
          date: exp.date,
          title: exp.title,
          category: exp.category,
          paidTo: personLabel,
          amount: amt,
          receiptImage: exp.receiptImage,
          notes: exp.notes || "",
          source: exp.source === "staff_claim" ? "Staff Claim (Approved)" : "Daily Entry",
        });
      }
    });

    // Combine EP Wallet Redemptions + Payroll Incentives + Manual Incentive Entries
    monthWalletRedemptions.forEach((r) => {
      addPersonItem(incentivesByPersonMap, r.userName || "Staff", "staff", {
        date: r.processedAt || r.createdAt,
        title: `EP Wallet Redemption (${r.paymentMethod || "Payout"})`,
        amount: Math.round(Number(r.rupeeValue || r.pointsRequested) || 0),
        source: `EP Wallet (${r.status})`,
      });
    });
    incentiveLinesFromSlips.forEach((inc) => {
      addPersonItem(incentivesByPersonMap, inc.personName, "staff", {
        date: inc.date,
        title: inc.source,
        amount: inc.amount,
        source: "Payroll Allowance",
      });
    });
    fuelLinesFromSlips.forEach((fl) => {
      addPersonItem(fuelByPersonMap, fl.personName, "staff", {
        date: fl.date,
        title: fl.source,
        category: "Fuel & Conveyance",
        amount: fl.amount,
        source: "Payroll Fuel Allowance",
      });
    });
    (monthFuelLogs || []).forEach((log) => {
      if (ridersWithFuelSlipThisMonth.has(String(log.riderId))) return;
      addPersonItem(fuelByPersonMap, log.riderName || "Rider", "staff", {
        _id: log._id,
        date: log.date,
        title: `${log.startKm} → ${log.endKm} km (${log.distanceKm} km @ ₹${log.ratePerKm}/km)`,
        category: "Fuel & Conveyance",
        amount: Math.round(Number(log.fuelAmount) || 0),
        source: "Rider KM Tracker (Approved)",
        receiptImage: log.odometerPhoto || "",
        notes: log.routeOrNotes || log.bookingIds || "",
      });
    });

    const allSalaryRows = [...salaryBreakup, ...manualSalaryItems];
    const salariesTotal = allSalaryRows.reduce((s, r) => s + (r.salaryAmount || 0), 0);
    const rentTotal = rentBreakup.reduce((s, r) => s + (r.amount || 0), 0);
    const electricityTotal = electricityItems.reduce((s, r) => s + (r.amount || 0), 0);

    const fuelBreakup = Array.from(fuelByPersonMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);
    const fuelAndTravelTotal = fuelBreakup.reduce((s, r) => s + r.totalAmount, 0);

    const incentivesBreakup = Array.from(incentivesByPersonMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);
    const incentivesTotal = incentivesBreakup.reduce((s, r) => s + r.totalAmount, 0);

    const otherExpensesTotal = otherItems.reduce((s, r) => s + (r.amount || 0), 0);

    const totalFixedCosts = salariesTotal + rentTotal;
    const totalVariableExpenses = electricityTotal + fuelAndTravelTotal + incentivesTotal + otherExpensesTotal;
    const totalAllExpenses = Math.round(directShipmentBreakdown.total + totalFixedCosts + totalVariableExpenses);
    const roundedRevenue = Math.round(totalRevenue);
    const grossProfit = roundedRevenue - Math.round(directShipmentBreakdown.total);
    const netProfit = roundedRevenue - totalAllExpenses;
    const netMarginPercent = roundedRevenue > 0 ? Number(((netProfit / roundedRevenue) * 100).toFixed(2)) : 0;
    const grossMarginPercent = roundedRevenue > 0 ? Number(((grossProfit / roundedRevenue) * 100).toFixed(2)) : 0;

    // 5. Build 12-Month Comparison Table for Selected Year
    const yrBookMap = new Map(yearBookings.map((b) => [b._id, b]));
    const yrRedMap = new Map(yearRedemptions.map((r) => [r._id, r.amount || 0]));

    const yrExpByMonth = new Map();
    yearExpenses.forEach((e) => {
      const ym = e._id.ym;
      if (!yrExpByMonth.has(ym)) {
        yrExpByMonth.set(ym, { salaries: 0, rent: 0, electricity: 0, fuel: 0, incentives: 0, other: 0 });
      }
      const bucket = yrExpByMonth.get(ym);
      const amt = Math.round(e.amount || 0);
      if (SALARY_CATEGORIES.has(e._id.category)) bucket.salaries += amt;
      else if (RENT_CATEGORIES.has(e._id.category)) bucket.rent += amt;
      else if (ELECTRICITY_CATEGORIES.has(e._id.category)) bucket.electricity += amt;
      else if (FUEL_TRAVEL_CATEGORIES.has(e._id.category)) bucket.fuel += amt;
      else if (INCENTIVE_CATEGORIES.has(e._id.category)) bucket.incentives += amt;
      else bucket.other += amt;
    });

    const yrSlipsByMonth = new Map();
    const yrFuelSlipRidersByMonth = new Map();
    yearSlips.forEach((sl) => {
      const { orderIncentive: slipInc, fuelAllowance: slipFuel } = classifySlipEarnings(sl.earnings);
      const sal = Math.max(0, (Number(sl.grossEarnings) || 0) - slipInc - slipFuel);
      if (!yrSlipsByMonth.has(sl.month)) {
        yrSlipsByMonth.set(sl.month, { salary: 0, incentive: 0, fuel: 0 });
      }
      yrSlipsByMonth.get(sl.month).salary += Math.round(sal);
      yrSlipsByMonth.get(sl.month).incentive += Math.round(slipInc);
      yrSlipsByMonth.get(sl.month).fuel += Math.round(slipFuel);
      if (slipFuel > 0) {
        if (!yrFuelSlipRidersByMonth.has(sl.month)) yrFuelSlipRidersByMonth.set(sl.month, new Set());
        yrFuelSlipRidersByMonth.get(sl.month).add(String(sl.userId));
      }
    });

    const yrFuelLogsByMonth = new Map();
    (yearFuelLogs || []).forEach((row) => {
      const ym = row._id?.ym;
      const rId = String(row._id?.riderId || "");
      if (!ym) return;
      const coveredSet = yrFuelSlipRidersByMonth.get(ym);
      if (coveredSet && coveredSet.has(rId)) return;
      yrFuelLogsByMonth.set(ym, (yrFuelLogsByMonth.get(ym) || 0) + Math.round(Number(row.amount) || 0));
    });

    const fixedSalaryBaseline = activeStaff.reduce((sum, u) => sum + Math.round(getUserMonthlyBaseSalary(u)), 0);
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const monthlyTrend = [];
    for (let m = 1; m <= 12; m++) {
      const ym = `${selectedYear}-${String(m).padStart(2, "0")}`;
      const bk = yrBookMap.get(ym) || { revenue: 0, directCosts: 0, orders: 0 };
      const expB = yrExpByMonth.get(ym) || { salaries: 0, rent: 0, electricity: 0, fuel: 0, incentives: 0, other: 0 };
      const slB = yrSlipsByMonth.get(ym);

      const hasActivity =
        ym <= currentYm &&
        (bk.revenue > 0 || expB.salaries > 0 || expB.rent > 0 || expB.fuel > 0 || expB.electricity > 0 || expB.other > 0 || Boolean(slB));

      // Fixed recurring counts for active months or selectedMonth
      const fxRentForYm = activeFixedForMonth
        .filter((f) => (!f.effectiveFromMonth || f.effectiveFromMonth <= ym) && (RENT_CATEGORIES.has(f.category) || String(f.category).toLowerCase().includes("rent") || f.roomOrUnit))
        .reduce((s, f) => s + Math.round(Number(f.monthlyAmount) || 0), 0);
      const fxOtherForYm = activeFixedForMonth
        .filter((f) => (!f.effectiveFromMonth || f.effectiveFromMonth <= ym) && !(RENT_CATEGORIES.has(f.category) || String(f.category).toLowerCase().includes("rent") || f.roomOrUnit))
        .reduce((s, f) => s + Math.round(Number(f.monthlyAmount) || 0), 0);

      const mRev = Math.round(bk.revenue || 0);
      const mDirect = Math.round(bk.directCosts || 0);
      const mSalaries = (slB ? slB.salary : (hasActivity || ym === selectedMonth ? fixedSalaryBaseline : 0)) + expB.salaries;
      const mRent = (hasActivity || ym === selectedMonth ? fxRentForYm : 0) + expB.rent;
      const mFuel = expB.fuel + (slB ? slB.fuel : 0) + (yrFuelLogsByMonth.get(ym) || 0);
      const mIncentives = (slB ? slB.incentive : 0) + Math.round(yrRedMap.get(ym) || 0) + expB.incentives;
      const mVariable = expB.electricity + mFuel + mIncentives + expB.other + (hasActivity || ym === selectedMonth ? fxOtherForYm : 0);
      const mTotalExp = mDirect + mSalaries + mRent + mVariable;
      const mNetProfit = mRev - mTotalExp;
      const mNetMargin = mRev > 0 ? Number(((mNetProfit / mRev) * 100).toFixed(2)) : 0;

      monthlyTrend.push({
        month: ym,
        label: MONTH_LABELS[m - 1],
        orders: bk.orders || 0,
        revenue: mRev,
        directCosts: mDirect,
        salaries: mSalaries,
        rent: mRent,
        fixedCosts: mSalaries + mRent,
        electricity: expB.electricity,
        fuelAndTravel: mFuel,
        incentives: mIncentives,
        otherExpenses: expB.other + (hasActivity || ym === selectedMonth ? fxOtherForYm : 0),
        variableExpenses: mVariable,
        totalExpenses: mTotalExp,
        netProfit: mNetProfit,
        netMarginPercent: mNetMargin,
      });
    }

    res.json({
      success: true,
      selectedMonth,
      selectedYear,
      summary: {
        totalRevenue: roundedRevenue,
        cashCollected: Math.round(cashCollected),
        totalOrders: monthBookings.length,
        directShipmentCosts: Math.round(directShipmentBreakdown.total),
        directShipmentBreakdown: {
          courierCost: Math.round(directShipmentBreakdown.courierCost),
          packagingCost: Math.round(directShipmentBreakdown.packagingCost),
          riderCost: Math.round(directShipmentBreakdown.riderCost),
          labourCost: Math.round(directShipmentBreakdown.labourCost),
          commissionAmount: Math.round(directShipmentBreakdown.commissionAmount),
          otherCost: Math.round(directShipmentBreakdown.otherCost),
        },
        grossProfit,
        grossMarginPercent,
        salariesTotal,
        rentTotal,
        totalFixedCosts,
        electricityTotal,
        fuelAndTravelTotal,
        incentivesTotal,
        otherExpensesTotal,
        totalVariableExpenses,
        totalAllExpenses,
        netProfit,
        netMarginPercent,
      },
      breakups: {
        salaries: allSalaryRows,
        rent: rentBreakup,
        fuelAndTravel: fuelBreakup,
        incentives: incentivesBreakup,
        electricity: electricityItems,
        other: otherItems,
      },
      expensesList: monthExpenses,
      fixedExpenses,
      monthlyTrend,
    });
  } catch (error) {
    console.error("Expense tracker monthly error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to load monthly expense tracker" });
  }
});

// ============================================================================
// FIXED RECURRING EXPENSES (ROOM RENTS, LEASES, FIXED UTILITIES)
// ============================================================================

router.get("/fixed/list", adminAuth, async (req, res) => {
  try {
    const items = await FixedExpense.find().sort({ createdAt: 1 }).lean();
    res.json({ success: true, fixedExpenses: items });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to load fixed expenses" });
  }
});

router.post("/fixed", adminAuth, async (req, res) => {
  try {
    const { title, roomOrUnit, category, monthlyAmount, dueDay, landlordOrVendor, effectiveFromMonth, notes } = req.body;
    if (!title || monthlyAmount === undefined) {
      return res.status(400).json({ success: false, message: "Title and monthlyAmount are required" });
    }
    const item = await FixedExpense.create({
      title: String(title).trim(),
      roomOrUnit: String(roomOrUnit || "").trim(),
      category: String(category || "Monthly Rent").trim(),
      monthlyAmount: Math.max(0, Number(monthlyAmount) || 0),
      dueDay: Math.min(31, Math.max(1, Number(dueDay) || 5)),
      landlordOrVendor: String(landlordOrVendor || "").trim(),
      effectiveFromMonth: String(effectiveFromMonth || "").trim(),
      notes: String(notes || "").trim(),
      createdByName: req.admin?.username || req.user?.name || "Admin",
    });
    res.status(201).json({ success: true, message: "Fixed recurring expense added", fixedExpense: item });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || "Failed to create fixed expense" });
  }
});

router.put("/fixed/:id", adminAuth, async (req, res) => {
  try {
    const item = await FixedExpense.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!item) return res.status(404).json({ success: false, message: "Fixed expense not found" });
    res.json({ success: true, message: "Fixed expense updated", fixedExpense: item });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update fixed expense" });
  }
});

router.delete("/fixed/:id", adminAuth, async (req, res) => {
  try {
    const item = await FixedExpense.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "Fixed expense not found" });
    res.json({ success: true, message: "Fixed expense removed" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to delete fixed expense" });
  }
});

// ============================================================================
// STAFF COMPANY EXPENSE CLAIMS (WITH MANDATORY PROOF UPLOAD)
// ============================================================================

router.post("/staff-claim", authMiddleware, upload.single("receipt"), async (req, res) => {
  try {
    const { title, category, amount, date, notes, remarks, paymentMode, paidFromPettyCashRequested } = req.body;
    if (!title || !category || amount === undefined) {
      return res.status(400).json({ success: false, message: "Title, category, and amount are required" });
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: "Amount must be greater than 0" });
    }

    const staffId = req.user?._id || null;
    const staffName = req.user?.name || req.admin?.username || "Staff";
    const wantPettyCashCut = paidFromPettyCashRequested === true || paidFromPettyCashRequested === "true";

    const claim = new Expense({
      title: String(title).trim(),
      category,
      amount: numAmount,
      paymentMode: paymentMode || "Cash",
      paymentStatus: "Pending",
      date: date ? new Date(date) : new Date(),
      paidTo: staffName,
      staffId,
      staffName,
      recipientType: "staff",
      source: "staff_claim",
      approvalStatus: "pending",
      reimbursementStatus: "pending",
      paidFromPettyCashRequested: wantPettyCashCut,
      receiptImage: req.file ? `/uploads/expenses/${req.file.filename}` : "",
      notes: String(notes ?? remarks ?? "").trim(),
      officeId: req.user?.officeId || null,
      createdBy: staffId,
      createdByName: staffName,
    });

    await claim.save();

    const io = req.app.get("socketio");
    if (io) {
      io.emit("new_staff_expense_claim", {
        claimId: claim._id,
        expenseId: claim.expenseId,
        staffName,
        title: claim.title,
        category: claim.category,
        amount: claim.amount,
      });
    }

    res.status(201).json({
      success: true,
      message: req.file
        ? "Company expense claim submitted with proof for Admin approval!"
        : "Company expense claim submitted for Admin approval!",
      claim,
    });
  } catch (error) {
    console.error("Staff claim create error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to submit expense claim" });
  }
});

router.get("/staff-claim/my", authMiddleware, async (req, res) => {
  try {
    const uid = req.user?._id;
    const claims = await Expense.find({
      source: "staff_claim",
      $or: [{ staffId: uid }, { createdBy: uid }],
    })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, claims });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to load your expense claims" });
  }
});

router.get("/staff-claim/pending-count", authMiddleware, async (req, res) => {
  try {
    const count = await Expense.countDocuments({ source: "staff_claim", approvalStatus: "pending" });
    res.json({ count });
  } catch (error) {
    res.status(500).json({ count: 0 });
  }
});

router.get("/staff-claim/pending", adminAuth, async (req, res) => {
  try {
    const statusFilter = req.query.status || "all";
    const query = { source: "staff_claim" };
    if (statusFilter !== "all") {
      query.approvalStatus = statusFilter;
    }
    const claims = await Expense.find(query)
      .populate("staffId", "name role phone")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, claims });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to load staff expense claims" });
  }
});

router.put("/staff-claim/:id/review", adminAuth, async (req, res) => {
  try {
    const { action, reimbursementStatus, paymentMode, rejectionReason, proofRequestNote } = req.body;
    if (!["approve", "reject", "ask_proof"].includes(action)) {
      return res.status(400).json({ success: false, message: "Action must be 'approve', 'reject', or 'ask_proof'" });
    }

    const claim = await Expense.findById(req.params.id);
    if (!claim) return res.status(404).json({ success: false, message: "Expense claim not found" });

    const reviewerName = req.admin?.username || req.user?.name || "Admin";
    claim.reviewedByName = reviewerName;
    claim.reviewedAt = new Date();

    if (action === "ask_proof") {
      claim.proofRequested = true;
      claim.proofRequestNote = String(proofRequestNote || "Please upload receipt / bill proof").trim();
      claim.proofRequestedAt = new Date();
      claim.proofRequestedByName = reviewerName;

      await claim.save();

      const io = req.app.get("socketio");
      if (io) {
        io.emit("staff_expense_updated", {
          claimId: claim._id,
          staffId: claim.staffId,
          proofRequested: true,
        });
      }

      return res.json({
        success: true,
        message: `Bill proof requested from ${claim.staffName || "staff"}!`,
        claim,
      });
    }

    if (action === "approve") {
      claim.approvalStatus = "approved";
      claim.proofRequested = false;
      const reimb =
        reimbursementStatus === "cut_from_petty_cash"
          ? "cut_from_petty_cash"
          : reimbursementStatus === "paid"
            ? "paid"
            : "pending";
      claim.reimbursementStatus = reimb;
      claim.paymentStatus = reimb === "paid" || reimb === "cut_from_petty_cash" ? "Paid" : "Pending";
      if (paymentMode) claim.paymentMode = paymentMode;
      claim.rejectionReason = "";

      if (reimb === "cut_from_petty_cash" && !claim.pettyCashDeducted) {
        if (!claim.staffId) {
          return res.status(400).json({
            success: false,
            message: "Cannot cut from petty cash because no staff member is linked to this claim",
          });
        }
        const deductionEntry = await PettyCashEntry.create({
          staffId: claim.staffId,
          staffName: claim.staffName || "Staff",
          type: "expense_deduction",
          direction: "out",
          amount: Number(claim.amount) || 0,
          sourceType: "Expense Deduction",
          receivedFrom: `${claim.category}: ${claim.title}`,
          expenseId: claim._id,
          date: claim.date || new Date(),
          notes: claim.notes ? `Approved claim cut from petty cash (${claim.notes})` : "Approved claim cut from petty cash",
          recordedBy: req.admin?._id || req.user?._id || null,
          recordedByName: reviewerName,
        });
        claim.pettyCashDeducted = true;
        claim.pettyCashEntryId = deductionEntry._id;
      }
    } else {
      claim.approvalStatus = "rejected";
      claim.proofRequested = false;
      claim.reimbursementStatus = "not_applicable";
      claim.rejectionReason = String(rejectionReason || "").trim();
    }

    await claim.save();

    const io = req.app.get("socketio");
    if (io) {
      io.emit("staff_expense_updated", { claimId: claim._id, approvalStatus: claim.approvalStatus });
      if (claim.reimbursementStatus === "cut_from_petty_cash") {
        io.emit("petty_cash_updated", { staffId: claim.staffId });
      }
    }

    res.json({
      success: true,
      message:
        action === "approve"
          ? claim.reimbursementStatus === "cut_from_petty_cash"
            ? "Expense approved & cut from staff Petty Cash balance!"
            : "Staff expense approved & included in Expense Tracker!"
          : "Staff expense claim rejected",
      claim,
    });
  } catch (error) {
    console.error("Review staff claim error:", error);
    res.status(500).json({ success: false, message: "Failed to review staff expense claim" });
  }
});

// Staff uploads receipt / bill proof (especially when Admin clicked Ask Proof)
router.post("/staff-claim/:id/upload-proof", authMiddleware, upload.single("receipt"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please select a receipt / bill photo or PDF" });
    }

    const claim = await Expense.findById(req.params.id);
    if (!claim) return res.status(404).json({ success: false, message: "Expense claim not found" });

    const role = String(req.user?.role || req.admin?.role || "staff").toLowerCase();
    const isAdminUser = Boolean(req.admin) || ["admin", "main_admin", "office_admin"].includes(role);
    const uid = String(req.user?._id || "");
    const isOwner =
      (claim.staffId && String(claim.staffId) === uid) ||
      (claim.createdBy && String(claim.createdBy) === uid);

    if (!isAdminUser && !isOwner) {
      return res.status(403).json({ success: false, message: "You can only upload proof for your own expense claims" });
    }

    claim.receiptImage = `/uploads/expenses/${req.file.filename}`;
    claim.proofRequested = false;
    claim.proofRequestNote = "";
    await claim.save();

    const io = req.app.get("socketio");
    if (io) {
      io.emit("staff_expense_updated", { claimId: claim._id, proofUploaded: true });
    }

    res.json({
      success: true,
      message: "Bill proof uploaded! Sent to Admin for verification.",
      claim,
    });
  } catch (error) {
    console.error("Upload claim proof error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to upload bill proof" });
  }
});

// ============================================================
// STAFF PETTY CASH WALLET (Company Cash Received & Reconciliation)
// ============================================================
function summarizePettyCashEntries(entries = []) {
  let totalReceived = 0;
  let totalExpensesDeducted = 0;
  let totalSettledToCompany = 0;
  let totalAdjustments = 0;

  entries.forEach((e) => {
    const amt = Number(e.amount) || 0;
    if (e.type === "cash_received") {
      totalReceived += amt;
    } else if (e.type === "expense_deduction") {
      totalExpensesDeducted += amt;
    } else if (e.type === "settled_to_company") {
      totalSettledToCompany += amt;
    } else if (e.type === "admin_adjustment") {
      totalAdjustments += e.direction === "out" ? -amt : amt;
    }
  });

  const rawBalance = Math.round((totalReceived - totalExpensesDeducted - totalSettledToCompany + totalAdjustments) * 100) / 100;
  return {
    totalReceived: Math.round(totalReceived * 100) / 100,
    totalExpensesDeducted: Math.round(totalExpensesDeducted * 100) / 100,
    totalSettledToCompany: Math.round(totalSettledToCompany * 100) / 100,
    totalAdjustments: Math.round(totalAdjustments * 100) / 100,
    rawBalance,
    collectableBalance: Math.max(0, rawBalance),
    companyOwesStaff: Math.max(0, -rawBalance),
  };
}

router.get("/petty-cash/my", authMiddleware, async (req, res) => {
  try {
    const uid = req.user?._id;
    if (!uid) {
      return res.json({
        success: true,
        summary: summarizePettyCashEntries([]),
        entries: [],
      });
    }
    const entries = await PettyCashEntry.find({ staffId: uid })
      .sort({ date: -1, createdAt: -1 })
      .lean();
    res.json({
      success: true,
      summary: summarizePettyCashEntries(entries),
      entries,
    });
  } catch (error) {
    console.error("Petty cash my fetch error:", error);
    res.status(500).json({ success: false, message: "Failed to load your petty cash wallet" });
  }
});

router.get("/petty-cash/summary", adminAuth, async (req, res) => {
  try {
    const { staffId } = req.query;
    const [allUsers, allEntries] = await Promise.all([
      User.find({ isActive: { $ne: false } }).select("name role phone").lean(),
      PettyCashEntry.find({}).sort({ date: -1, createdAt: -1 }).lean(),
    ]);

    const userMap = new Map(allUsers.map((u) => [String(u._id), u]));
    const byStaff = new Map();

    allEntries.forEach((e) => {
      const sid = String(e.staffId);
      if (!byStaff.has(sid)) {
        const u = userMap.get(sid);
        byStaff.set(sid, {
          staffId: sid,
          staffName: u?.name || e.staffName || "Staff",
          staffRole: u?.role || "staff",
          staffPhone: u?.phone || "",
          entries: [],
          lastEntryAt: e.date || e.createdAt,
        });
      }
      byStaff.get(sid).entries.push(e);
    });

    const staffSummaries = Array.from(byStaff.values())
      .map((item) => {
        const stats = summarizePettyCashEntries(item.entries);
        return {
          staffId: item.staffId,
          staffName: item.staffName,
          staffRole: item.staffRole,
          staffPhone: item.staffPhone,
          entryCount: item.entries.length,
          lastEntryAt: item.lastEntryAt,
          ...stats,
        };
      })
      .sort((a, b) => b.collectableBalance - a.collectableBalance);

    const teamTotals = staffSummaries.reduce(
      (acc, s) => ({
        totalReceivedAll: acc.totalReceivedAll + s.totalReceived,
        totalDeductedAll: acc.totalDeductedAll + s.totalExpensesDeducted,
        totalSettledAll: acc.totalSettledAll + s.totalSettledToCompany,
        totalCollectableFromTeam: acc.totalCollectableFromTeam + s.collectableBalance,
        staffWithDueCount: acc.staffWithDueCount + (s.collectableBalance > 0 ? 1 : 0),
      }),
      {
        totalReceivedAll: 0,
        totalDeductedAll: 0,
        totalSettledAll: 0,
        totalCollectableFromTeam: 0,
        staffWithDueCount: 0,
      }
    );

    const filteredEntries = staffId && staffId !== "all"
      ? allEntries.filter((e) => String(e.staffId) === String(staffId))
      : allEntries;

    res.json({
      success: true,
      teamTotals,
      staffSummaries,
      entries: filteredEntries.slice(0, 200),
    });
  } catch (error) {
    console.error("Petty cash summary error:", error);
    res.status(500).json({ success: false, message: "Failed to load petty cash summary" });
  }
});

router.post("/petty-cash", authMiddleware, async (req, res) => {
  try {
    const role = String(req.user?.role || req.admin?.role || "staff").toLowerCase();
    const isAdminUser = Boolean(req.admin) || ["admin", "main_admin", "office_admin"].includes(role);

    const {
      staffId: bodyStaffId,
      type = "cash_received",
      direction: bodyDirection,
      amount,
      sourceType = "COD",
      receivedFrom = "",
      bookingId = "",
      date,
      notes = "",
    } = req.body;

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: "Amount must be greater than 0" });
    }

    const targetStaffId = isAdminUser && bodyStaffId ? bodyStaffId : req.user?._id;
    if (!targetStaffId) {
      return res.status(400).json({ success: false, message: "Staff member is required" });
    }

    const allowedType = isAdminUser
      ? ["cash_received", "settled_to_company", "admin_adjustment"].includes(type)
        ? type
        : "cash_received"
      : "cash_received";

    if (!isAdminUser && allowedType === "cash_received" && !String(receivedFrom || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Please specify who you received this company amount from (e.g. Customer / Order / Admin)",
      });
    }

    const staffDoc = await User.findById(targetStaffId).select("name").lean();
    const resolvedStaffName = staffDoc?.name || req.user?.name || req.admin?.username || "Staff";
    const actorName = req.user?.name || req.user?.username || req.admin?.username || "Admin";

    let direction = "in";
    if (allowedType === "settled_to_company" || allowedType === "expense_deduction") {
      direction = "out";
    } else if (allowedType === "admin_adjustment") {
      direction = bodyDirection === "out" ? "out" : "in";
    }

    const resolvedSourceType =
      allowedType === "settled_to_company"
        ? "Collected by Company"
        : isAdminUser && allowedType === "cash_received" && (!String(sourceType || "").trim() || sourceType === "Collected by Company")
          ? "Admin Float"
          : String(sourceType || "COD").trim();

    const resolvedReceivedFrom =
      allowedType === "settled_to_company" && !String(receivedFrom || "").trim()
        ? `Collected by ${actorName}`
        : isAdminUser && allowedType === "cash_received" && !String(receivedFrom || "").trim()
          ? `Given by ${actorName} (Admin)`
          : String(receivedFrom || "").trim();

    const entry = await PettyCashEntry.create({
      staffId: targetStaffId,
      staffName: resolvedStaffName,
      type: allowedType,
      direction,
      amount: Math.round(numAmount * 100) / 100,
      sourceType: resolvedSourceType,
      receivedFrom: resolvedReceivedFrom,
      bookingId: String(bookingId || "").trim().toUpperCase(),
      date: date ? new Date(date) : new Date(),
      notes: String(notes || "").trim(),
      recordedBy: req.admin?._id || req.user?._id || null,
      recordedByName: actorName,
    });

    const io = req.app.get("socketio");
    if (io) {
      io.emit("petty_cash_updated", { staffId: targetStaffId, entryId: entry._id, type: entry.type });
    }

    res.status(201).json({
      success: true,
      message:
        allowedType === "settled_to_company"
          ? `Collected ₹${entry.amount} from ${resolvedStaffName} and settled Petty Cash!`
          : isAdminUser && allowedType === "cash_received"
            ? `Gave ₹${entry.amount} directly to ${resolvedStaffName}'s Petty Cash Wallet!`
            : `Added ₹${entry.amount} to ${resolvedStaffName}'s Petty Cash Wallet!`,
      entry,
    });
  } catch (error) {
    console.error("Petty cash create error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to save petty cash entry" });
  }
});

router.delete("/petty-cash/:id", authMiddleware, async (req, res) => {
  try {
    const role = String(req.user?.role || req.admin?.role || "staff").toLowerCase();
    const isAdminUser = Boolean(req.admin) || ["admin", "main_admin", "office_admin"].includes(role);

    const entry = await PettyCashEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: "Petty cash entry not found" });

    if (!isAdminUser) {
      if (String(entry.staffId) !== String(req.user?._id) || entry.type !== "cash_received") {
        return res.status(403).json({ success: false, message: "Only Admin can delete deductions or other staff records" });
      }
    }

    // If deleting an expense deduction entry, restore claim back to pending reimbursement
    if (entry.expenseId) {
      await Expense.updateOne(
        { _id: entry.expenseId },
        {
          $set: {
            pettyCashDeducted: false,
            pettyCashEntryId: null,
            reimbursementStatus: "pending",
            paymentStatus: "Pending",
          },
        }
      );
    }

    await entry.deleteOne();

    const io = req.app.get("socketio");
    if (io) {
      io.emit("petty_cash_updated", { staffId: entry.staffId });
    }

    res.json({ success: true, message: "Petty cash entry deleted" });
  } catch (error) {
    console.error("Delete petty cash error:", error);
    res.status(500).json({ success: false, message: "Failed to delete petty cash entry" });
  }
});

/**
 * @route   PUT /api/expenses/:id
 * @desc    Update an existing expense
 */
router.put("/:id", authMiddleware, upload.single("receipt"), async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await Expense.findById(id);

    if (!expense) {
      return res.status(404).json({ success: false, message: "Expense not found" });
    }

    const {
      title,
      category,
      amount,
      paymentMode,
      paymentStatus,
      date,
      paidTo,
      officeId,
      notes
    } = req.body;

    if (title) expense.title = title.trim();
    if (category) expense.category = category;
    if (amount !== undefined) {
      const numAmount = parseFloat(amount);
      if (!isNaN(numAmount) && numAmount >= 0) {
        expense.amount = numAmount;
      }
    }
    if (paymentMode) expense.paymentMode = paymentMode;
    if (paymentStatus) expense.paymentStatus = paymentStatus;
    if (date) expense.date = new Date(date);
    if (paidTo !== undefined) expense.paidTo = paidTo.trim();
    if (officeId !== undefined) expense.officeId = officeId || null;
    if (notes !== undefined) expense.notes = notes.trim();

    if (req.file) {
      expense.receiptImage = `/uploads/expenses/${req.file.filename}`;
    }

    await expense.save();

    res.json({
      success: true,
      message: "Expense updated successfully",
      expense
    });
  } catch (error) {
    console.error("Error updating expense:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to update expense" });
  }
});

/**
 * @route   DELETE /api/expenses/:id
 * @desc    Delete an expense
 */
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const role = String(req.user?.role || req.admin?.role || "staff").toLowerCase();
    const isAdminUser = Boolean(req.admin) || ["admin", "main_admin", "office_admin"].includes(role);

    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ success: false, message: "Expense not found" });
    }

    if (!isAdminUser) {
      const uid = String(req.user?._id || "");
      const isOwner =
        (expense.staffId && String(expense.staffId) === uid) ||
        (expense.createdBy && String(expense.createdBy) === uid);
      if (!isOwner) {
        return res.status(403).json({ success: false, message: "You can only delete your own expense claims" });
      }
      if (expense.approvalStatus === "approved") {
        return res.status(400).json({
          success: false,
          message: "Approved expenses cannot be deleted. Contact Admin to reverse it.",
        });
      }
    }

    // If an admin deletes an expense that was cut from petty cash, remove the linked petty cash deduction
    if (expense.pettyCashEntryId) {
      await PettyCashEntry.findByIdAndDelete(expense.pettyCashEntryId);
    }

    await expense.deleteOne();

    // Attempt to remove receipt file if exists
    if (expense.receiptImage) {
      const filePath = path.join(__dirname, "..", expense.receiptImage);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    const io = req.app.get("socketio");
    if (io && expense.source === "staff_claim") {
      io.emit("staff_expense_updated", { claimId: expense._id, deleted: true });
      if (expense.pettyCashEntryId) {
        io.emit("petty_cash_updated", { staffId: expense.staffId });
      }
    }

    res.json({ success: true, message: "Expense deleted successfully" });
  } catch (error) {
    console.error("Error deleting expense:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to delete expense" });
  }
});

module.exports = router;
