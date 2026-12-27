const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const RiderFuelLog = require("../models/RiderFuelLog");
const User = require("../models/User");
const authMiddleware = require("../middleware/auth");

// Ensure upload directory exists for odometer proof photos
const uploadDir = path.join(__dirname, "../uploads/fuel");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "odometer-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
});

const isTrueAdmin = (user) =>
  Boolean(
    user &&
      (!user.role ||
        ["admin", "main_admin", "office_admin"].includes(String(user.role).toLowerCase()))
  );

const parseDateRange = ({ month, startDate, endDate }) => {
  if (startDate && endDate) {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  const now = new Date();
  let yr = now.getFullYear();
  let mo = now.getMonth();
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    yr = y;
    mo = m - 1;
  }
  const start = new Date(yr, mo, 1, 0, 0, 0, 0);
  const end = new Date(yr, mo + 1, 0, 23, 59, 59, 999);
  return { start, end };
};

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * @route   GET /api/rider-fuel/pending-count
 * @desc    Pending fuel log count for Admin sidebar badge
 */
router.get("/pending-count", authMiddleware, async (req, res) => {
  try {
    if (!isTrueAdmin(req.user)) {
      return res.json({ count: 0 });
    }
    const query = { status: "pending" };
    if (req.user?.officeId) {
      query.officeId = req.user.officeId;
    }
    const count = await RiderFuelLog.countDocuments(query);
    res.json({ count });
  } catch (err) {
    res.status(500).json({ count: 0 });
  }
});

/**
 * @route   GET /api/rider-fuel/my
 * @desc    Logged-in rider/staff fetches their own vehicle rate, last endKm & KM logs
 */
router.get("/my", authMiddleware, async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;
    const { month, startDate, endDate } = req.query;
    const { start, end } = parseDateRange({ month, startDate, endDate });

    const [userDoc, logs, lastCompletedLog, activeShifts] = await Promise.all([
      User.findById(userId).select("name username role vehicleType fuelRatePerKm officeId").lean(),
      RiderFuelLog.find({
        riderId: userId,
        $or: [{ date: { $gte: start, $lte: end } }, { status: "started" }],
      })
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      RiderFuelLog.findOne({ riderId: userId, status: { $in: ["pending", "approved"] }, endKm: { $ne: null } })
        .sort({ date: -1, createdAt: -1 })
        .select("endKm date")
        .lean(),
      RiderFuelLog.find({ riderId: userId, status: "started" })
        .sort({ date: -1, createdAt: -1 })
        .lean(),
    ]);

    let approvedKm = 0;
    let approvedAmount = 0;
    let pendingKm = 0;
    let pendingAmount = 0;

    logs.forEach((l) => {
      if (l.status === "approved") {
        approvedKm += Number(l.distanceKm) || 0;
        approvedAmount += Number(l.fuelAmount) || 0;
      } else if (l.status === "pending") {
        pendingKm += Number(l.distanceKm) || 0;
        pendingAmount += Number(l.fuelAmount) || 0;
      }
    });

    res.json({
      success: true,
      profile: {
        riderId: userId,
        name: userDoc?.name || req.user?.name || "Rider",
        role: userDoc?.role || req.user?.role || "rider",
        vehicleType: userDoc?.vehicleType || "",
        fuelRatePerKm: Number(userDoc?.fuelRatePerKm) || 0,
        lastEndKm: lastCompletedLog ? Number(lastCompletedLog.endKm) : null,
      },
      summary: {
        approvedKm: round2(approvedKm),
        approvedAmount: Math.round(approvedAmount),
        pendingKm: round2(pendingKm),
        pendingAmount: Math.round(pendingAmount),
        totalLogs: logs.length,
        activeShiftsCount: activeShifts.length,
      },
      activeShifts,
      logs,
    });
  } catch (err) {
    console.error("Fetch my rider fuel logs error:", err);
    res.status(500).json({ success: false, message: "Failed to load fuel logs" });
  }
});

/**
 * @route   POST /api/rider-fuel
 * @desc    Submit a Start KM -> End KM entry (self-service for staff/riders or admin entry)
 */
