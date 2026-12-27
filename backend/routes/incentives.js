const express = require("express");
const router = express.Router();
const IncentiveTask = require("../models/IncentiveTask");
const adminAuth = require("../middleware/adminAuth");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Admin = require("../models/Admin");
const Partner = require("../models/Partner");
const WalletTransaction = require("../models/WalletTransaction");
const WalletRedemption = require("../models/WalletRedemption");
const IncentiveConfig = require("../models/IncentiveConfig");
const { normalizeIncentiveConfig } = require("../utils/incentiveCalculator");
const {
  computeUserWallet,
  getActiveIncentiveConfig,
  evaluatePartnerBonusEligibility,
} = require("../utils/walletService");
const multer = require("multer");
const path = require("path");

// Configure Multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/tasks/");
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({ storage: storage });

// Helper middleware to allow either admin or user
const multiAuth = async (req, res, next) => {
  try {
    const token = req.header("Authorization")?.replace("Bearer ", "");
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET || "your_super_secret_jwt_key_here_make_it_long_and_complex");
    
    const admin = await Admin.findById(decoded.id);
    if (admin) {
      req.admin = admin;
      return next();
    }

    const user = await User.findById(decoded.id);
    if (user && user.isActive) {
      req.user = user;
      return next();
    }

    return res.status(401).json({ message: "Not authorized" });
  } catch (err) {
    res.status(401).json({ message: "Token invalid" });
  }
};

