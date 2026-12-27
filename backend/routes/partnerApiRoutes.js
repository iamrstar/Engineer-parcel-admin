const express = require("express");
const router = express.Router();
const Booking = require("../models/Booking");
const requireApiKey = require("../middleware/apiAuth");

const VALID_PAYMENT_STATUSES = ["pending", "paid", "partial", "failed", "refunded"];

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePaymentMethod(raw) {
    if (raw === undefined || raw === null || raw === "") return undefined;
    const val = String(raw).trim().toLowerCase();
    if (["cod", "cash", "cash on delivery", "cash_on_delivery"].includes(val)) return "COD";
    if (["online", "prepaid", "upi", "card", "netbanking", "wallet"].includes(val)) return "online";
    return null;
}

function normalizePaymentStatus(raw) {
    if (raw === undefined || raw === null || raw === "") return undefined;
    const val = String(raw).trim().toLowerCase();
    if (VALID_PAYMENT_STATUSES.includes(val)) return val;
    return null;
}

function buildPartnerOrderQuery(trackingId, partnerId) {
    const idRegex = new RegExp(`^${escapeRegex(String(trackingId).trim())}$`, "i");
    return {
        $and: [
            {
                $or: [
                    { bookingId: idRegex },
                    { trackingId: idRegex },
                    { vendorTrackingId: idRegex },
                ],
            },
            {
                $or: [
                    { vendorId: partnerId },
                    { partnerId: partnerId },
                ],
            },
        ],
    };
}

function formatPaymentSnapshot(booking) {
    return {
        customerPayment: {
            paymentMethod: booking.paymentMethod || "COD",
            paymentStatus: booking.paymentStatus || "pending",
            customerAmount: Number(booking.customerAmount || booking.codAmount || 0),
            codAmount: Number(booking.codAmount || booking.customerAmount || 0),
            amountReceived: Number(booking.amountReceived || 0),
        },
        partnerBilling: {
            basePrice: Number(booking.pricing?.basePrice || booking.pricing?.totalAmount || 0),
            packagingCharge: Number(booking.pricing?.packagingCharge || 0),
            tax: Number(booking.pricing?.tax || 0),
            totalAmount: Number(booking.pricing?.totalAmount || 0),
            paymentStatus: booking.vendorPaymentStatus || "Pending",
            paidAmount: Number(booking.vendorPaidAmount || 0),
            paymentMethod: booking.vendorPaymentMethod || null,
            paymentDate: booking.vendorPaymentDate || null,
        },
    };
}

