const express = require("express");
const router = express.Router();
const Booking = require("../models/Booking");
const Razorpay = require("razorpay");
const { generateReceiptPDF } = require("../utils/pdfService");
const sendEmail = require("../utils/sendEmail");
const authMiddleware = require("../middleware/auth");
const User = require("../models/User");
const { getActorInfo, buildInitialRoleEntries } = require("../utils/roleAuditLogger");
const { parseBookingDateInput } = require("../utils/bookingDateHelpers");

// Initialize Razorpay
let razorpay;
if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
  razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

const multer = require("multer");
const path = require("path");
const fs = require("fs");

const uploadDir = path.join(__dirname, "../uploads/payments");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "payment-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const uploadPaymentProof = multer({
  storage: storage,
  limits: { fileSize: 100 * 1024 },
});

// Create Manual Booking
router.post("/", authMiddleware, uploadPaymentProof.single("paymentProof"), async (req, res) => {
  try {
    // Because we are using multipart/form-data, req.body will have strings.
    // We might need to parse JSON fields if the frontend sends them as JSON strings.
    const bodyData = req.body.payload ? JSON.parse(req.body.payload) : req.body;
    
    const {
      bookingId, // optional
      serviceType,
      senderDetails,
      receiverDetails,
      billingDetails,
      packageDetails, // full object aa raha frontend se
      pickupPincode,
      deliveryPincode,
      pickupDate,
      bookingDate,
      pickupSlot,
      deliveryDate,
      status,
      currentLocation,
      parcelImage,
      couponCode,
      couponDiscount,
      insuranceRequired,
      pricing,
      estimatedDelivery,
      paymentStatus,
      paymentMethod,
      notes,
      isVendorBooking = false,
      vendorId = null,
      vendorName = null,
      vendorTrackingId = null,
      partnerId = null,
      partnerName = null,
      courierName = null,
      bookingSource = "Manual",
      shiftingDetails,
      sendPaymentLink = true,
      createdBy = null,
      amountReceived = 0,
      salesAgent = null,
      handlingAgent = null,
      packagingAgent = null,
      trackingAgent = null,
      leadId = null,
    } = bodyData;

    // Required fields check
    if (!serviceType || !senderDetails || !receiverDetails) {
      return res.status(400).json({ error: "Missing required booking fields." });
    }

    // Resolve Corporate Partner & Courier distinctions
    const courierKeywords = ["bluedart", "dtdc", "delhivery", "safe express", "safex", "india post", "i carry", "icarry", "icl", "carry"];
    const isCourier = (str) => courierKeywords.some(c => (str || "").toLowerCase().includes(c));

    let finalCourierName = courierName || (isCourier(vendorName) ? vendorName : null);
    let finalPartnerId = partnerId || (isVendorBooking && vendorId && !isCourier(vendorId) ? vendorId : null);
    let finalPartnerName = partnerName || (!isCourier(vendorName) && isVendorBooking ? vendorName : null);

    if (finalPartnerId && !finalPartnerName) {
      try {
        const Partner = require("../models/Partner");
        const pDoc = await Partner.findOne({ partnerId: finalPartnerId }).lean();
        if (pDoc) finalPartnerName = pDoc.name;
      } catch (e) {}
    }

    // ✅ Validate if vendorTrackingId (Docket ID) is already in use
    if (vendorTrackingId) {
      const trackingIdStr = vendorTrackingId.toString().trim();
      
      const existingBookingWithDocket = await Booking.findOne({ vendorTrackingId: trackingIdStr });
      if (existingBookingWithDocket) {
        return res.status(400).json({ error: `Docket ID ${trackingIdStr} is already associated with another booking (${existingBookingWithDocket.bookingId}).` });
      }

      const DocketInventory = require("../models/DocketInventory");
      const existingDocket = await DocketInventory.findOne({ docketId: trackingIdStr });
      if (existingDocket && existingDocket.status === "used") {
        return res.status(400).json({ error: `Docket ID ${trackingIdStr} is already marked as used in the inventory.` });
      }
    }

    // Look up EDL and KM for the delivery pincode
    let edl = 0;
    let km = 0;
    try {
      const Pincode = require("../models/Pincode");
      const pinData = await Pincode.findOne({ pincode: deliveryPincode || receiverDetails.pincode });
      if (pinData) {
        edl = pinData.edl || 0;
        km = pinData.km || 0;
      }
    } catch (pinErr) {
      console.error("Error fetching pincode data for manual booking:", pinErr);
    }

    // Sanitize manual bookingId: only use if explicitly provided with alphanumeric content
    const cleanBookingId = (bookingId && typeof bookingId === 'string' && bookingId.replace(/^EP/i, '').trim().length > 0)
      ? bookingId.trim().toUpperCase()
      : undefined;

    const normalizeAgentId = (val) => {
      if (!val || val === "none" || val === "None") return null;
      const id = typeof val === "object" ? val._id : val;
      return id ? id : null;
    };

    let resolvedSalesAgent = isVendorBooking ? null : normalizeAgentId(salesAgent);
    let resolvedHandlingAgent = isVendorBooking ? null : normalizeAgentId(handlingAgent);
    const resolvedPackagingAgent = isVendorBooking ? null : normalizeAgentId(packagingAgent);
    const resolvedTrackingAgent = isVendorBooking ? null : normalizeAgentId(trackingAgent);

    let linkedLeadDoc = null;
    if (leadId) {
      try {
        const Lead = require("../models/Lead");
        linkedLeadDoc = await Lead.findById(leadId);
        if (linkedLeadDoc && !isVendorBooking) {
          if (!resolvedSalesAgent) {
            resolvedSalesAgent =
              linkedLeadDoc.leadGeneratedBy ||
              (linkedLeadDoc.createdByModel === "User" ? linkedLeadDoc.createdBy : null) ||
              (linkedLeadDoc.acceptedByModel === "User" ? linkedLeadDoc.acceptedBy : null) ||
              (linkedLeadDoc.assignedToModel === "User" ? linkedLeadDoc.assignedTo : null);
          }
          if (!resolvedHandlingAgent) {
            resolvedHandlingAgent =
              (req.user ? req.user.id : null) ||
              (linkedLeadDoc.assignedToModel === "User" ? linkedLeadDoc.assignedTo : null);
          }
        }
      } catch (e) {}
    }

    const actor = getActorInfo(req);
    const initialRoleHistory = isVendorBooking
      ? []
      : await buildInitialRoleEntries({
          UserModel: User,
          assignedRoles: {
            salesAgent: resolvedSalesAgent,
            handlingAgent: resolvedHandlingAgent,
            packagingAgent: resolvedPackagingAgent,
            trackingAgent: resolvedTrackingAgent,
          },
          actor,
          sourceLabel: leadId ? "from Lead Conversion" : "at booking creation",
        });

    const parsedBookingDate = parseBookingDateInput(bookingDate);
    const hasPartner = Boolean(isVendorBooking || finalPartnerId || finalPartnerName);

    // Manual Booking create karo
    const newBooking = new Booking({
      bookingId: cleanBookingId,
      adminCreated: Boolean(cleanBookingId),
      serviceType,
      senderDetails,
      receiverDetails,
      billingDetails,
      edl,
      km,
      packageDetails: packageDetails ? {
        weight: packageDetails.weight || 0,
        weightUnit: packageDetails.weightUnit || "g",
        volumetricWeight: packageDetails.volumetricWeight || 0,
        chargeableWeight: packageDetails.chargeableWeight || 0,
        chargeableWeightUnit: packageDetails.chargeableWeightUnit || "kg",
        dimensions: packageDetails.dimensions || [],
        description: packageDetails.description || "",
        value: packageDetails.value || 0,
        fragile: packageDetails.fragile || false,
      } : { weight: 0 },
      shiftingDetails,
      pickupPincode,
      deliveryPincode,
      pickupDate,
      bookingDate,
      pickupSlot,
      deliveryDate,
      status,
      currentLocation,
      parcelImage,
      couponCode,
      couponDiscount,
      insuranceRequired,
      pricing,
      estimatedDelivery,
      paymentStatus,
      paymentMethod,
      amountReceived: Number(amountReceived) || 0,
      paymentProof: req.file ? `/uploads/payments/${req.file.filename}` : undefined,
      notes,
      isVendorBooking: hasPartner,
      partnerId: finalPartnerId,
      partnerName: finalPartnerName,
      courierName: finalCourierName,
      vendorId: finalPartnerId || vendorId,
      vendorName: finalCourierName || finalPartnerName || vendorName,
      vendorTrackingId,
      bookingDate: parsedBookingDate || new Date(),
      partnerAssignedAt: hasPartner ? new Date() : null,
      bookingSource,
      officeId: req.user ? req.user.officeId : (req.admin ? req.admin.officeId : req.body.officeId),
      createdBy: req.user ? req.user.id : (req.admin ? req.admin.id : null),
      salesAgent: resolvedSalesAgent,
      handlingAgent: resolvedHandlingAgent,
      packagingAgent: resolvedPackagingAgent,
      trackingAgent: resolvedTrackingAgent,
      roleChangesHistory: initialRoleHistory,
      leadId: leadId || null,
      leadName: senderDetails?.name || "",
      leadPhone: senderDetails?.phone || "",
    });

    await newBooking.save();

    // If this booking was created from a converted lead, link EP ID and mark lead Converted
    if (leadId) {
      try {
        const Lead = require("../models/Lead");
        const leadDoc = linkedLeadDoc || await Lead.findById(leadId);
        if (leadDoc) {
          leadDoc.status = "Converted";
          leadDoc.convertedToBookingId = newBooking.bookingId;
          leadDoc.convertedBooking = newBooking._id;
          leadDoc.convertedAt = new Date();
          leadDoc.convertedBy = resolvedHandlingAgent || (req.user ? req.user.id : (req.admin ? req.admin.id : null));
          leadDoc.convertedByModel = resolvedHandlingAgent || req.user ? "User" : "Admin";
          leadDoc.convertedByName = req.user ? (req.user.name || req.user.username) : (req.admin ? (req.admin.name || req.admin.username) : "Staff");
          leadDoc.remarks.push({
            type: "status_change",
            text: `🎉 Lead converted to Order! Associated EP ID: ${newBooking.bookingId}`,
            authorName: req.user ? (req.user.name || req.user.username) : "Staff",
            authorRole: req.user?.role || "staff",
            createdAt: new Date()
          });
          await leadDoc.save();
          console.log(`✅ Successfully linked Lead ${leadId} with new Booking ${newBooking.bookingId}`);
        }
      } catch (leadLinkErr) {
        console.error("Failed to link lead to booking:", leadLinkErr);
      }
    }

    // If docket ID (vendorTrackingId) is used, mark it as "used" in inventory
    if (vendorTrackingId) {
      try {
        const DocketInventory = require("../models/DocketInventory");
        await DocketInventory.updateOne(
          { docketId: vendorTrackingId },
          { 
            $set: { 
              status: "used", 
              usedBy: newBooking._id, 
              epId: newBooking.bookingId,
              usedAt: new Date(),
              assignedBy: req.user ? req.user.id : null,
              assignedByOffice: req.user ? req.user.officeId : null
            } 
          }
        );
      } catch (docketErr) {
        console.error("Failed to update docket status:", docketErr);
      }
    }

    // Increment Coupon Usage Count if code exists
    if (newBooking.couponCode) {
      try {
        const Coupon = require("../models/Coupon");
        await Coupon.updateOne(
          { code: newBooking.couponCode.toUpperCase() },
          { $inc: { usedCount: 1 } }
        );
        console.log(`✅ Coupon ${newBooking.couponCode} usage incremented (Manual)`);
      } catch (couponErr) {
        console.error("Failed to increment coupon count (Manual):", couponErr);
      }
    }

    // Auto-create a completed task for the staff member who created this booking
    if (createdBy) {
      try {
        const Task = require("../models/Task");
        await Task.create({
          title: "Created Manual Booking",
          description: `Booking ID: ${newBooking.bookingId} - ${newBooking.senderDetails.name} to ${newBooking.receiverDetails.name}`,
          type: "general",
          assignedTo: createdBy,
          status: "completed",
          completedAt: new Date(),
          completionNote: `Auto-completed upon manual booking creation. Booking ID: ${newBooking.bookingId}`,
          bookings: [newBooking._id],
        });
      } catch (taskErr) {
        console.error("Failed to create task for manual booking:", taskErr);
      }
    }

    // Check Office Mail Service Status
    let shouldSendEmail = true;
    if (newBooking.officeId) {
      try {
        const Office = require("../models/Office");
        const office = await Office.findById(newBooking.officeId);
        if (office && office.enableMailService === false) {
          shouldSendEmail = false;
        }
      } catch (err) {
        console.error("Error checking office mail service:", err);
      }
    }

    // Generate Razorpay Payment Link if amount > 0 and sendPaymentLink is true
    if (newBooking.pricing?.totalAmount > 0 && razorpay && sendPaymentLink) {
      try {
        const paymentLink = await razorpay.paymentLink.create({
          amount: newBooking.pricing.totalAmount * 100, // Paise
          currency: "INR",
          accept_partial: false,
          description: `Payment for Shipment ${newBooking.bookingId}`,
          customer: {
            name: newBooking.senderDetails.name,
            email: newBooking.senderDetails.email || "info@engineersparcel.com",
            contact: /^(\d)\1{9}$/.test(newBooking.senderDetails.phone) ? "" : (newBooking.senderDetails.phone || "")
          },
          notify: { sms: shouldSendEmail, email: shouldSendEmail },
          reminder_enable: true,
          notes: {
            bookingId: newBooking.bookingId,
          }
        });

        if (paymentLink) {
          await Booking.findByIdAndUpdate(newBooking._id, { $set: { paymentLink: paymentLink.short_url } }, { runValidators: false });
        }
      } catch (razorpayErr) {
        console.error("Razorpay Link Error (Manual):", razorpayErr);
      }
    }

    // Automated Email Receipt with PDF Attachment
    if (newBooking.senderDetails.email && shouldSendEmail) {
      try {
        const amount = newBooking.pricing?.totalAmount || 0;
        const pricing = newBooking.pricing || {};

        // Generate PDF Buffer
        let pdfBuffer = null;
        try {
          pdfBuffer = await generateReceiptPDF(newBooking);
        } catch (pdfErr) {
          console.error("PDF Generation Error (Manual):", pdfErr);
        }

        const emailHtml = `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
            <div style="background-color: #f97316; color: white; padding: 30px 20px; text-align: center;">
              <h1 style="margin: 0; font-size: 24px; letter-spacing: 1px;">Order Confirmed!</h1>
            </div>
            <div style="padding: 30px; line-height: 1.6;">
              <p style="font-size: 16px;">Dear <strong>${newBooking.senderDetails.name}</strong>,</p>
              <p style="font-size: 16px; color: #475569;">We are pleased to inform you that <strong>your order is confirmed with us</strong>.</p>
              
              <div style="background-color: #f8fafc; border-radius: 8px; padding: 20px; margin: 25px 0; border: 1px solid #f1f5f9;">
                <p style="margin: 0 0 10px 0; font-size: 14px; color: #64748b; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">Tracking Information</p>
                <p style="margin: 0; font-size: 18px; color: #1e293b;">Tracking ID: <span style="font-family: monospace; font-weight: bold; color: #ea580c;">${newBooking.bookingId}</span></p>
              </div>

              <div style="text-align: center; margin: 35px 0;">
                <p style="color: #64748b; margin-bottom: 5px; font-size: 14px;">Total Payable Amount</p>
                <h1 style="color: #ea580c; font-size: 36px; margin: 0;">₹${amount}</h1>
              </div>

              ${newBooking.paymentLink ? `
              <div style="background: #fff7ed; border: 1px solid #fed7aa; padding: 25px; border-radius: 10px; text-align: center; margin-bottom: 30px;">
                <p style="margin: 0 0 15px 0; color: #9a3412; font-weight: 500;">Complete your payment securely via Razorpay</p>
                <a href="${newBooking.paymentLink}" style="background-color: #f97316; color: white; padding: 14px 35px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; font-size: 16px; box-shadow: 0 4px 10px rgba(249, 115, 22, 0.2);">PAY NOW</a>
                <p style="margin: 15px 0 0 0; font-size: 12px; color: #9a3412; opacity: 0.8;">Supports UPI, Debit/Credit Cards, and Netbanking</p>
              </div>
              ` : ''}

              <div style="border-top: 1px solid #e2e8f0; padding-top: 20px;">
                <p style="margin: 0 0 10px 0; font-size: 14px; font-weight: bold; color: #475569;">Price Breakdown:</p>
                <table style="width: 100%; font-size: 14px; color: #64748b;">
                  <tr><td>Base Price</td><td style="text-align: right;">₹${pricing.basePrice || 0}</td></tr>
                  <tr><td>Additional Charges</td><td style="text-align: right;">₹${pricing.additionalCharges || 0}</td></tr>
                  <tr><td>Tax (GST)</td><td style="text-align: right;">₹${pricing.tax || 0}</td></tr>
                  <tr style="color: #1e293b; font-weight: bold; font-size: 16px;">
                    <td style="padding-top: 10px;">Total</td>
                    <td style="text-align: right; padding-top: 10px; color: #ea580c;">₹${amount}</td>
                  </tr>
                </table>
              </div>
              
              <p style="font-size: 13px; color: #94a3b8; margin-top: 30px; font-style: italic; text-align: center;">
                Please find your formal e-receipt attached as a PDF for your records.
              </p>
            </div>
            <div style="background-color: #f1f5f9; padding: 20px; text-align: center; font-size: 12px; color: #64748b;">
              <p style="margin: 0 0 5px 0;"><strong>Engineers Parcel & Haul Pvt Ltd</strong></p>
              <p style="margin: 0;">www.engineersparcel.in | info@engineersparcel.in</p>
              <p style="margin: 10px 0 0 0; opacity: 0.7;">&copy; 2026 Engineers Parcel. All rights reserved.</p>
            </div>
          </div>
        `;

        await sendEmail({
          to: newBooking.senderDetails.email,
          subject: `Booking Confirmation - ${newBooking.bookingId}`,
          html: emailHtml,
          invoicePath: pdfBuffer, // Pass buffer here
          bookingId: newBooking.bookingId
        });
      } catch (emailErr) {
        console.error("Manual Booking Email Error:", emailErr);
      }
    }

    res.status(201).json({
      message: "Manual booking created successfully.",
      booking: newBooking,
    });
  } catch (error) {
    console.error("Manual booking error:", error);
    res.status(500).json({ error: "Failed to create manual booking." });
  }
});

module.exports = router;
