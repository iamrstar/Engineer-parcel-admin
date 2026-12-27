const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const adminAuth = require("../middleware/adminAuth");
const userAuth = require("../middleware/userAuth");
const Booking = require("../models/Booking");

// @route   GET /api/users
// @desc    Get all users (with optional role filter)
// @access  Admin
router.get("/", adminAuth, async (req, res) => {
    try {
        const { roles } = req.query;
        let query = {};

        if (roles) {
            query.role = { $in: roles.split(",") };
        }

        if (req.admin && req.admin.officeId) {
            query.officeId = req.admin.officeId;
        } else if (req.query.officeId && req.query.officeId !== "all") {
            query.officeId = req.query.officeId;
        }

        const users = await User.find(query).select("-password").sort({ createdAt: -1 });
        res.json(users);
    } catch (error) {
        console.error("Fetch users error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   POST /api/users
// @desc    Create a new user
// @access  Admin
router.post("/", adminAuth, async (req, res) => {
    try {
        const { name, username, email, phone, password, role, designation, department, joiningDate, salaryDetails, bankDetails, locationAccessMode, vehicleType, fuelRatePerKm } = req.body;

        // Check if user already exists
        let user = await User.findOne({ $or: [{ username }, { phone }, { email }] });
        if (user) {
            return res.status(400).json({ message: "User already exists with this username, email or phone" });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const userRole = role || "agent";
        
        user = new User({
            name,
            username,
            email,
            phone,
            password: hashedPassword,
            plainPassword: password, // Store plain text for admin viewing
            role: userRole,
            designation: designation || "Staff",
            department: department || "Operations",
            joiningDate: joiningDate || null,
            salaryDetails: salaryDetails || {},
            bankDetails: bankDetails || {},
            officeId: (req.admin && req.admin.officeId) ? req.admin.officeId : req.body.officeId,
            locationAccessMode: locationAccessMode || "offices_only",
            vehicleType: ["two_wheeler", "four_wheeler"].includes(vehicleType) ? vehicleType : "",
            fuelRatePerKm: Math.max(0, Number(fuelRatePerKm) || 0),
        });

        await user.save();

        const userResponse = user.toObject();
        delete userResponse.password;

        res.status(201).json(userResponse);
    } catch (error) {
        console.error("Create user error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   PUT /api/users/:id
// @desc    Update a user
// @access  Admin
router.put("/:id", adminAuth, async (req, res) => {
    try {
        const { name, username, email, phone, password, role, isActive, designation, department, joiningDate, salaryDetails, bankDetails, locationAccessMode, vehicleType, fuelRatePerKm } = req.body;

        let user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        // Office Admin can only edit their own office users
        if (req.admin && req.admin.officeId && user.officeId && user.officeId.toString() !== req.admin.officeId.toString()) {
            return res.status(403).json({ message: "You can only edit users from your own office." });
        }

        if (name) user.name = name;
        if (username) user.username = username;
        if (email) user.email = email;
        if (phone) user.phone = phone;
        if (role) user.role = role;
        if (typeof isActive !== "undefined") user.isActive = isActive;
        if (typeof designation !== "undefined") user.designation = designation;
        if (typeof department !== "undefined") user.department = department;
        if (typeof joiningDate !== "undefined") user.joiningDate = joiningDate;
        if (salaryDetails) {
            user.salaryDetails = {
                ...user.salaryDetails,
                ...salaryDetails
            };
        }
        if (bankDetails) {
            user.bankDetails = {
                ...user.bankDetails,
                ...bankDetails
            };
        }

        if (locationAccessMode) user.locationAccessMode = locationAccessMode;
        if (typeof vehicleType !== "undefined") {
            user.vehicleType = ["two_wheeler", "four_wheeler"].includes(vehicleType) ? vehicleType : "";
        }
        if (typeof fuelRatePerKm !== "undefined") {
            user.fuelRatePerKm = Math.max(0, Number(fuelRatePerKm) || 0);
        }

        if (password) {
            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(password, salt);
            user.plainPassword = password; // Update plain text
        }

        await user.save();

        const userResponse = user.toObject();
        delete userResponse.password;

        res.json(userResponse);
    } catch (error) {
        console.error("Update user error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   DELETE /api/users/:id
// @desc    Delete a user
// @access  Admin
router.delete("/:id", adminAuth, async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        // Office Admin can only delete their own office users
        if (req.admin && req.admin.officeId && user.officeId && user.officeId.toString() !== req.admin.officeId.toString()) {
            return res.status(403).json({ message: "You can only delete users from your own office." });
        }

        await user.deleteOne();
        res.json({ message: "User deleted successfully" });
    } catch (error) {
        console.error("Delete user error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   POST /api/users/login
// @desc    Login for users (Staff / Riders / Agents)
// @access  Public
router.post("/login", async (req, res) => {
    try {
        const { phone, password, username } = req.body;

        const rawIdentifier = (phone || username || "").toString().trim();
        const rawPassword = (password || "").toString();

        if (!rawIdentifier || !rawPassword) {
            return res.status(400).json({ message: "Username/phone and password are required" });
        }

        const isNumericPhone = /^\d+$/.test(rawIdentifier);
        const regexIdentifier = new RegExp(`^${rawIdentifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, "i");

        // Query by username, phone, or email
        const user = await User.findOne({
            $or: [
                { username: regexIdentifier },
                { phone: rawIdentifier },
                ...(isNumericPhone ? [] : [{ email: regexIdentifier }])
            ]
        });

        if (!user) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        if (!user.isActive) {
            return res.status(403).json({ message: "Account is deactivated" });
        }

        // Check password against bcrypt hash, plainPassword, and trimmed variant
        let isMatch = false;
        try {
            isMatch = await bcrypt.compare(rawPassword, user.password);
        } catch (e) {}

        if (!isMatch && (user.password === rawPassword || user.plainPassword === rawPassword)) {
            isMatch = true;
        }

        if (!isMatch && rawPassword.trim() !== rawPassword) {
            const trimmedPass = rawPassword.trim();
            try {
                isMatch = await bcrypt.compare(trimmedPass, user.password);
            } catch (e) {}
            if (!isMatch && (user.password === trimmedPass || user.plainPassword === trimmedPass)) {
                isMatch = true;
            }
        }

        if (!isMatch) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        const token = jwt.sign(
            { id: user._id, role: user.role },
            process.env.JWT_SECRET || "your_super_secret_jwt_key_here_make_it_long_and_complex",
            { expiresIn: "7d" }
        );

        res.json({
            token,
            user: {
                id: user._id,
                name: user.name,
                username: user.username,
                phone: user.phone,
                email: user.email,
                role: user.role,
                permissions: user.permissions || [],
                officeId: user.officeId,
                locationAccessMode: user.locationAccessMode || "offices_only",
                vehicleType: user.vehicleType || "",
                fuelRatePerKm: Number(user.fuelRatePerKm) || 0,
            },
        });
    } catch (error) {
        console.error("User login error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   GET /api/users/me
// @desc    Get current logged in user details including locationAccessMode
// @access  User / Admin
router.get("/me", userAuth, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select("-password");
        if (!user) {
            // Also check Admin collection if user is an admin
            const Admin = require("../models/Admin");
            const admin = await Admin.findById(req.user._id);
            if (admin) {
                return res.json({
                    id: admin._id,
                    name: admin.username,
                    username: admin.username,
                    role: "admin",
                    locationAccessMode: "global",
                });
            }
            return res.status(404).json({ message: "User not found" });
        }
        res.json({
            id: user._id,
            name: user.name,
            username: user.username,
            phone: user.phone,
            email: user.email,
            role: user.role,
            permissions: user.permissions || [],
            officeId: user.officeId,
            locationAccessMode: user.locationAccessMode || "offices_only",
            vehicleType: user.vehicleType || "",
            fuelRatePerKm: Number(user.fuelRatePerKm) || 0,
        });
    } catch (err) {
        console.error("User /me error:", err);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   POST /api/users/impersonate
// @desc    Admin impersonates an office user
// @access  Admin
router.post("/impersonate", adminAuth, async (req, res) => {
    try {
        const { userId } = req.body;
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const token = jwt.sign(
            { id: user._id, role: user.role },
            process.env.JWT_SECRET || "your_super_secret_jwt_key_here_make_it_long_and_complex",
            { expiresIn: "7d" }
        );

        res.json({
            token,
            user: {
                id: user._id,
                name: user.name,
                username: user.username,
                phone: user.phone,
                role: user.role,
                permissions: user.permissions,
                officeId: user.officeId,
                impersonated: true,
            },
        });
    } catch (error) {
        console.error("Impersonation error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// @route   GET /api/users/tasks
// @desc    Get assigned tasks for the logged in user
// @access  User (Rider/Agent)
router.get("/tasks", userAuth, async (req, res) => {
    try {
        const tasks = await Booking.find({
            assignedRider: req.user._id,
            status: { $nin: ["delivered", "cancelled"] }
        }).sort({ createdAt: -1 });

        res.json(tasks);
    } catch (error) {
        console.error("Fetch tasks error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

/**
 * @route   PUT /api/users/tasks/:id/action
 * @desc    Update task status (picked, delivered, etc)
 * @access  User (Rider/Agent)
 */
router.put("/tasks/:id/action", userAuth, async (req, res) => {
    try {
        const { action, reason } = req.body;
        const booking = await Booking.findOne({
            _id: req.params.id,
            assignedRider: req.user._id
        });

        if (!booking) {
            return res.status(404).json({ message: "Task not found or not assigned to you" });
        }

        // Map actions to statuses
        if (action === "picked") {
            booking.status = "picked";
        } else if (action === "delivered") {
            booking.status = "delivered";
        } else if (action === "empty_box_delivered") {
            booking.status = "empty_box_delivered";
            booking.emptyBoxDelivered = true;
            booking.emptyBoxDeliveredAt = new Date();
        } else if (action === "filled_box_picked") {
            booking.status = "filled_box_picked";
            booking.boxPicked = true;
            booking.boxPickedAt = new Date();
        } else if (action === "cancelled" || action === "rejected") {
            booking.status = "cancelled";
            booking.isRejected = true;
            booking.rejectionReason = reason || "No reason provided";
        }

        const actionLabels = {
            'empty_box_delivered': 'Empty box delivered to student',
            'filled_box_picked': 'Filled box picked from student',
            'picked': 'Package picked up',
            'delivered': 'Package delivered to destination'
        };

        booking.trackingHistory.push({
            status: booking.status,
            location: "Active",
            timestamp: new Date(),
            description: `${actionLabels[action] || ('Task marked as ' + booking.status)} by ${req.user.name}${reason ? ': ' + reason : ''}`
        });

        await booking.save();
        res.json(booking);
    } catch (error) {
        console.error("Task action error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

module.exports = router;