// POST /api/v1/partners/orders - Create a new order
router.post("/orders", requireApiKey, async (req, res) => {
    try {
        const partner = req.partner;
        const {
            senderDetails,
            receiverDetails,
            packageDetails,
            serviceType,
            paymentMethod,
            paymentStatus,
            customerAmount,
            codAmount,
            amountReceived,
            notes,
        } = req.body;

        if (!senderDetails || !receiverDetails) {
            return res.status(400).json({ error: "senderDetails and receiverDetails are required" });
        }

        // Validate & normalize customer-end payment fields
        let resolvedMethod = "online";
        if (paymentMethod !== undefined) {
            resolvedMethod = normalizePaymentMethod(paymentMethod);
            if (!resolvedMethod) {
                return res.status(400).json({
                    error: "Invalid paymentMethod. Allowed values: 'COD', 'online', 'prepaid'",
                });
            }
        }

        let resolvedStatus = "pending";
        if (paymentStatus !== undefined) {
            resolvedStatus = normalizePaymentStatus(paymentStatus);
            if (!resolvedStatus) {
                return res.status(400).json({
                    error: `Invalid paymentStatus. Allowed values: ${VALID_PAYMENT_STATUSES.join(", ")}`,
                });
            }
        }

        const rawCustomerAmt = customerAmount !== undefined ? customerAmount : codAmount;
        const resolvedCustomerAmount = rawCustomerAmt !== undefined ? Number(rawCustomerAmt) : 0;
        if (Number.isNaN(resolvedCustomerAmount) || resolvedCustomerAmount < 0) {
            return res.status(400).json({ error: "customerAmount / codAmount must be a non-negative number" });
        }

        const resolvedCodAmount = codAmount !== undefined
            ? Number(codAmount)
            : (resolvedMethod === "COD" ? resolvedCustomerAmount : 0);
        if (Number.isNaN(resolvedCodAmount) || resolvedCodAmount < 0) {
            return res.status(400).json({ error: "codAmount must be a non-negative number" });
        }

        let resolvedAmountReceived = amountReceived !== undefined ? Number(amountReceived) : 0;
        if (Number.isNaN(resolvedAmountReceived) || resolvedAmountReceived < 0) {
            return res.status(400).json({ error: "amountReceived must be a non-negative number" });
        }
        if (resolvedStatus === "paid" && amountReceived === undefined && resolvedCustomerAmount > 0) {
            resolvedAmountReceived = resolvedCustomerAmount;
        }

        let weight = packageDetails?.weight || 0;
        if (packageDetails?.weightUnit === "g") {
            weight = weight / 1000;
        }
        let chargeable = Math.ceil(weight);
        if (chargeable < 1) chargeable = 1;

        const partnerTotalAmount = Math.round(chargeable * (partner.pricePerKg || 0) * 100) / 100;

        const booking = new Booking({
            serviceType: serviceType || "express",
            senderDetails,
            receiverDetails,
            packageDetails: {
                ...packageDetails,
                chargeableWeight: chargeable,
                chargeableWeightUnit: "kg",
            },
            pricing: {
                basePrice: partnerTotalAmount,
                packagingCharge: 0,
                tax: 0,
                discount: 0,
                totalAmount: partnerTotalAmount,
            },
            isVendorBooking: true,
            partnerId: partner.partnerId,
            partnerName: partner.name,
            vendorId: partner.partnerId,
            vendorName: partner.name,
            paymentMethod: resolvedMethod,
            paymentStatus: resolvedStatus,
            customerAmount: resolvedCustomerAmount,
            codAmount: resolvedCodAmount,
            amountReceived: resolvedAmountReceived,
            notes: notes || "",
            bookingSource: "api",
        });

        const newBooking = await booking.save();

        res.status(201).json({
            success: true,
            trackingId: newBooking.bookingId,
            status: newBooking.status,
            message: "Order created successfully",
            ...formatPaymentSnapshot(newBooking),
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// PATCH / PUT /api/v1/partners/orders/:trackingId/payment - Update customer-end payment details
const handleUpdateCustomerPayment = async (req, res) => {
    try {
        const partner = req.partner;
        const { trackingId } = req.params;
        const { paymentMethod, paymentStatus, customerAmount, codAmount, amountReceived } = req.body;

        if (
            paymentMethod === undefined &&
            paymentStatus === undefined &&
            customerAmount === undefined &&
            codAmount === undefined &&
            amountReceived === undefined
        ) {
            return res.status(400).json({
                error: "Provide at least one field to update: paymentMethod, paymentStatus, customerAmount, codAmount, amountReceived",
            });
        }

        const booking = await Booking.findOne(buildPartnerOrderQuery(trackingId, partner.partnerId));
        if (!booking) {
            return res.status(404).json({ error: "Order not found or you don't have permission to update it" });
        }

        if (paymentMethod !== undefined) {
            const normalizedMethod = normalizePaymentMethod(paymentMethod);
            if (!normalizedMethod) {
                return res.status(400).json({
                    error: "Invalid paymentMethod. Allowed values: 'COD', 'online', 'prepaid'",
                });
            }
            booking.paymentMethod = normalizedMethod;
        }

        if (paymentStatus !== undefined) {
            const normalizedStatus = normalizePaymentStatus(paymentStatus);
            if (!normalizedStatus) {
                return res.status(400).json({
                    error: `Invalid paymentStatus. Allowed values: ${VALID_PAYMENT_STATUSES.join(", ")}`,
                });
            }
            booking.paymentStatus = normalizedStatus;
        }

        if (customerAmount !== undefined) {
            const num = Number(customerAmount);
            if (Number.isNaN(num) || num < 0) {
                return res.status(400).json({ error: "customerAmount must be a non-negative number" });
            }
            booking.customerAmount = num;
            if (codAmount === undefined && booking.paymentMethod === "COD") {
                booking.codAmount = num;
            }
        }

        if (codAmount !== undefined) {
            const num = Number(codAmount);
            if (Number.isNaN(num) || num < 0) {
                return res.status(400).json({ error: "codAmount must be a non-negative number" });
            }
            booking.codAmount = num;
            if (customerAmount === undefined) {
                booking.customerAmount = num;
            }
        }

        if (amountReceived !== undefined) {
            const num = Number(amountReceived);
            if (Number.isNaN(num) || num < 0) {
                return res.status(400).json({ error: "amountReceived must be a non-negative number" });
            }
            booking.amountReceived = num;
        } else if (booking.paymentStatus === "paid" && Number(booking.amountReceived || 0) === 0 && Number(booking.customerAmount || booking.codAmount || 0) > 0) {
            booking.amountReceived = Number(booking.customerAmount || booking.codAmount || 0);
        }

        await booking.save();

        const io = req.app.get("socketio");
        if (io) {
            io.emit("payment_update", {
                bookingIds: [booking._id],
                paymentStatus: booking.paymentStatus,
                paymentMethod: booking.paymentMethod,
            });
        }

        res.json({
            success: true,
            trackingId: booking.bookingId,
            message: "Customer payment details updated successfully",
            ...formatPaymentSnapshot(booking),
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

router.patch("/orders/:trackingId/payment", requireApiKey, handleUpdateCustomerPayment);
router.put("/orders/:trackingId/payment", requireApiKey, handleUpdateCustomerPayment);

// GET /api/v1/partners/orders/:trackingId/track - Track an order
router.get("/orders/:trackingId/track", requireApiKey, async (req, res) => {
    try {
        const partner = req.partner;
        const trackingId = req.params.trackingId;

        const booking = await Booking.findOne(buildPartnerOrderQuery(trackingId, partner.partnerId));

        if (!booking) {
            return res.status(404).json({ error: "Order not found or you don't have permission to track it" });
        }

        res.json({
            success: true,
            trackingId: booking.bookingId,
            courierName: booking.courierName || null,
            courierTrackingId: booking.vendorTrackingId || null,
            status: booking.status,
            currentLocation: booking.currentLocation,
            trackingHistory: booking.trackingHistory,
            estimatedDelivery: booking.estimatedDelivery,
            ...formatPaymentSnapshot(booking),
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