router.post("/", authMiddleware, upload.single("odometerPhoto"), async (req, res) => {
  try {
    const adminUser = isTrueAdmin(req.user);
    const {
      riderId: bodyRiderId,
      date,
      entryMode: bodyEntryMode = "odometer",
      manualKm,
      distanceKm: bodyDistanceKm,
      startKm,
      endKm,
      ratePerKm: bodyRatePerKm,
      bookingIds = "",
      routeOrNotes = "",
    } = req.body;

    const targetRiderId = adminUser && bodyRiderId ? bodyRiderId : req.user?._id || req.user?.id;
    const riderDoc = await User.findById(targetRiderId).select("name username role vehicleType fuelRatePerKm officeId").lean();

    if (!riderDoc) {
      return res.status(404).json({ success: false, message: "Rider / Staff user not found" });
    }

    const effectiveRate =
      adminUser && bodyRatePerKm !== undefined && bodyRatePerKm !== ""
        ? Math.max(0, Number(bodyRatePerKm) || 0)
        : Math.max(0, Number(riderDoc.fuelRatePerKm) || 0);

    if (effectiveRate <= 0) {
      return res.status(400).json({
        success: false,
        message: `Fuel ₹/km rate is not configured for ${riderDoc.name}. Please set vehicle & ₹/km in User Management or enter a Rate (₹/km) above.`,
      });
    }

    const isManualMode =
      bodyEntryMode === "manual" ||
      ((startKm === undefined || startKm === null || String(startKm).trim() === "") &&
        (manualKm !== undefined || bodyDistanceKm !== undefined));

    let numStart = null;
    let numEnd = null;
    let hasEndKm = false;
    let distanceKm = 0;

    if (isManualMode) {
      const rawDist = Number(manualKm !== undefined ? manualKm : bodyDistanceKm);
      if (isNaN(rawDist) || rawDist <= 0) {
        return res.status(400).json({ success: false, message: "Please enter a valid KM distance greater than 0 (e.g. 3)" });
      }
      distanceKm = round2(rawDist);
      hasEndKm = true;
    } else {
      numStart = Number(startKm);
      hasEndKm = endKm !== undefined && endKm !== null && String(endKm).trim() !== "";
      numEnd = hasEndKm ? Number(endKm) : null;

      if (startKm === undefined || startKm === null || String(startKm).trim() === "" || isNaN(numStart) || numStart < 0) {
        return res.status(400).json({ success: false, message: "Valid non-negative Start KM is required" });
      }
      if (hasEndKm && (isNaN(numEnd) || numEnd <= numStart)) {
        return res.status(400).json({ success: false, message: "End KM must be greater than Start KM" });
      }
      distanceKm = hasEndKm ? round2(numEnd - numStart) : 0;
    }

    const fuelAmount = hasEndKm ? round2(distanceKm * effectiveRate) : 0;
    const parsedDate = date ? new Date(`${String(date).slice(0, 10)}T12:00:00`) : new Date();

    const logStatus = !hasEndKm ? "started" : adminUser ? "approved" : "pending";

    const log = await RiderFuelLog.create({
      riderId: riderDoc._id,
      riderName: riderDoc.name || riderDoc.username,
      vehicleType: riderDoc.vehicleType || "",
      ratePerKm: effectiveRate,
      date: isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
      entryMode: isManualMode ? "manual" : "odometer",
      startKm: numStart,
      endKm: numEnd,
      distanceKm,
      fuelAmount,
      bookingIds: String(bookingIds || "").trim(),
      routeOrNotes: String(routeOrNotes || "").trim(),
      odometerPhoto: req.file ? `/uploads/fuel/${req.file.filename}` : "",
      status: logStatus,
      reviewedBy: hasEndKm && adminUser ? req.user?._id : undefined,
      reviewedByName: hasEndKm && adminUser ? req.user?.name || req.user?.username || "Admin" : "",
      reviewedAt: hasEndKm && adminUser ? new Date() : undefined,
      submittedById: req.user?._id || req.user?.id,
      submittedByName: req.user?.name || req.user?.username || "Staff",
      submittedByRole: req.user?.role || "rider",
      officeId: riderDoc.officeId || req.user?.officeId || null,
    });

    const io = req.app.get("socketio");
    if (io) {
      io.emit(!hasEndKm || adminUser ? "rider_fuel_updated" : "new_rider_fuel_log", {
        logId: log._id,
        riderName: log.riderName,
        distanceKm: log.distanceKm,
        fuelAmount: log.fuelAmount,
      });
    }

    res.status(201).json({
      success: true,
      message: !hasEndKm
        ? `Started shift for ${log.riderName} at ${numStart} km. Enter End KM when work finishes.`
        : adminUser
          ? `Logged & approved ${distanceKm} km (₹${Math.round(fuelAmount)}) for ${log.riderName}`
          : `KM log submitted (${distanceKm} km = ₹${Math.round(fuelAmount)}) for Admin approval`,
      log,
    });
  } catch (err) {
    console.error("Create rider fuel log error:", err);
    res.status(500).json({ success: false, message: err.message || "Failed to save KM log" });
  }
});