// 1. Admin: Create a new incentive task
router.post("/", adminAuth, async (req, res) => {
  try {
    const { title, description, incentiveType, incentiveValue, taskType, deadline } = req.body;

    if (!title || !description || !incentiveValue || !deadline) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const newTask = new IncentiveTask({
      title,
      description,
      incentiveType: incentiveType || "fixed",
      incentiveValue,
      taskType: taskType || "group",
      deadline,
      createdBy: req.admin._id
    });

    await newTask.save();
    
    // Emit socket event to notify staff
    const io = req.app.get("socketio");
    if (io) {
      io.emit("new_incentive_task", newTask);
    }

    res.status(201).json({ message: "Incentive task created", task: newTask });
  } catch (error) {
    console.error("Create incentive task error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 2. Both: Get incentive tasks
router.get("/", multiAuth, async (req, res) => {
  try {
    // If user, get active or tasks they've completed/accepted
    // Admin gets all
    const query = {};
    if (req.user && req.user.role !== 'admin') {
      // staff can see active tasks or tasks they are involved in
      query.$or = [
        { status: "active" },
        { "acceptedBy": req.user._id },
        { "completions.userId": req.user._id }
      ];
    }

    const tasks = await IncentiveTask.find(query)
      .populate("createdBy", "username")
      .populate("acceptedBy", "name username")
      .populate("completions.userId", "name username")
      .populate("completions.bookingId") // If we link booking
      .sort({ createdAt: -1 });

    res.json(tasks);
  } catch (error) {
    console.error("Get incentive tasks error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 1.5 Get unaccepted active incentive count
router.get("/unaccepted-count", multiAuth, async (req, res) => {
  try {
    const count = await IncentiveTask.countDocuments({
      status: 'active',
      deadline: { $gt: new Date() },
      $expr: { $eq: [{ $size: "$acceptedBy" }, 0] }
    });
    res.json({ count });
  } catch (error) {
    console.error("Fetch unaccepted count error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 3. User: Accept a task (for individual tasks, or explicitly accepting group tasks)
router.post("/:id/accept", multiAuth, async (req, res) => {
  try {
    const task = await IncentiveTask.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    if (!req.user) return res.status(403).json({ message: "Only staff can accept tasks" });

    if (task.status !== "active") {
      return res.status(400).json({ message: "Task is no longer active" });
    }

    if (new Date() > new Date(task.deadline)) {
      return res.status(400).json({ message: "Deadline has passed" });
    }

    const isAlreadyAccepted = task.acceptedBy.includes(req.user._id);
    if (isAlreadyAccepted) {
      return res.status(400).json({ message: "You already accepted this task" });
    }

    if (task.taskType === "individual" && task.acceptedBy.length > 0) {
      return res.status(400).json({ message: "This individual task has already been accepted by someone else" });
    }

    task.acceptedBy.push(req.user._id);
    await task.save();

    res.json({ message: "Task accepted", task });
  } catch (error) {
    console.error("Accept task error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 4. User: Submit Proof
router.post("/:id/submit-proof", multiAuth, upload.single("proofImage"), async (req, res) => {
  try {
    const task = await IncentiveTask.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });
    if (!req.user) return res.status(403).json({ message: "Only staff can submit proof" });
    if (!req.file) return res.status(400).json({ message: "Proof image is required" });

    if (task.status === "expired") {
        return res.status(400).json({ message: "Task is expired" });
    }

    // Check if they already have an approved or pending completion
    const existingCompletion = task.completions.find(c => c.userId.toString() === req.user._id.toString());
    if (existingCompletion && (existingCompletion.status === 'approved' || existingCompletion.status === 'pending_approval')) {
        return res.status(400).json({ message: "You have already submitted proof for this task" });
    }

    task.completions.push({
      userId: req.user._id,
      proofImage: `/uploads/tasks/${req.file.filename}`,
      proofNote: req.body.completionNote || "",
      status: "pending_approval",
      submittedAt: new Date()
    });

    await task.save();

    // Alert Admin via Socket
    const io = req.app.get("socketio");
    if (io) {
      io.emit("status_update", { type: "incentive_proof", taskId: task._id, user: req.user.name });
    }

    res.json({ message: "Proof submitted successfully", task });
  } catch (error) {
    console.error("Submit proof error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 5. Admin: Approve/Reject Proof
router.put("/:id/approve/:completionId", adminAuth, async (req, res) => {
  try {
    const { status, adminNote } = req.body;
    const task = await IncentiveTask.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    const completion = task.completions.id(req.params.completionId);
    if (!completion) return res.status(404).json({ message: "Completion record not found" });

    if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
    }

    completion.status = status;
    completion.adminNote = adminNote;
    if (status === "approved") {
        completion.approvedAt = new Date();
        
        // If individual, task is complete.
        if (task.taskType === "individual") {
            task.status = "completed";
        }
    }

    await task.save();
    res.json({ message: `Proof ${status}`, task });
  } catch (error) {
    console.error("Approve proof error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// 6. Admin: Delete an incentive task
router.delete("/:id", adminAuth, async (req, res) => {
  try {
    const task = await IncentiveTask.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    if (task.acceptedBy && task.acceptedBy.length > 0) {
        return res.status(400).json({ message: "Cannot delete task that has already been accepted by staff" });
    }

    await task.deleteOne();
    res.json({ message: "Task deleted successfully" });
  } catch (error) {
    console.error("Delete task error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// Add comment to incentive task
router.post("/:id/comments", multiAuth, async (req, res) => {
  try {
    const { message } = req.body;
    if (!message) return res.status(400).json({ message: "Comment cannot be empty" });

    const task = await IncentiveTask.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    const newComment = {
      message,
      name: req.admin ? req.admin.username : req.user.name,
      userModel: req.admin ? 'Admin' : 'User'
    };

    if (req.admin) {
      newComment.adminId = req.admin._id;
    } else {
      newComment.userId = req.user._id;
    }

    task.comments.push(newComment);
    await task.save();

    res.json({ message: "Comment added", task });
  } catch (error) {
    console.error("Add incentive comment error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// ============================================================================
// EP POINTS WALLET, BONUSES & 1000-PT REDEMPTION SYSTEM
// ============================================================================

// Get active EP Points Rules & Configuration (strips margin guardrails for non-admin staff)
router.get("/wallet/config", multiAuth, async (req, res) => {
  try {
    const isAdminReq = Boolean(
      req.admin ||
      (req.user && ["admin", "main_admin", "office_admin"].includes(String(req.user.role || "").toLowerCase()))
    );
    const config = await getActiveIncentiveConfig({ sanitizeForStaff: !isAdminReq });
    res.json({ success: true, config });
  } catch (error) {
    console.error("Wallet config fetch error:", error);
    res.status(500).json({ success: false, message: "Failed to load EP Points rules" });
  }
});

// Admin: Update / Increase / Decrease EP Points rates, caps, weights, bonuses & guardrails
router.put("/wallet/config", adminAuth, async (req, res) => {
  try {
    const leadPct = Number(req.body.leadConversionPercent);
    const dispatchPct = Number(req.body.packingDispatchPercent);
    const trackingPct = Number(req.body.trackingDeliveryPercent);

    if (
      Number.isNaN(leadPct) ||
      Number.isNaN(dispatchPct) ||
      Number.isNaN(trackingPct) ||
      Math.abs(leadPct + dispatchPct + trackingPct - 100) > 0.01
    ) {
      return res.status(400).json({
        success: false,
        message: "Role split percentages (Lead + Dispatch + Tracking) must add up to 100%",
      });
    }

    const rupeesPerPoint = Number(req.body.rupeesPerPoint);
    if (Number.isNaN(rupeesPerPoint) || rupeesPerPoint < 5) {
      return res.status(400).json({
        success: false,
        message: "Rupees per 1 EP Point must be at least ₹5",
      });
    }

    const normalized = normalizeIncentiveConfig(req.body);
    const updatedDoc = await IncentiveConfig.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          key: "default",
          minEligibleOrderAmount: normalized.minEligibleOrderAmount,
          rupeesPerPoint: normalized.rupeesPerPoint,
          maxOrderPoints: normalized.maxOrderPoints,
          minNetMarginPercent: normalized.minNetMarginPercent,
          netMarginCapPercent: normalized.netMarginCapPercent,
          walletRedeemThreshold: normalized.walletRedeemThreshold,
          leadConversionPercent: normalized.leadConversionPercent,
          packingDispatchPercent: normalized.packingDispatchPercent,
          trackingDeliveryPercent: normalized.trackingDeliveryPercent,
          bonusReview: normalized.bonusReview,
          bonusSla: normalized.bonusSla,
          bonusPartner: normalized.bonusPartner,
          updatedBy: req.admin?._id || req.user?._id,
          updatedByName: req.admin?.username || req.user?.name || "Admin",
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const io = req.app.get("socketio");
    if (io) {
      io.emit("wallet_config_updated", { updatedAt: updatedDoc.updatedAt });
    }

    const config = await getActiveIncentiveConfig({ sanitizeForStaff: false });
    res.json({
      success: true,
      message: "EP Points rates & eligibility rules updated successfully!",
      config,
    });
  } catch (error) {
    console.error("Wallet config update error:", error);
    res.status(500).json({ success: false, message: "Failed to save EP Points settings" });
  }
});

function parseWalletDateRange(startDate, endDate) {
  if (!startDate && !endDate) return { start: null, end: null };
  const sStr = startDate ? String(startDate).trim() : null;
  const eStr = endDate ? String(endDate).trim() : null;

  const start = sStr
    ? (/^\d{4}-\d{2}-\d{2}$/.test(sStr) ? new Date(`${sStr}T00:00:00.000+05:30`) : new Date(sStr))
    : new Date(0);
  const end = eStr
    ? (/^\d{4}-\d{2}-\d{2}$/.test(eStr) ? new Date(`${eStr}T23:59:59.999+05:30`) : new Date(eStr))
    : new Date();

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { start: null, end: null };
  }
  return { start, end };
}

// Get current logged-in user's EP Points Wallet (or ?userId=... if Admin)
router.get("/wallet/my", multiAuth, async (req, res) => {
  try {
    const isAdminReq = Boolean(
      req.admin ||
      (req.user && ["admin", "main_admin", "office_admin"].includes(String(req.user.role || "").toLowerCase()))
    );

    const targetUserId = (isAdminReq && req.query.userId) ? req.query.userId : (req.user?._id || req.admin?._id);
    if (!targetUserId) {
      return res.status(400).json({ success: false, message: "User ID required" });
    }

    const { start, end } = parseWalletDateRange(req.query.startDate, req.query.endDate);
    const wallet = await computeUserWallet(targetUserId, {
      startDate: start,
      endDate: end,
      sanitizeForStaff: !isAdminReq,
    });
    res.json({ success: true, wallet });
  } catch (error) {
    console.error("Wallet fetch error:", error);
    res.status(500).json({ success: false, message: "Failed to load EP Points wallet" });
  }
});

// Staff / User requests redemption once Unlocked Available Balance >= 1000 EP Points
router.post("/wallet/redeem", multiAuth, async (req, res) => {
  try {
    const requester = req.user || req.admin;
    if (!requester) return res.status(401).json({ success: false, message: "Unauthorized" });

    const targetUserId = req.user ? req.user._id : req.body.userId;
    if (!targetUserId) {
      return res.status(400).json({ success: false, message: "User account required to redeem points" });
    }

    const wallet = await computeUserWallet(targetUserId, { sanitizeForStaff: true });
    const minThreshold = wallet.threshold || 1000;
    const requestedPts = Number(req.body.points || wallet.availableToRedeem);

    if (Number.isNaN(requestedPts) || requestedPts < minThreshold) {
      return res.status(400).json({
        success: false,
        message: `Minimum ${minThreshold} Unlocked EP Points required to redeem (Available: ${wallet.availableToRedeem} pts)`,
      });
    }

    if (requestedPts > wallet.availableToRedeem) {
      return res.status(400).json({
        success: false,
        message: `Insufficient unlocked wallet balance. Available: ${wallet.availableToRedeem} pts`,
      });
    }

    const allowedMethods = ["UPI", "Bank Transfer", "Salary Add-on", "Payroll"];
    const rawMethod = String(req.body.paymentMethod || "UPI").trim();
    if (!allowedMethods.includes(rawMethod)) {
      return res.status(400).json({
        success: false,
        message: "Invalid redemption method. Choose UPI, Bank Transfer, or Salary Add-on.",
      });
    }

    const staffDoc = await User.findById(targetUserId).select("name phone role bankDetails").lean();
    const payoutDetails = String(req.body.payoutDetails || "").trim();
    const staffNote = String(req.body.staffNote || "").trim();

    const redemption = await WalletRedemption.create({
      userId: targetUserId,
      userName: staffDoc?.name || requester.name || "Staff",
      userPhone: staffDoc?.phone || "",
      userRole: staffDoc?.role || "staff",
      pointsRequested: Math.floor(requestedPts),
      rupeeValue: Math.floor(requestedPts), // 1 EP Point = Rs. 1.00
      status: "pending",
      paymentMethod: rawMethod,
      payoutDetails,
      staffNote,
    });

    // Notify Admins immediately via Socket.IO
    const io = req.app.get("socketio");
    if (io) {
      io.emit("wallet_redemption_request", {
        redemptionId: redemption._id,
        userId: redemption.userId,
        userName: redemption.userName,
        pointsRequested: redemption.pointsRequested,
        rupeeValue: redemption.rupeeValue,
        paymentMethod: redemption.paymentMethod,
        payoutDetails: redemption.payoutDetails,
        staffNote: redemption.staffNote,
        createdAt: redemption.createdAt,
      });
    }

    res.status(201).json({
      success: true,
      message: `Redemption request for ${redemption.pointsRequested} EP Points (₹${redemption.rupeeValue}) via ${redemption.paymentMethod} sent to Admin!`,
      redemption,
    });
  } catch (error) {
    console.error("Wallet redeem error:", error);
    res.status(500).json({ success: false, message: "Failed to create redemption request" });
  }
});

// Admin: Get pending redemption count for navbar / sidebar notification badge
router.get("/wallet/pending-count", multiAuth, async (req, res) => {
  try {
    const count = await WalletRedemption.countDocuments({ status: "pending" });
    res.json({ count });
  } catch (error) {
    res.status(500).json({ count: 0 });
  }
});

// Admin: List all redemption requests
router.get("/wallet/redemptions", adminAuth, async (req, res) => {
  try {
    const { status, startDate, endDate } = req.query;
    const query = status && status !== "all" ? { status } : {};
    const { start, end } = parseWalletDateRange(startDate, endDate);
    if (start && end) {
      query.createdAt = { $gte: start, $lte: end };
    }
    const list = await WalletRedemption.find(query).sort({ createdAt: -1 }).lean();
    res.json({ success: true, redemptions: list });
  } catch (error) {
    console.error("List redemptions error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch redemption requests" });
  }
});

// Admin: Approve, mark Paid, or Reject a redemption request
router.put("/wallet/redemptions/:id", adminAuth, async (req, res) => {
  try {
    const { status, paymentMethod, paymentReference, adminNote } = req.body;
    if (!["approved", "paid", "rejected"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    const redemption = await WalletRedemption.findById(req.params.id);
    if (!redemption) {
      return res.status(404).json({ success: false, message: "Redemption request not found" });
    }

    redemption.status = status;
    if (paymentMethod !== undefined) redemption.paymentMethod = paymentMethod;
    if (paymentReference !== undefined) redemption.paymentReference = paymentReference;
    if (adminNote !== undefined) redemption.adminNote = adminNote;
    redemption.processedBy = req.admin?._id || req.user?._id;
    redemption.processedByName = req.admin?.username || req.user?.name || "Admin";
    redemption.processedAt = new Date();

    await redemption.save();

    const io = req.app.get("socketio");
    if (io) {
      io.emit("wallet_redemption_updated", {
        redemptionId: redemption._id,
        userId: redemption.userId,
        status: redemption.status,
        pointsRequested: redemption.pointsRequested,
      });
    }

    res.json({
      success: true,
      message: `Redemption marked as ${status.toUpperCase()}`,
      redemption,
    });
  } catch (error) {
    console.error("Update redemption error:", error);
    res.status(500).json({ success: false, message: "Failed to update redemption" });
  }
});

// Admin: Check Corporate Partner Onboarding (+500 pts) eligibility (MOU signed + >=3 Delivered & Paid orders)
router.get("/wallet/partner-bonus-check", adminAuth, async (req, res) => {
  try {
    const { partnerId } = req.query;
    if (partnerId) {
      const result = await evaluatePartnerBonusEligibility(partnerId);
      return res.json({ success: true, ...result });
    }

    const partners = await Partner.find()
      .select("partnerId vendorId name mouSigned mouSignedDate mouNotes createdAt")
      .sort({ createdAt: -1 })
      .lean();

    const list = await Promise.all(
      partners.map((p) => evaluatePartnerBonusEligibility(p.partnerId || p.vendorId || p._id))
    );
    res.json({ success: true, partners: list.filter((x) => x.found) });
  } catch (error) {
    console.error("Partner bonus check error:", error);
    res.status(500).json({ success: false, message: "Failed to check partner eligibility" });
  }
});

// Admin: Toggle MOU Signed status on a Corporate Partner
router.put("/wallet/partners/:id/mou", adminAuth, async (req, res) => {
  try {
    const { mouSigned = true, mouNotes = "" } = req.body;
    const partner = await Partner.findById(req.params.id);
    if (!partner) {
      return res.status(404).json({ success: false, message: "Corporate Partner not found" });
    }

    partner.mouSigned = Boolean(mouSigned);
    partner.mouSignedDate = partner.mouSigned ? (partner.mouSignedDate || new Date()) : null;
    if (mouNotes !== undefined) {
      partner.mouNotes = String(mouNotes || "").trim();
    }
    await partner.save();

    const eligibility = await evaluatePartnerBonusEligibility(partner._id);
    res.json({
      success: true,
      message: partner.mouSigned ? `MOU marked Signed for ${partner.name}` : `MOU marked Unsigned for ${partner.name}`,
      ...eligibility,
    });
  } catch (error) {
    console.error("Toggle partner MOU error:", error);
    res.status(500).json({ success: false, message: "Failed to update partner MOU status" });
  }
});

// Admin: Award separate flat bonus (Google Review / Zero-SLA / New Partner) or record Penalty Deduction
router.post("/wallet/bonus", adminAuth, async (req, res) => {
  try {
    const { userId, type, points, title, bookingId, partnerId, notes, overridePartnerCheck } = req.body;
    if (!userId || !type) {
      return res.status(400).json({ success: false, message: "userId and type are required" });
    }

    const staff = await User.findById(userId).select("name").lean();
    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff user not found" });
    }

    if (type === "bonus_partner" && !overridePartnerCheck) {
      if (!partnerId || !String(partnerId).trim()) {
        return res.status(400).json({
          success: false,
          message: "Corporate Partner ID is required (must have signed MOU and ≥ 3 delivered & paid orders).",
        });
      }
      const check = await evaluatePartnerBonusEligibility(partnerId);
      if (!check.found) {
        return res.status(404).json({
          success: false,
          message: `Corporate Partner "${partnerId}" not found.`,
        });
      }
      if (!check.eligible) {
        return res.status(400).json({
          success: false,
          message: `Partner "${check.partner.name}" is not yet eligible for the onboarding bonus: ${check.missingReasons.join(" & ")}.`,
          eligibility: check,
        });
      }
      if (check.alreadyAwarded) {
        return res.status(400).json({
          success: false,
          message: `Partner onboarding bonus was already awarded for ${check.partner.name} (${check.partner.partnerId}).`,
          eligibility: check,
        });
      }
    }

    const activeCfg = await getActiveIncentiveConfig({ sanitizeForStaff: false });
    const bonusMap = {
      bonus_review: activeCfg.bonusReview,
      bonus_sla: activeCfg.bonusSla,
      bonus_partner: activeCfg.bonusPartner,
    };

    let resolvedPoints = Number(points);
    if ((points === undefined || points === null || points === "") && bonusMap[type]) {
      resolvedPoints = bonusMap[type];
    }
    if (Number.isNaN(resolvedPoints) || resolvedPoints === 0) {
      return res.status(400).json({ success: false, message: "Valid non-zero points required" });
    }
    if (type === "penalty_deduction" && resolvedPoints > 0) {
      resolvedPoints = -Math.abs(resolvedPoints);
    }

    const defaultTitles = {
      bonus_review: "Verified 5★ Google Review Bonus",
      bonus_sla: "Monthly Zero-SLA-Breach Bonus",
      bonus_partner: "New Corporate Partner Onboarding Bonus",
      bonus_manual: "Admin Performance Bonus",
      penalty_deduction: "Quality / Weight Compliance Deduction",
    };

    const tx = await WalletTransaction.create({
      userId,
      userName: staff.name,
      type,
      points: Math.round(resolvedPoints),
      title: (title && String(title).trim()) || defaultTitles[type] || "Wallet Adjustment",
      bookingId: String(bookingId || "").trim(),
      partnerId: String(partnerId || "").trim(),
      notes: String(notes || "").trim(),
      status: "approved",
      createdBy: req.admin?._id || req.user?._id,
      createdByName: req.admin?.username || req.user?.name || "Admin",
    });

    res.status(201).json({
      success: true,
      message: `${tx.points > 0 ? "+" : ""}${tx.points} EP Points recorded for ${staff.name}`,
      transaction: tx,
    });
  } catch (error) {
    console.error("Award wallet bonus error:", error);
    res.status(500).json({ success: false, message: "Failed to record wallet transaction" });
  }
});

// Admin: Team Wallet Summary across all active staff
router.get("/wallet/summary", adminAuth, async (req, res) => {
  try {
    const { start, end } = parseWalletDateRange(req.query.startDate, req.query.endDate);
    const staffList = await User.find({ isActive: true }).select("name username role phone").lean();
    const wallets = await Promise.all(
      staffList
        .filter((u) => !["admin", "main_admin"].includes(String(u.role || "").toLowerCase()))
        .map(async (u) => {
          const w = await computeUserWallet(u._id, {
            startDate: start,
            endDate: end,
            sanitizeForStaff: false,
          });
          return {
            userId: u._id,
            name: u.name || u.username,
            role: u.role,
            phone: u.phone,
            unlockedPoints: w.totalUnlockedPoints,
            pendingPoints: w.orderPendingPoints,
            bonusPoints: w.bonusPointsNet,
            redeemedPoints: w.redeemedPaidPoints,
            requestedPoints: w.requestedPendingPoints,
            availableToRedeem: w.availableToRedeem,
            canRedeem: w.canRedeem,
            unlockedOrderCount: w.unlockedOrderCount,
            pendingOrderCount: w.pendingOrderCount,
          };
        })
    );

    wallets.sort((a, b) => b.availableToRedeem - a.availableToRedeem);
    res.json({ success: true, periodFiltered: Boolean(start && end), wallets });
  } catch (error) {
    console.error("Wallet summary error:", error);
    res.status(500).json({ success: false, message: "Failed to load team wallet summary" });
  }
});

module.exports = router;