/**
 * @route   PUT /api/rider-fuel/:id/complete
 * @desc    Complete an in-progress ("started") log by entering End KM (by Rider/Staff OR Admin)
 */
router.put("/:id/complete", authMiddleware, upload.single("odometerPhoto"), async (req, res) => {
  try {
    const adminUser = isTrueAdmin(req.user);
    const log = await RiderFuelLog.findById(req.params.id);
    if (!log) {
      return res.status(404).json({ success: false, message: "KM log not found" });
    }

    const requesterId = String(req.user?._id || req.user?.id || "");
    if (!adminUser && String(log.riderId) !== requesterId) {
      return res.status(403).json({ success: false, message: "You can only complete your own KM log" });
    }

    const { startKm, endKm, ratePerKm, routeOrNotes } = req.body;
    const sKm = startKm !== undefined && startKm !== "" ? Number(startKm) : Number(log.startKm);
    const eKm = Number(endKm);
    if (isNaN(sKm) || isNaN(eKm) || eKm <= sKm) {
      return res.status(400).json({ success: false, message: "End KM must be greater than Start KM" });
    }

    const rKm =
      adminUser && ratePerKm !== undefined && ratePerKm !== ""
        ? Math.max(0, Number(ratePerKm) || 0)
        : Number(log.ratePerKm) || 0;

    log.startKm = sKm;
    log.endKm = eKm;
    log.ratePerKm = rKm;
    log.distanceKm = round2(eKm - sKm);
    log.fuelAmount = round2(log.distanceKm * rKm);
    if (routeOrNotes !== undefined && String(routeOrNotes).trim() !== "") {
      log.routeOrNotes = String(routeOrNotes).trim();
    }
    if (req.file) {
      log.odometerPhoto = `/uploads/fuel/${req.file.filename}`;
    }

    log.status = adminUser ? "approved" : "pending";
    if (adminUser) {
      log.reviewedBy = req.user?._id;
      log.reviewedByName = req.user?.name || req.user?.username || "Admin";
      log.reviewedAt = new Date();
    }

    await log.save();

    const io = req.app.get("socketio");
    if (io) {
      io.emit(adminUser ? "rider_fuel_updated" : "new_rider_fuel_log", {
        logId: log._id,
        riderName: log.riderName,
        distanceKm: log.distanceKm,
        fuelAmount: log.fuelAmount,
      });
    }

    res.json({
      success: true,
      message: adminUser
        ? `Completed & approved ${log.distanceKm} km (₹${Math.round(log.fuelAmount)}) for ${log.riderName}`
        : `Completed shift: ${log.distanceKm} km (₹${Math.round(log.fuelAmount)}) sent for Admin approval`,
      log,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to complete KM log" });
  }
});

/**
 * @route   GET /api/rider-fuel/admin/summary
 * @desc    Admin view of all rider/staff KM logs + per-rider summary totals
 */
router.get("/admin/summary", authMiddleware, async (req, res) => {
  try {
    if (!isTrueAdmin(req.user)) {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }

    const { month, startDate, endDate, riderId, status } = req.query;
    const { start, end } = parseDateRange({ month, startDate, endDate });

    const baseQuery = { date: { $gte: start, $lte: end } };
    if (req.user?.officeId) {
      baseQuery.officeId = req.user.officeId;
    }
    if (riderId && riderId !== "all") {
      baseQuery.riderId = riderId;
    }

    const logsQuery = {
      $or: [
        baseQuery,
        ...(status === "all" || status === "started"
          ? [
              {
                status: "started",
                ...(req.user?.officeId ? { officeId: req.user.officeId } : {}),
                ...(riderId && riderId !== "all" ? { riderId } : {}),
              },
            ]
          : []),
      ],
    };
    if (status && status !== "all") {
      if (status === "started") {
        delete logsQuery.$or;
        logsQuery.status = "started";
        if (riderId && riderId !== "all") logsQuery.riderId = riderId;
        if (req.user?.officeId) logsQuery.officeId = req.user.officeId;
      } else {
        logsQuery.status = status;
      }
    }

    // Allow Admin to select ANY active rider, staff, or agent (even if vehicle rate isn't set yet)
    const userFilter = {
      isActive: { $ne: false },
      role: { $in: ["rider", "staff", "agent"] },
    };
    if (req.user?.officeId) {
      userFilter.officeId = req.user.officeId;
    }

    const activeShiftQuery = { status: "started" };
    if (req.user?.officeId) activeShiftQuery.officeId = req.user.officeId;

    const [logs, allPeriodLogs, eligibleUsers, latestLogsPerRider, activeShifts] = await Promise.all([
      RiderFuelLog.find(logsQuery).sort({ date: -1, createdAt: -1 }).lean(),
      RiderFuelLog.find(baseQuery).lean(),
      User.find(userFilter).select("name username phone role vehicleType fuelRatePerKm").sort({ role: 1, name: 1 }).lean(),
      RiderFuelLog.aggregate([
        { $match: { status: { $in: ["pending", "approved"] }, endKm: { $ne: null } } },
        { $sort: { date: -1, createdAt: -1 } },
        { $group: { _id: "$riderId", lastEndKm: { $first: "$endKm" }, lastDate: { $first: "$date" } } },
      ]),
      RiderFuelLog.find(activeShiftQuery).sort({ date: -1, createdAt: -1 }).lean(),
    ]);

    const lastKmMap = new Map(latestLogsPerRider.map((r) => [String(r._id), r.lastEndKm]));
    const riderSummaryMap = new Map();

    eligibleUsers.forEach((u) => {
      riderSummaryMap.set(String(u._id), {
        riderId: String(u._id),
        name: u.name || u.username,
        phone: u.phone || "",
        role: u.role,
        vehicleType: u.vehicleType || "",
        fuelRatePerKm: Number(u.fuelRatePerKm) || 0,
        lastEndKm: lastKmMap.get(String(u._id)) ?? null,
        approvedKm: 0,
        approvedAmount: 0,
        pendingKm: 0,
        pendingAmount: 0,
        rejectedKm: 0,
        logsCount: 0,
      });
    });

    let totalApprovedKm = 0;
    let totalApprovedAmount = 0;
    let totalPendingKm = 0;
    let totalPendingAmount = 0;
    let pendingCount = 0;
    let approvedCount = 0;

    allPeriodLogs.forEach((l) => {
      const rKey = String(l.riderId);
      if (!riderSummaryMap.has(rKey)) {
        riderSummaryMap.set(rKey, {
          riderId: rKey,
          name: l.riderName,
          phone: "",
          role: "rider",
          vehicleType: l.vehicleType || "",
          fuelRatePerKm: Number(l.ratePerKm) || 0,
          lastEndKm: lastKmMap.get(rKey) ?? null,
          approvedKm: 0,
          approvedAmount: 0,
          pendingKm: 0,
          pendingAmount: 0,
          rejectedKm: 0,
          logsCount: 0,
        });
      }
      const entry = riderSummaryMap.get(rKey);
      entry.logsCount += 1;
      const dist = Number(l.distanceKm) || 0;
      const amt = Number(l.fuelAmount) || 0;

      if (l.status === "approved") {
        entry.approvedKm = round2(entry.approvedKm + dist);
        entry.approvedAmount = round2(entry.approvedAmount + amt);
        totalApprovedKm += dist;
        totalApprovedAmount += amt;
        approvedCount += 1;
      } else if (l.status === "pending") {
        entry.pendingKm = round2(entry.pendingKm + dist);
        entry.pendingAmount = round2(entry.pendingAmount + amt);
        totalPendingKm += dist;
        totalPendingAmount += amt;
        pendingCount += 1;
      } else if (l.status === "rejected") {
        entry.rejectedKm = round2(entry.rejectedKm + dist);
      }
    });

    const riders = Array.from(riderSummaryMap.values()).sort((a, b) => {
      const aScore = (a.role === "rider" ? 100000 : 0) + (a.fuelRatePerKm > 0 ? 10000 : 0) + a.approvedAmount + a.pendingAmount;
      const bScore = (b.role === "rider" ? 100000 : 0) + (b.fuelRatePerKm > 0 ? 10000 : 0) + b.approvedAmount + b.pendingAmount;
      return bScore - aScore;
    });

    res.json({
      success: true,
      kpis: {
        totalApprovedKm: round2(totalApprovedKm),
        totalApprovedAmount: Math.round(totalApprovedAmount),
        totalPendingKm: round2(totalPendingKm),
        totalPendingAmount: Math.round(totalPendingAmount),
        pendingCount,
        approvedCount,
        startedCount: activeShifts.length,
      },
      activeShifts,
      riders,
      logs,
    });
  } catch (err) {
    console.error("Admin rider fuel summary error:", err);
    res.status(500).json({ success: false, message: "Failed to load rider fuel summary" });
  }
});

/**
 * @route   PUT /api/rider-fuel/bulk-approve
 * @desc    Bulk approve multiple pending KM logs
 */
router.put("/bulk-approve", authMiddleware, async (req, res) => {
  try {
    if (!isTrueAdmin(req.user)) {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }
    const { ids = [] } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: "Select at least one log to approve" });
    }

    const result = await RiderFuelLog.updateMany(
      { _id: { $in: ids } },
      {
        $set: {
          status: "approved",
          rejectionReason: "",
          reviewedBy: req.user?._id,
          reviewedByName: req.user?.name || req.user?.username || "Admin",
          reviewedAt: new Date(),
        },
      }
    );

    const io = req.app.get("socketio");
    if (io) io.emit("rider_fuel_updated", { count: result.modifiedCount });

    res.json({
      success: true,
      message: `Approved ${result.modifiedCount} fuel KM log(s)`,
      modifiedCount: result.modifiedCount,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Bulk approve failed" });
  }
});

/**
 * @route   PUT /api/rider-fuel/:id/review
 * @desc    Approve, reject, or adjust Start/End KM & rate
 */
router.put("/:id/review", authMiddleware, async (req, res) => {
  try {
    if (!isTrueAdmin(req.user)) {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }
    const { action, rejectionReason, startKm, endKm, distanceKm, ratePerKm } = req.body;
    const log = await RiderFuelLog.findById(req.params.id);
    if (!log) {
      return res.status(404).json({ success: false, message: "Fuel log not found" });
    }

    if (log.entryMode === "manual" || (log.startKm === null && distanceKm !== undefined)) {
      const distVal = distanceKm !== undefined ? Number(distanceKm) : log.distanceKm;
      const rKm = ratePerKm !== undefined ? Number(ratePerKm) : log.ratePerKm;
      if (isNaN(distVal) || distVal <= 0) {
        return res.status(400).json({ success: false, message: "Manual KM distance must be greater than 0" });
      }
      log.ratePerKm = Math.max(0, rKm || 0);
      log.distanceKm = round2(distVal);
      log.fuelAmount = round2(log.distanceKm * log.ratePerKm);
    } else if (startKm !== undefined || endKm !== undefined || ratePerKm !== undefined) {
      const sKm = startKm !== undefined ? Number(startKm) : log.startKm;
      const eKm = endKm !== undefined ? Number(endKm) : log.endKm;
      const rKm = ratePerKm !== undefined ? Number(ratePerKm) : log.ratePerKm;
      if (isNaN(sKm) || isNaN(eKm) || eKm <= sKm) {
        return res.status(400).json({ success: false, message: "End KM must be greater than Start KM" });
      }
      log.startKm = sKm;
      log.endKm = eKm;
      log.ratePerKm = Math.max(0, rKm || 0);
      log.distanceKm = round2(eKm - sKm);
      log.fuelAmount = round2(log.distanceKm * log.ratePerKm);
    }

    if (action === "approve") {
      log.status = "approved";
      log.rejectionReason = "";
    } else if (action === "reject") {
      log.status = "rejected";
      log.rejectionReason = String(rejectionReason || "Rejected by Admin").trim();
    }

    log.reviewedBy = req.user?._id;
    log.reviewedByName = req.user?.name || req.user?.username || "Admin";
    log.reviewedAt = new Date();
    await log.save();

    const io = req.app.get("socketio");
    if (io) io.emit("rider_fuel_updated", { logId: log._id, status: log.status });

    res.json({ success: true, message: `KM log ${log.status}`, log });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to update KM log" });
  }
});

/**
 * @route   DELETE /api/rider-fuel/:id
 * @desc    Admin deletes any log; staff/rider can delete their own pending log
 */
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const log = await RiderFuelLog.findById(req.params.id);
    if (!log) {
      return res.status(404).json({ success: false, message: "Fuel log not found" });
    }

    const adminUser = isTrueAdmin(req.user);
    const requesterId = String(req.user?._id || req.user?.id || "");
    if (!adminUser) {
      if (String(log.riderId) !== requesterId || !["pending", "started"].includes(log.status)) {
        return res.status(403).json({
          success: false,
          message: "You can only delete your own pending or started KM entries",
        });
      }
    }

    await log.deleteOne();
    const io = req.app.get("socketio");
    if (io) io.emit("rider_fuel_updated", { logId: req.params.id, deleted: true });

    res.json({ success: true, message: "KM log deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to delete KM log" });
  }
});

module.exports = router;
