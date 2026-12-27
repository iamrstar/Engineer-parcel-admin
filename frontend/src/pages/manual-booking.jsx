"use client";
import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import toast from "react-hot-toast";
import { User, CheckCircle2, X, Search, Building, Phone, Mail, MapPin, RefreshCw, Sparkles, ArrowRight, Package } from "lucide-react";

export default function ManualBooking() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const fromLead = location.state?.fromLead || location.state?.lead;
  const isAdmin = user && (!user.role || user.role.toLowerCase() === 'admin' || user.role.toLowerCase() === 'main_admin');
  const [step, setStep] = useState(1);
  const [showPaymentLinkModal, setShowPaymentLinkModal] = useState(false);
  const [formData, setFormData] = useState({
    leadId: fromLead?._id || "",
    pickupPincode: "",
    deliveryPincode: "",
    serviceType: "Surface",
    actualWeight: "",
    chargeableWeight: "",
    weightUnit: "kg",
    chargeableWeightUnit: "kg",
    dimensions: [{ length: "", width: "", height: "", actualWeight: "", chargeableWeight: "" }],
    boxQuantity: 1,
    goodsDescription: "",
    declaredValue: "",
    senderName: "",
    senderPhone: "",
    senderEmail: "",
    senderAddress: "",
    senderAddress2: "",
    senderCity: "",
    senderState: "",
    senderLandmark: "",
    receiverName: "",
    receiverPhone: "",
    receiverEmail: "",
    receiverAddress: "",
    receiverAddress2: "",
    receiverCity: "",
    receiverState: "",
    receiverLandmark: "",
    bookingId: "",
    deliveryStatus: "confirmed",
    bookingDate: new Date().toISOString().split("T")[0],
    pickupDate: new Date().toISOString().split("T")[0],
    pickupSlot: "Anytime",
    insuranceRequired: true,
    fragile: false,
    premiumItemType: "",
    otherPremiumItem: "",
    notes: "",
    totalAmount: "",
    isWithoutGST: false,
    isVendorBooking: false,
    vendorId: "",
    vendorName: "",
    otherVendorName: "",
    vendorTrackingId: "",
    billTo: "Sender",
    billingName: "",
    billingPhone: "",
    billingAddress: "",
    vehicleType: "",
    shiftingItems: "",
    senderFloor: "Ground",
    receiverFloor: "Ground",
    liftAvailable: false,
    laborRequired: false,
    officeId: "",
    paymentStatus: "pending",
    amountReceived: "",
    vendorBranch: "",
    vendorSeries: "",
    salesAgent: user?._id || user?.id || "",
    handlingAgent: user?._id || user?.id || "",
    packagingAgent: user?._id || user?.id || "",
    trackingAgent: user?._id || user?.id || "",
  });
  const [paymentProof, setPaymentProof] = useState(null);
  const [generatedId, setGeneratedId] = useState("");
  const [isManualId, setIsManualId] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isOffice2 = user?.name?.toLowerCase().includes("office 2") || user?.officeId?.name?.toLowerCase().includes("office 2");

  const [pincodeStatus, setPincodeStatus] = useState({
    pickup: { available: null, isEDL: false, edl: 0 },
    drop: { available: null, isEDL: false, edl: 0 }
  });
  const [vendorSearch, setVendorSearch] = useState("");
  const [vendorResults, setVendorResults] = useState([]);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [isSearchingVendors, setIsSearchingVendors] = useState(false);
  const [selectedVendorDetails, setSelectedVendorDetails] = useState(null);
  const vendorDropdownRef = useRef(null);
  const [offices, setOffices] = useState([]);
  const [staff, setStaff] = useState([]);

  // Close vendor dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (vendorDropdownRef.current && !vendorDropdownRef.current.contains(event.target)) {
        setShowVendorDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isAdmin) {
      fetchOffices();
    }
    fetchStaff();
  }, [user]);

  // Pre-fill customer details and sales attribution if navigated from a converted Lead
  useEffect(() => {
    if (fromLead) {
      const getId = (val) => (val && typeof val === "object" ? val._id : val) || "";
      const leadGenId =
        getId(fromLead.leadGeneratedBy) ||
        (fromLead.createdByModel === "User" ? getId(fromLead.createdBy) : "") ||
        getId(fromLead.acceptedBy) ||
        getId(fromLead.assignedTo) ||
        "";
      const assignedId = getId(fromLead.assignedTo);
      const staffUserId = !isAdmin ? (user?._id || user?.id || "") : "";
      const converterId = staffUserId || assignedId || leadGenId || "";

      setFormData(prev => ({
        ...prev,
        leadId: fromLead._id,
        senderName: fromLead.name && fromLead.name !== 'Guest Lead' ? fromLead.name : prev.senderName,
        senderPhone: fromLead.phone || prev.senderPhone,
        senderEmail: fromLead.email || prev.senderEmail,
        senderCity: fromLead.pickupCity || prev.senderCity,
        receiverCity: fromLead.deliveryCity || prev.receiverCity,
        actualWeight: fromLead.estimatedWeight || prev.actualWeight,
        chargeableWeight: fromLead.estimatedWeight || prev.chargeableWeight,
        goodsDescription: fromLead.details?.requirement || fromLead.details?.message || prev.goodsDescription,
        notes: fromLead.notes ? `Lead Notes: ${fromLead.notes}` : prev.notes,
        // Lead Generator gets Lead Generation attribution (20% if split, 40% if also converter)
        salesAgent: leadGenId || prev.salesAgent,
        handlingAgent: converterId || prev.handlingAgent,
      }));
      toast.success(`Pre-filled from Lead: ${fromLead.name || fromLead.phone}`);
    }
  }, [fromLead]);

  const fetchStaff = async () => {
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        // Filter to show internal staff/agents
        setStaff(data.filter(u => u.role === "admin" || u.role === "office_admin" || u.role === "agent" || u.role === "staff"));
      }
    } catch (err) {
      console.error("Failed to fetch staff", err);
    }
  };

  const fetchOffices = async () => {
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/offices`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setOffices(data);
    } catch (err) {
      console.error("Failed to fetch offices", err);
    }
  };

  const searchVendors = async (query = "") => {
    setIsSearchingVendors(true);
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const url = query && query.trim()
        ? `${import.meta.env.VITE_API_URL}/api/partners/search/${encodeURIComponent(query.trim())}`
        : `${import.meta.env.VITE_API_URL}/api/partners/search`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setVendorResults(Array.isArray(data) ? data : []);
        setShowVendorDropdown(true);
      }
    } catch (err) {
      console.error("Error searching vendors:", err);
    } finally {
      setIsSearchingVendors(false);
    }
  };

  const fetchNextDocket = async (vendor, series = "") => {
    if (!vendor) return;
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      let url = `${import.meta.env.VITE_API_URL}/api/dockets/next/${encodeURIComponent(vendor)}`;
      if (series) {
        url += `?startsWith=${series}`;
      }
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFormData(prev => ({ ...prev, vendorTrackingId: data.docketId }));
      } else {
        setFormData(prev => ({ ...prev, vendorTrackingId: "" }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const selectVendor = (vendor) => {
    if (!vendor) return;
    const vendorPartnerId = vendor.partnerId || vendor.vendorId || vendor._id || "";
    const vendorPincode = vendor.pincode ? String(vendor.pincode).trim() : "";

    setSelectedVendorDetails(vendor);
    setShowVendorDropdown(false);
    setVendorSearch(vendor.name || "");

    // Automatically fetch and fill ALL sender details from the selected vendor
    setFormData(prev => {
      const newPincode = vendorPincode || prev.pickupPincode;
      return {
        ...prev,
        isVendorBooking: true,
        vendorId: vendorPartnerId,
        // Auto-fetch Sender Details from Vendor
        senderName: vendor.name || "",
        senderPhone: vendor.phone || "",
        senderEmail: vendor.email || "",
        senderAddress: vendor.address || "",
        senderAddress2: vendor.address2 || "",
        senderCity: vendor.city || "",
        senderState: vendor.state || "",
        senderLandmark: vendor.landmark || "",
        pickupPincode: newPincode,
        // If billing is to Sender, update billing details as well
        billingName: prev.billTo === "Sender" ? (vendor.name || "") : prev.billingName,
        billingPhone: prev.billTo === "Sender" ? (vendor.phone || "") : prev.billingPhone,
        billingAddress: prev.billTo === "Sender" ? (vendor.address || "") : prev.billingAddress,
      };
    });

    toast.success(`Sender details auto-fetched for ${vendor.name}!`);

    // Immediately trigger pincode verification if vendor has 6-digit pincode
    if (vendorPincode.length === 6) {
      checkPincode(vendorPincode, 'pickup');
    }
  };

  const clearSelectedVendor = () => {
    setSelectedVendorDetails(null);
    setVendorSearch("");
    setShowVendorDropdown(false);
    setFormData(prev => ({
      ...prev,
      vendorId: "",
      senderName: "",
      senderPhone: "",
      senderEmail: "",
      senderAddress: "",
      senderAddress2: "",
      senderCity: "",
      senderState: "",
      senderLandmark: "",
      pickupPincode: "",
    }));
    setPincodeStatus(prev => ({ ...prev, pickup: { available: null, isEDL: false, edl: 0 } }));
    toast.success("Cleared selected vendor and sender details");
  };

  useEffect(() => {
    if (formData.pickupPincode.length === 6) {
      checkPincode(formData.pickupPincode, 'pickup');
    } else {
      setPincodeStatus(prev => ({ ...prev, pickup: { available: null, isEDL: false, edl: 0 } }));
    }
  }, [formData.pickupPincode]);

  useEffect(() => {
    if (formData.deliveryPincode.length === 6) {
      checkPincode(formData.deliveryPincode, 'drop');
    } else {
      setPincodeStatus(prev => ({ ...prev, drop: { available: null, isEDL: false, edl: 0 } }));
    }
  }, [formData.deliveryPincode]);

  useEffect(() => {
    if (formData.serviceType !== "Shifting") {
      let sumActualInKg = 0;
      let sumChargeableInKg = 0;
      let hasIndividualWeights = false;

      formData.dimensions.forEach(dim => {
        const volInKg = (parseFloat(dim.length) * parseFloat(dim.width) * parseFloat(dim.height)) / 2700 || 0;
        const actInKg = parseFloat(dim.actualWeight) || 0;
        if (actInKg > 0) hasIndividualWeights = true;
        
        sumActualInKg += actInKg;
        
        const manChg = parseFloat(dim.chargeableWeight);
        if (!isNaN(manChg) && manChg > 0) {
           sumChargeableInKg += manChg;
        } else {
           sumChargeableInKg += Math.max(actInKg, volInKg);
        }
      });

      const globalActual = parseFloat(formData.actualWeight) || 0;
      const globalActualInKg = formData.weightUnit === "g" ? globalActual / 1000 : globalActual;
      
      const finalActualInKg = hasIndividualWeights ? sumActualInKg : globalActualInKg;
      
      let finalChargeableInKg = 0;
      if (hasIndividualWeights) {
         finalChargeableInKg = sumChargeableInKg;
      } else {
         const totalVolInKg = formData.dimensions.reduce((acc, dim) => acc + ((parseFloat(dim.length) * parseFloat(dim.width) * parseFloat(dim.height)) / 2700 || 0), 0);
         finalChargeableInKg = Math.max(globalActualInKg, totalVolInKg);
      }

      const displayActual = formData.weightUnit === "g" ? finalActualInKg * 1000 : finalActualInKg;
      const displayChargeable = formData.chargeableWeightUnit === "g" ? finalChargeableInKg * 1000 : finalChargeableInKg;

      setFormData(prev => {
        const updates = {};
        if (hasIndividualWeights && Math.abs(parseFloat(prev.actualWeight || 0) - displayActual) >= 0.001) {
          updates.actualWeight = displayActual % 1 === 0 ? displayActual.toString() : displayActual.toFixed(3);
        }
        if (displayChargeable > 0 && Math.abs(parseFloat(prev.chargeableWeight || 0) - displayChargeable) >= 0.001) {
          updates.chargeableWeight = displayChargeable % 1 === 0 ? displayChargeable.toString() : displayChargeable.toFixed(3);
        }
        return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
      });
    }
  }, [formData.actualWeight, formData.dimensions, formData.serviceType, formData.weightUnit, formData.chargeableWeightUnit]);

  const checkPincode = async (pincode, type) => {
    try {
      const currentToken = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/pincodes?code=${pincode}`, {
        headers: { Authorization: `Bearer ${currentToken}` }
      });
      const data = await res.json();
      setPincodeStatus(prev => ({ 
        ...prev, 
        [type]: { 
          available: data.available, 
          isEDL: data.isEDL || false, 
          edl: data.edl || 0 
        } 
      }));

      if (data.available) {
        if (type === 'pickup') {
          setFormData(prev => ({ ...prev, senderCity: data.city, senderState: data.state }));
        } else {
          setFormData(prev => ({ ...prev, receiverCity: data.city, receiverState: data.state }));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleReset = () => {
    setFormData({
      pickupPincode: "",
      deliveryPincode: "",
      serviceType: "Surface",
      actualWeight: "",
      chargeableWeight: "",
      weightUnit: "kg",
      chargeableWeightUnit: "kg",
      dimensions: [{ length: "", width: "", height: "", actualWeight: "", chargeableWeight: "" }],
      boxQuantity: 1,
      goodsDescription: "",
      declaredValue: "",
      senderName: "",
      senderPhone: "",
      senderEmail: "",
      senderAddress: "",
      senderAddress2: "",
      senderCity: "",
      senderState: "",
      senderLandmark: "",
      receiverName: "",
      receiverPhone: "",
      receiverEmail: "",
      receiverAddress: "",
      receiverAddress2: "",
      receiverCity: "",
      receiverState: "",
      receiverLandmark: "",
      bookingId: "",
      deliveryStatus: "confirmed",
      bookingDate: new Date().toISOString().split("T")[0],
      pickupDate: new Date().toISOString().split("T")[0],
      pickupSlot: "Anytime",
      insuranceRequired: true,
      fragile: false,
      premiumItemType: "",
      otherPremiumItem: "",
      notes: "",
      totalAmount: "",
      isWithoutGST: false,
      isVendorBooking: false,
      vendorId: "",
      vendorName: "",
      otherVendorName: "",
      vendorBranch: "",
      vendorTrackingId: "",
      vehicleType: "",
      shiftingItems: "",
      senderFloor: "Ground",
      receiverFloor: "Ground",
      liftAvailable: false,
      laborRequired: false,
      paymentStatus: "pending",
      amountReceived: "",
      salesAgent: user?._id || user?.id || "",
      handlingAgent: user?._id || user?.id || "",
      packagingAgent: user?._id || user?.id || "",
      trackingAgent: user?._id || user?.id || "",
    });
    setPaymentProof(null);
    setSelectedVendorDetails(null);
    setVendorSearch("");
    setPincodeStatus({ 
      pickup: { available: null, isEDL: false, edl: 0 }, 
      drop: { available: null, isEDL: false, edl: 0 } 
    });
    setStep(1);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => {
      const newState = {
        ...prev,
        [name]: type === "checkbox" ? checked : value
      };

      if (name === "weightUnit") {
        newState.chargeableWeightUnit = value;
      }

      return newState;
    });
  };

  const handleDimensionChange = (index, e) => {
    const { name, value } = e.target;
    const newDimensions = [...formData.dimensions];
    newDimensions[index] = { ...newDimensions[index], [name]: value };
    setFormData((prev) => ({ ...prev, dimensions: newDimensions }));
  };

  const handleBoxQuantityChange = (e) => {
    const qty = parseInt(e.target.value) || 1;
    setFormData((prev) => {
      const newDimensions = [...prev.dimensions];
      if (qty > newDimensions.length) {
        for (let i = newDimensions.length; i < qty; i++) {
          newDimensions.push({ length: "", width: "", height: "", actualWeight: "", chargeableWeight: "" });
        }
      } else {
        newDimensions.splice(qty);
      }
      return { ...prev, boxQuantity: qty, dimensions: newDimensions };
    });
  };

  const handleNext = () => setStep((prev) => prev + 1);
  const handleBack = () => setStep((prev) => prev - 1);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (formData.isVendorBooking) {
      setShowPaymentLinkModal(true);
    } else {
      processSubmission(true);
    }
  };

  const processSubmission = async (sendPaymentLink) => {
    const payload = {
      serviceType: formData.serviceType.toLowerCase(),
      pickupPincode: formData.pickupPincode,
      deliveryPincode: formData.deliveryPincode,
      bookingDate: formData.bookingDate,
      pickupDate: formData.pickupDate,
      pickupSlot: formData.pickupSlot,
      deliveryDate: new Date(Date.now() + 4 * 86400000).toISOString().split("T")[0],
      estimatedDelivery: new Date(Date.now() + 4 * 86400000).toISOString().split("T")[0],
      currentLocation: formData.senderCity || "Hub",
      parcelImage: "https://via.placeholder.com/150",
      couponCode: "",
      couponDiscount: 0,
      insuranceRequired: formData.insuranceRequired,
      paymentStatus: "pending",
      paymentMethod: "COD",
      notes: formData.notes,
      status: formData.deliveryStatus.toLowerCase(),
      bookingSource: "admin",
      isVendorBooking: formData.isVendorBooking,
      partnerId: formData.isVendorBooking ? (selectedVendorDetails?.partnerId || formData.vendorId) : undefined,
      partnerName: formData.isVendorBooking ? (selectedVendorDetails?.name || "") : undefined,
      courierName: formData.vendorName === "Other" ? formData.otherVendorName : 
                 (formData.vendorName === "DTDC" && formData.vendorBranch) ? `${formData.vendorName} (${formData.vendorBranch})` : formData.vendorName,
      vendorId: formData.vendorId,
      vendorName: formData.vendorName === "Other" ? formData.otherVendorName : 
                 (formData.vendorName === "DTDC" && formData.vendorBranch) ? `${formData.vendorName} (${formData.vendorBranch})` : formData.vendorName,
      vendorTrackingId: formData.vendorTrackingId,
      premiumItemType: formData.premiumItemType,
      otherPremiumItem: formData.premiumItemType === "Other" ? formData.otherPremiumItem : "",
      bookingId: (isManualId && formData.bookingId.replace(/^EP/i, '').trim()) ? `EP${formData.bookingId.replace(/^EP/i, '').trim()}` : undefined,
      pricing: (() => {
        const total = parseFloat(formData.totalAmount) || 0;
        let base, tax;
        if (formData.isWithoutGST) {
          base = total;
          tax = total * 0.18;
        } else {
          base = total / 1.18;
          tax = total - base;
        }
        return {
          totalAmount: base + tax,
          basePrice: base,
          tax: tax,
          additionalCharges: 0
        };
      })(),

      senderDetails: {
        name: formData.senderName,
        phone: formData.senderPhone,
        email: formData.senderEmail,
        address: formData.senderAddress,
        address2: formData.senderAddress2,
        pincode: formData.pickupPincode,
        city: formData.senderCity,
        state: formData.senderState,
        landmark: formData.senderLandmark
      },

      billingDetails: {
        billTo: formData.billTo,
        name: formData.billTo === "Other" ? formData.billingName : "",
        phone: formData.billTo === "Other" ? formData.billingPhone : "",
        address: formData.billTo === "Other" ? formData.billingAddress : ""
      },

      receiverDetails: {
        name: formData.receiverName,
        phone: formData.receiverPhone,
        email: formData.receiverEmail,
        address: formData.receiverAddress,
        address2: formData.receiverAddress2,
        pincode: formData.deliveryPincode,
        city: formData.receiverCity,
        state: formData.receiverState,
        landmark: formData.receiverLandmark
      },

      packageDetails: formData.serviceType === "Shifting" ? {
        weight: 0,
        weightUnit: "kg",
        description: formData.shiftingItems || "Shifting Service",
        value: 0,
        fragile: false,
      } : (() => {
        const actualWeight = parseFloat(formData.actualWeight) || 0;
        const volWeight = formData.dimensions.reduce((acc, dim) => acc + ((parseFloat(dim.length) * parseFloat(dim.width) * parseFloat(dim.height)) / 2700 || 0), 0);
        const calculatedChargeableWeight = Math.max(actualWeight, volWeight);
        return {
          weight: actualWeight,
          chargeableWeight: parseFloat(formData.chargeableWeight) || calculatedChargeableWeight,
          weightUnit: formData.weightUnit,
          chargeableWeightUnit: formData.chargeableWeightUnit || formData.weightUnit,
          volumetricWeight: volWeight,
          dimensions: formData.dimensions.map(dim => {
            const volWt = (parseFloat(dim.length) * parseFloat(dim.width) * parseFloat(dim.height)) / 2700 || 0;
            const actWt = parseFloat(dim.actualWeight) || 0;
            const manChg = parseFloat(dim.chargeableWeight);
            return {
              length: parseFloat(dim.length) || 0,
              width: parseFloat(dim.width) || 0,
              height: parseFloat(dim.height) || 0,
              actualWeight: actWt,
              chargeableWeight: (!isNaN(manChg) && manChg > 0) ? manChg : Math.max(actWt, volWt)
            };
          }),
          boxQuantity: parseInt(formData.boxQuantity),
          description: formData.goodsDescription,
          value: parseFloat(formData.declaredValue) || 0,
          fragile: formData.fragile,
        };
      })(),

      // Shifting Details
      ...(formData.serviceType === "Shifting" && {
        shiftingDetails: {
          vehicleType: formData.vehicleType,
          itemsDescription: formData.shiftingItems,
          senderFloor: formData.senderFloor,
          receiverFloor: formData.receiverFloor,
          liftAvailable: formData.liftAvailable,
          laborRequired: formData.laborRequired,
        }
      }),
      sendPaymentLink,
      createdBy: user?._id,
      leadId: formData.leadId || fromLead?._id || null,
      salesAgent: formData.isVendorBooking ? null : (formData.salesAgent || null),
      handlingAgent: formData.isVendorBooking ? null : (formData.handlingAgent || null),
      packagingAgent: formData.isVendorBooking ? null : (formData.packagingAgent || null),
      trackingAgent: formData.isVendorBooking ? null : (formData.trackingAgent || null),
      officeId: user?.officeId || formData.officeId || null,
    };

    try {
      setIsSubmitting(true);
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      
      const submitData = new FormData();
      submitData.append("payload", JSON.stringify(payload));
      
      if (paymentProof) {
        submitData.append("paymentProof", paymentProof);
      }

      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/manual-bookings`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`
        },
        body: submitData,
      });

      if (response.ok) {
        const data = await response.json();
        setGeneratedId(data.booking?.bookingId || data.bookingId);
        setStep(3);
      } else {
        const errorData = await response.json();
        alert(`Failed to create booking: ${errorData.message || "Unknown error"}`);
      }
    } catch (err) {
      console.error(err);
      alert("Error creating booking. Please check your network connection.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 bg-white dark:bg-[#1A1A1A] shadow-xl rounded-2xl border border-gray-100 dark:border-white/5 dark:border-white/10 my-8 transition-colors duration-300">
      {fromLead && (
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white shadow-lg flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center font-black shrink-0">
              <Sparkles className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-white text-emerald-900 text-[10px] font-black uppercase tracking-wider">
                  Converting Lead to Order
                </span>
                <span className="text-xs text-emerald-100 font-mono font-bold">
                  {fromLead.phone}
                </span>
              </div>
              <h3 className="text-sm font-black mt-0.5">
                Customer: {fromLead.name || "Guest Lead"} &bull; {fromLead.pickupCity || "Any"} &rarr; {fromLead.deliveryCity || "Any"}
              </h3>
              <p className="text-[11px] text-emerald-100 mt-0.5">
                Customer details pre-filled. When submitted, the generated EP ID will link to this lead, and sales incentive points will be awarded to {fromLead.acceptedByName || fromLead.assignedTo?.name || "assigned agent"}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/leads')}
            className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer"
          >
            Back to Leads
          </button>
        </div>
      )}
      <h1 className="text-3xl font-extrabold mb-8 text-center text-orange-600 dark:text-orange-500">
        Manual Order Entry
      </h1>

      <div className="flex justify-between mb-10 px-4 relative">
        <div className="absolute top-1/2 left-4 right-4 h-0.5 bg-gray-200 -translate-y-1/2 z-0"></div>
        {[1, 2, 3].map((s) => (
          <div key={s} className="relative z-10 flex flex-col items-center gap-2">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${step >= s ? 'bg-orange-600 text-white shadow-lg shadow-orange-200 dark:shadow-none' : 'bg-gray-200 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>
              {s}
            </div>
            <span className={`text-xs font-semibold ${step >= s ? 'text-orange-600' : 'text-gray-400'}`}>
              {s === 1 ? 'Details' : s === 2 ? 'Address' : 'Confirm'}
            </span>
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit}>
        {step === 1 && (
          <div className="space-y-8 animate-fade-in">
            <div className="flex gap-4 p-1 bg-gray-100 dark:bg-[#1A1A1A] border border-transparent dark:border-white/10 rounded-2xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedVendorDetails(null);
                  setVendorSearch("");
                  setFormData(p => ({ 
                    ...p, 
                    isVendorBooking: false, 
                    vendorId: "",
                    salesAgent: p.salesAgent !== undefined ? p.salesAgent : (user?._id || user?.id || ""),
                    handlingAgent: p.handlingAgent !== undefined ? p.handlingAgent : (user?._id || user?.id || ""),
                    packagingAgent: p.packagingAgent !== undefined ? p.packagingAgent : (user?._id || user?.id || ""),
                    trackingAgent: p.trackingAgent !== undefined ? p.trackingAgent : (user?._id || user?.id || "")
                  }));
                }}
                className={`flex-1 py-3 px-4 rounded-xl font-bold transition-all ${!formData.isVendorBooking ? 'bg-white dark:bg-[#2A2A2A] shadow-md text-orange-600 dark:text-orange-500' : 'text-gray-500 dark:text-gray-400'}`}
              >
                Normal Booking
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormData(p => ({ 
                    ...p, 
                    isVendorBooking: true, 
                    salesAgent: "", 
                    handlingAgent: "", 
                    packagingAgent: "", 
                    trackingAgent: "" 
                  }));
                  searchVendors("");
                }}
                className={`flex-1 py-3 px-4 rounded-xl font-bold transition-all ${formData.isVendorBooking ? 'bg-white dark:bg-[#2A2A2A] shadow-md text-orange-600 dark:text-orange-500' : 'text-gray-500 dark:text-gray-400'}`}
              >
                Corporate Partner Booking
              </button>
            </div>
            
            {!formData.isVendorBooking && (
              <div className="bg-white dark:bg-[#111111] p-6 rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <User className="w-5 h-5 text-orange-500" />
                    Internal Role Assignment
                  </h3>
                  {(() => {
                    const sName = staff.find(s => s._id === formData.salesAgent)?.name;
                    const hName = staff.find(s => s._id === formData.handlingAgent)?.name;
                    if (formData.salesAgent && formData.handlingAgent && formData.salesAgent !== formData.handlingAgent) {
                      return (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700">
                          40% Split (20% / 20%): {sName || "Lead Gen"} (20%) + {hName || "Conversion"} (20%)
                        </span>
                      );
                    }
                    if (formData.salesAgent || formData.handlingAgent) {
                      return (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700">
                          Single Employee (Full 40%): {sName || hName || "Assigned Staff"}
                        </span>
                      );
                    }
                    return (
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700">
                        Assign Lead Generation &amp; Conversion for 40% EP share
                      </span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Lead Generation (Lead by)</label>
                    <select
                      name="salesAgent"
                      value={formData.salesAgent}
                      onChange={handleChange}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="">None</option>
                      {staff.map(s => (
                        <option key={s._id} value={s._id}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Lead Conversion (Handled by)</label>
                    <select
                      name="handlingAgent"
                      value={formData.handlingAgent}
                      onChange={handleChange}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="">None</option>
                      {staff.map(s => (
                        <option key={s._id} value={s._id}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Dispatch by</label>
                    <select
                      name="packagingAgent"
                      value={formData.packagingAgent}
                      onChange={handleChange}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="">None</option>
                      {staff.map(s => (
                        <option key={s._id} value={s._id}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Tracking by</label>
                    <select
                      name="trackingAgent"
                      value={formData.trackingAgent}
                      onChange={handleChange}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="">None</option>
                      {staff.map(s => (
                        <option key={s._id} value={s._id}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in slide-in-from-top-4 duration-300">
              {isAdmin && offices.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Assign to Office (Optional)</label>
                  <select
                    name="officeId"
                    value={formData.officeId}
                    onChange={handleChange}
                    className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                  >
                    <option value="">No specific office (Main Admin)</option>
                    {offices.map(office => (
                      <option key={office._id} value={office._id}>{office.name} ({office.code})</option>
                    ))}
                  </select>
                </div>
              )}
              {/* Shipping Courier Selection */}
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Shipping Courier {isOffice2 ? "(e.g. DTDC)" : "(e.g. BlueDart)"}</label>
                <select
                  name="vendorName"
                  value={formData.vendorName}
                  onChange={(e) => {
                    const value = e.target.value;
                    handleChange(e);
                    
                    if (value !== "DTDC") {
                      fetchNextDocket(value === "Other" ? formData.otherVendorName : value);
                    } else {
                      setFormData(prev => ({ ...prev, vendorTrackingId: "", vendorBranch: "", vendorSeries: "" }));
                    }
                  }}
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium dark:text-white"
                >
                  <option value="">Select Shipping Courier</option>
                  {!isOffice2 && <option value="BlueDart">BlueDart</option>}
                  <option value="DTDC">DTDC</option>
                  {!isOffice2 && (
                    <>
                      <option value="Delhivery">Delhivery</option>
                      <option value="Safe Express">Safe Express</option>
                      <option value="India Post">India Post</option>
                      <option value="I Carry">I Carry</option>
                      <option value="Other">Other</option>
                    </>
                  )}
                </select>
              </div>

              {formData.vendorName === "DTDC" && (
                <>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Select Branch</label>
                    <select
                      name="vendorBranch"
                      value={formData.vendorBranch}
                      onChange={(e) => {
                        const branch = e.target.value;
                        handleChange(e);
                        if (branch && formData.vendorSeries) {
                          fetchNextDocket(`DTDC (${branch})`, formData.vendorSeries);
                        } else {
                          setFormData(prev => ({ ...prev, vendorTrackingId: "" }));
                        }
                      }}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium placeholder-gray-400 dark:placeholder-gray-600"
                    >
                      <option value="">Choose a branch...</option>
                      <option value="Hirak">Hirak</option>
                      <option value="Sanjay">Sanjay</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Select Series</label>
                    <select
                      name="vendorSeries"
                      value={formData.vendorSeries}
                      onChange={(e) => {
                        const series = e.target.value;
                        handleChange(e);
                        if (formData.vendorBranch && series) {
                          fetchNextDocket(`DTDC (${formData.vendorBranch})`, series);
                        } else {
                          setFormData(prev => ({ ...prev, vendorTrackingId: "" }));
                        }
                      }}
                      className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium placeholder-gray-400 dark:placeholder-gray-600"
                    >
                      <option value="">Choose a series...</option>
                      <option value="V">V</option>
                      <option value="D">D</option>
                      <option value="K">K</option>
                    </select>
                  </div>
                </>
              )}

              {formData.vendorName === "Other" && (
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Other Courier Name</label>
                  <input
                    type="text"
                    name="otherVendorName"
                    value={formData.otherVendorName}
                    onChange={(e) => {
                      handleChange(e);
                      fetchNextDocket(e.target.value);
                    }}
                    placeholder="Enter vendor name"
                    className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium placeholder-gray-400 dark:placeholder-gray-600"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Docket ID (Auto-fetched)</label>
                <div className="relative">
                  <input
                    name="vendorTrackingId"
                    value={formData.vendorTrackingId}
                    onChange={handleChange}
                    placeholder="Docket ID"
                    className="w-full border border-orange-200 dark:border-orange-500/20 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-orange-50 dark:bg-orange-500/10 font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, vendorTrackingId: "" }))}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-orange-600 hover:bg-orange-100 dark:hover:bg-orange-500/20 rounded-lg transition-colors"
                    title="Clear Docket ID"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                  </button>
                </div>
              </div>
            </div>

            {formData.isVendorBooking && (
              <div className="relative mb-6 animate-in slide-in-from-top-4 duration-300" ref={vendorDropdownRef}>
                {formData.vendorId && (formData.senderName || selectedVendorDetails?.name) ? (
                  /* SELECTED VENDOR BANNER WITH SENDER DETAILS AUTO-FETCHED */
                  <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 dark:from-orange-950/30 dark:via-[#1E1610] dark:to-orange-950/30 border-2 border-orange-300 dark:border-orange-500/40 rounded-2xl p-4 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-orange-600 to-amber-500 text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                          {(formData.senderName || selectedVendorDetails?.name || "V").charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-base font-extrabold text-gray-900 dark:text-white">
                              {formData.senderName || selectedVendorDetails?.name}
                            </h4>
                            <span className="px-2 py-0.5 bg-orange-100 dark:bg-orange-900/50 text-orange-700 dark:text-orange-300 text-xs font-mono font-bold rounded-md border border-orange-200 dark:border-orange-500/30">
                              {formData.vendorId}
                            </span>
                            <span className="px-2.5 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold rounded-full border border-emerald-300 flex items-center gap-1 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Sender Details Auto-Fetched
                            </span>
                          </div>

                          <div className="mt-2 text-xs text-gray-600 dark:text-gray-300 space-y-1">
                            <div className="flex items-center gap-4 flex-wrap">
                              <span className="flex items-center gap-1 font-medium">
                                <Phone className="w-3.5 h-3.5 text-orange-500" />
                                {formData.senderPhone || selectedVendorDetails?.phone || "N/A"}
                              </span>
                              {(formData.senderEmail || selectedVendorDetails?.email) && (
                                <span className="flex items-center gap-1 font-medium">
                                  <Mail className="w-3.5 h-3.5 text-orange-500" />
                                  {formData.senderEmail || selectedVendorDetails?.email}
                                </span>
                              )}
                            </div>
                            <div className="flex items-start gap-1 font-medium text-gray-700 dark:text-gray-200 mt-1">
                              <MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                              <span>
                                {[formData.senderAddress, formData.senderAddress2, formData.senderCity, formData.senderState, formData.pickupPincode].filter(Boolean).join(", ")}
                                {formData.senderLandmark ? ` (Landmark: ${formData.senderLandmark})` : ""}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-start shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVendorDetails(null);
                            setVendorSearch("");
                            setShowVendorDropdown(true);
                            searchVendors("");
                          }}
                          className="px-3 py-1.5 bg-white dark:bg-[#1A1A1A] hover:bg-orange-50 text-orange-600 dark:text-orange-400 font-bold text-xs rounded-xl border border-orange-200 dark:border-orange-500/30 transition-all shadow-xs flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Change Partner
                        </button>
                        <button
                          type="button"
                          onClick={clearSelectedVendor}
                          className="p-1.5 text-gray-400 hover:text-red-500 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"
                          title="Clear Partner"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* SEARCH VENDOR INPUT WITH DROPDOWN */
                  <div>
                    <div className="flex justify-between items-end mb-1">
                      <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                        <Building className="w-4 h-4 text-orange-500" />
                        Choose Corporate Partner (Auto-fetches Sender Details)
                      </label>
                      <span className="text-[11px] text-gray-400 font-medium">
                        Search by name, ID, phone, or city
                      </span>
                    </div>
                    <div className="relative">
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={vendorSearch}
                          onFocus={() => {
                            setShowVendorDropdown(true);
                            searchVendors(vendorSearch);
                          }}
                          onChange={(e) => {
                            setVendorSearch(e.target.value);
                            searchVendors(e.target.value);
                          }}
                          placeholder="Search corporate partner name, ID (PAT...), phone, or city..."
                          className="w-full border border-orange-200 dark:border-orange-500/20 p-3 pr-10 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-orange-50 dark:bg-orange-500/10 dark:text-white font-medium"
                        />
                        <div className="absolute right-3 text-orange-500 pointer-events-none">
                          <Search className="w-4 h-4" />
                        </div>
                      </div>

                      {showVendorDropdown && (
                        <div className="absolute z-50 left-0 right-0 mt-2 bg-white dark:bg-[#111111] border border-gray-200 dark:border-white/10 rounded-xl shadow-2xl max-h-72 overflow-y-auto overflow-hidden">
                          {isSearchingVendors ? (
                            <div className="p-4 text-center text-gray-400 text-xs font-medium">
                              Searching vendors...
                            </div>
                          ) : vendorResults.length === 0 ? (
                            <div className="p-4 text-center text-gray-400 text-xs font-medium">
                              No vendors found. Try another name or ID.
                            </div>
                          ) : (
                            vendorResults.map(vendor => {
                              const vId = vendor.partnerId || vendor.vendorId || "Partner";
                              return (
                                <div
                                  key={vendor._id}
                                  onClick={() => selectVendor(vendor)}
                                  className="p-3 hover:bg-orange-50 dark:hover:bg-orange-950/20 cursor-pointer border-b border-gray-100 dark:border-white/5 last:border-0 transition-colors flex items-center justify-between gap-3"
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="font-bold text-gray-900 dark:text-white text-sm">{vendor.name}</span>
                                      <span className="text-[11px] px-1.5 py-0.5 bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 font-mono font-bold rounded">
                                        {vId}
                                      </span>
                                    </div>
                                    <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-3 mt-1 flex-wrap">
                                      <span>{vendor.phone}</span>
                                      {vendor.city && (
                                        <span>• {vendor.city}{vendor.state ? `, ${vendor.state}` : ""}{vendor.pincode ? ` (${vendor.pincode})` : ""}</span>
                                      )}
                                    </div>
                                  </div>
                                  <span className="text-xs font-bold text-orange-600 dark:text-orange-400 shrink-0">
                                    Select →
                                  </span>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Pickup Pincode</label>
                <div className="relative">
                  <input
                    name="pickupPincode"
                    value={formData.pickupPincode}
                    onChange={handleChange}
                    placeholder="e.g. 826001"
                    className={`w-full border-2 p-3 rounded-xl focus:ring-2 outline-none transition-all bg-white dark:bg-[#111111] dark:text-white ${pincodeStatus.pickup.available === true ? 'border-green-500 ring-green-50 dark:ring-green-900/30 dark:bg-green-500/10' : pincodeStatus.pickup.available === false ? 'border-red-500 ring-red-50 dark:ring-red-900/30 dark:bg-red-500/10' : 'border-gray-300 dark:border-white/10 focus:ring-orange-500'}`}
                    required
                  />
                  {pincodeStatus.pickup.available === true && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                      {pincodeStatus.pickup.isEDL && (
                        <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-orange-200 dark:border-orange-500/20">
                          EDL ({pincodeStatus.pickup.edl})
                        </span>
                      )}
                      <div className="text-green-600 animate-in zoom-in duration-300">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                      </div>
                    </div>
                  )}
                  {pincodeStatus.pickup.available === false && (
                    <span className="absolute -bottom-5 left-1 text-[10px] text-red-500 font-bold">Service not available</span>
                  )}
                </div>
              </div>
              <div className="relative">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Drop Pincode</label>
                <div className="relative">
                  <input
                    name="deliveryPincode"
                    value={formData.deliveryPincode}
                    onChange={handleChange}
                    placeholder="e.g. 110001"
                    className={`w-full border-2 p-3 rounded-xl focus:ring-2 outline-none transition-all bg-white dark:bg-[#111111] dark:text-white ${pincodeStatus.drop.available === true ? 'border-green-500 ring-green-50 dark:ring-green-900/30 dark:bg-green-500/10' : pincodeStatus.drop.available === false ? 'border-red-500 ring-red-50 dark:ring-red-900/30 dark:bg-red-500/10' : 'border-gray-300 dark:border-white/10 focus:ring-orange-500'}`}
                    required
                  />
                  {pincodeStatus.drop.available === true && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                       {pincodeStatus.drop.isEDL && (
                        <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-orange-200 dark:border-orange-500/20">
                          EDL ({pincodeStatus.drop.edl})
                        </span>
                      )}
                      <div className="text-green-600 animate-in zoom-in duration-300">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                      </div>
                    </div>
                  )}
                  {pincodeStatus.drop.available === false && (
                    <span className="absolute -bottom-5 left-1 text-[10px] text-red-500 font-bold">Service not available</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Service Type</label>
                <select
                  name="serviceType"
                  value={formData.serviceType}
                  onChange={handleChange}
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium dark:text-white"
                  required
                >
                  <option value="Surface">Surface</option>
                  <option value="Air">Air</option>
                  <option value="Express">Express</option>
                  <option value="Premium">Premium</option>
                  <option value="Shifting">Shifting</option>
                </select>
              </div>
              {formData.serviceType === "Premium" && (
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Premium Category</label>
                  <select
                    name="premiumItemType"
                    value={formData.premiumItemType}
                    onChange={handleChange}
                    className="w-full border border-orange-200 dark:border-orange-500/20 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-orange-50 dark:bg-orange-500/10 dark:text-white font-medium"
                  >
                    <option value="">Select Category</option>
                    <option value="Documents">Documents</option>
                    <option value="Mobile Phones">Mobile Phones</option>
                    <option value="Electronics">Electronics</option>
                    <option value="Medicine">Medicine</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              )}
            </div>

            {formData.serviceType === "Premium" && formData.premiumItemType === "Other" && (
              <div className="animate-in slide-in-from-top-2 duration-200">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Item Description (Other Premium)</label>
                <input
                  type="text"
                  name="otherPremiumItem"
                  value={formData.otherPremiumItem}
                  onChange={handleChange}
                  placeholder="Describe your item..."
                  className="w-full border border-orange-200 dark:border-orange-500/20 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-orange-50 dark:bg-orange-500/10 dark:text-white font-medium"
                  required
                />
              </div>
            )}

            {formData.serviceType === "Shifting" && (
              <div className="bg-purple-50 dark:bg-purple-500/10 p-5 rounded-2xl border border-purple-200 dark:border-purple-500/20 space-y-4 animate-in slide-in-from-top-4 duration-300">
                <h3 className="text-base font-bold text-purple-700 dark:text-purple-400 flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
                  Shifting Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Vehicle Type</label>
                    <select
                      name="vehicleType"
                      value={formData.vehicleType}
                      onChange={handleChange}
                      className="w-full border border-purple-200 dark:border-purple-500/20 p-3 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                      required
                    >
                      <option value="">Select Vehicle</option>
                      <option value="Mini Truck (Tata Ace)">Mini Truck (Tata Ace)</option>
                      <option value="Pickup (Bolero)">Pickup (Bolero)</option>
                      <option value="14ft Truck">14ft Truck</option>
                      <option value="17ft Truck">17ft Truck</option>
                      <option value="20ft Truck">20ft Truck</option>
                      <option value="22ft Container">22ft Container</option>
                      <option value="32ft Container">32ft Container</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Items to Shift</label>
                    <input
                      name="shiftingItems"
                      value={formData.shiftingItems}
                      onChange={handleChange}
                      placeholder="e.g. Sofa, Fridge, Beds, Boxes..."
                      className="w-full border border-purple-200 dark:border-purple-500/20 p-3 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Sender Floor</label>
                    <select
                      name="senderFloor"
                      value={formData.senderFloor}
                      onChange={handleChange}
                      className="w-full border border-purple-200 dark:border-purple-500/20 p-3 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="Ground">Ground Floor</option>
                      <option value="1st">1st Floor</option>
                      <option value="2nd">2nd Floor</option>
                      <option value="3rd">3rd Floor</option>
                      <option value="4th">4th Floor</option>
                      <option value="5th+">5th Floor & Above</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Receiver Floor</label>
                    <select
                      name="receiverFloor"
                      value={formData.receiverFloor}
                      onChange={handleChange}
                      className="w-full border border-purple-200 dark:border-purple-500/20 p-3 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white dark:bg-[#111111] dark:text-white font-medium"
                    >
                      <option value="Ground">Ground Floor</option>
                      <option value="1st">1st Floor</option>
                      <option value="2nd">2nd Floor</option>
                      <option value="3rd">3rd Floor</option>
                      <option value="4th">4th Floor</option>
                      <option value="5th+">5th Floor & Above</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-6 pt-1">
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      name="liftAvailable"
                      checked={formData.liftAvailable}
                      onChange={handleChange}
                      className="w-5 h-5 rounded-md border-purple-300 text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-purple-600 transition-colors">Lift Available</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      name="laborRequired"
                      checked={formData.laborRequired}
                      onChange={handleChange}
                      className="w-5 h-5 rounded-md border-purple-300 text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-purple-600 transition-colors">Labor / Packing Required</span>
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Booking Date
                </label>
                <input
                  type="date"
                  name="bookingDate"
                  value={formData.bookingDate}
                  onChange={handleChange}
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  {formData.isVendorBooking ? "Vendor Pickup Date" : "Pickup Date"}
                </label>
                <input
                  type="date"
                  name="pickupDate"
                  value={formData.pickupDate}
                  onChange={handleChange}
                  className={`w-full border p-3 rounded-xl focus:ring-2 outline-none bg-white dark:bg-[#111111] dark:text-white ${formData.isVendorBooking ? 'border-orange-300 dark:border-orange-500/30 dark:bg-orange-500/10 focus:ring-orange-500' : 'border-gray-300 dark:border-white/10 focus:ring-orange-500'}`}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Pickup Slot</label>
                <select
                  name="pickupSlot"
                  value={formData.pickupSlot}
                  onChange={handleChange}
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] dark:text-white"
                >
                  <option value="Anytime">Anytime</option>
                  <option value="Morning">Morning (10AM - 1PM)</option>
                  <option value="Afternoon">Afternoon (1PM - 4PM)</option>
                  <option value="Evening">Evening (4PM - 7PM)</option>
                </select>
              </div>
            </div>

            {formData.serviceType !== "Shifting" && (
            <div className="border-t pt-6">
              <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">Shipment Boxes</label>
              <div className="mb-4">
                <select
                  name="boxQuantity"
                  value={formData.boxQuantity}
                  onChange={handleBoxQuantityChange}
                  className="w-full sm:w-48 border border-gray-300 dark:border-white/10 p-3 rounded-xl focus:ring-2 focus:ring-orange-500 outline-none bg-white dark:bg-[#111111] mb-4 dark:text-white"
                >
                  {[...Array(15)].map((_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1} Box{i > 0 ? 'es' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                {formData.dimensions.map((dim, index) => (
                  <div key={index} className="p-4 bg-gray-50 dark:bg-[#111111] rounded-2xl border border-gray-200 dark:border-white/10 relative group">
                    <span className="absolute -top-3 left-4 bg-white dark:bg-[#111111] px-2 text-[10px] font-bold text-gray-400 border rounded-full">Box {index + 1}</span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
                      <div>
                        <input
                          type="number"
                          name="length"
                          value={dim.length}
                          onChange={(e) => handleDimensionChange(index, e)}
                          placeholder="L (cm)"
                          className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg text-sm outline-none focus:ring-1 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                          required
                        />
                      </div>
                      <div>
                        <input
                          type="number"
                          name="width"
                          value={dim.width}
                          onChange={(e) => handleDimensionChange(index, e)}
                          placeholder="W (cm)"
                          className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg text-sm outline-none focus:ring-1 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                          required
                        />
                      </div>
                      <div>
                        <input
                          type="number"
                          name="height"
                          value={dim.height}
                          onChange={(e) => handleDimensionChange(index, e)}
                          placeholder="H (cm)"
                          className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg text-sm outline-none focus:ring-1 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                          required
                        />
                      </div>
                      <div>
                        <input
                          type="number"
                          name="actualWeight"
                          value={dim.actualWeight || ""}
                          onChange={(e) => handleDimensionChange(index, e)}
                          placeholder="Act Wt (kg)"
                          className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg text-sm outline-none focus:ring-1 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                        />
                      </div>
                      <div>
                        <input
                          type="number"
                          name="chargeableWeight"
                          value={dim.chargeableWeight || ""}
                          onChange={(e) => handleDimensionChange(index, e)}
                          placeholder="Chg Wt (kg)"
                          className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg text-sm outline-none focus:ring-1 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            )}

            {formData.serviceType !== "Shifting" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t pt-6">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Actual Weight</label>
                <div className="flex items-center border border-gray-300 dark:border-white/10 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-orange-500 bg-white dark:bg-[#111111]">
                  <input
                    name="actualWeight"
                    type="number"
                    step="0.01"
                    value={formData.actualWeight}
                    onChange={handleChange}
                    placeholder="Actual"
                    className="flex-1 p-3 outline-none bg-transparent dark:text-white min-w-0"
                    required
                  />
                  <div className="border-l border-gray-300 dark:border-white/10 h-full flex items-center bg-gray-50 dark:bg-[#2A2A2A]">
                    <select
                      name="weightUnit"
                      value={formData.weightUnit}
                      onChange={handleChange}
                      className="p-3 pr-8 outline-none bg-transparent dark:text-white font-bold text-xs cursor-pointer hover:bg-gray-100 dark:hover:bg-[#333333] transition-colors"
                    >
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Chargeable Weight</label>
                <div className="flex items-center border border-gray-300 dark:border-white/10 rounded-xl overflow-hidden bg-gray-100 dark:bg-[#1A1A1A]">
                  <input
                    name="chargeableWeight"
                    type="number"
                    step="0.01"
                    value={formData.chargeableWeight}
                    readOnly
                    placeholder="Auto Calculated"
                    className="flex-1 p-3 outline-none bg-transparent dark:text-white cursor-not-allowed min-w-0"
                  />
                  <div className="border-l border-gray-300 dark:border-white/10 h-full flex items-center px-4 bg-gray-200 dark:bg-[#222222]">
                    <span className="font-bold text-xs text-gray-600 dark:text-gray-400">
                      {formData.weightUnit}
                    </span>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Description</label>
                <input
                  name="goodsDescription"
                  value={formData.goodsDescription}
                  onChange={handleChange}
                  placeholder="e.g. Books, Clothes"
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Declared Value (₹)</label>
                <input
                  name="declaredValue"
                  type="number"
                  value={formData.declaredValue}
                  onChange={handleChange}
                  placeholder="e.g. 5000"
                  className="w-full border border-gray-300 dark:border-white/10 p-3 rounded-xl outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                  required
                />
              </div>
            </div>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="w-full bg-orange-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-orange-200 dark:shadow-none hover:bg-orange-700 transition-all hover:-translate-y-0.5"
            >
              Continue to Addresses
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            {['sender', 'receiver'].map((type) => (
              <div key={type} className="bg-gray-50 dark:bg-[#111111] p-5 rounded-2xl border border-gray-200 dark:border-white/10 shadow-sm transition-all hover:bg-white dark:hover:bg-[#2A2A2A] hover:shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <h2 className="text-lg font-bold capitalize flex items-center gap-2 text-orange-700">
                    <div className="w-2 h-6 bg-orange-50 dark:bg-orange-500/100 rounded-full"></div>
                    {type} details
                  </h2>
                  {type === 'sender' && formData.isVendorBooking && formData.vendorId && (
                    <span className="px-2.5 py-1 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold rounded-full border border-emerald-300 flex items-center gap-1.5 shadow-2xs self-start sm:self-auto">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Auto-filled from Vendor ({formData.vendorId})
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {["Name", "Phone", "Email", "Address", "Address2", "City", "State", "Landmark"].map((field) => (
                    <div key={field} className={field === "Address" || field === "Address2" ? "sm:col-span-2" : ""}>
                      <input
                        name={`${type}${field}`}
                        value={formData[`${type}${field}`]}
                        onChange={handleChange}
                        placeholder={`${type.charAt(0).toUpperCase() + type.slice(1)} ${field}`}
                        className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                        required={!["Email", "Landmark", "Address2"].includes(field)}
                      />
                    </div>
                  ))}
                  <div>
                    <input
                      type="text"
                      value={type === 'sender' ? (formData.pickupPincode ? `Pincode: ${formData.pickupPincode}` : "") : (formData.deliveryPincode ? `Pincode: ${formData.deliveryPincode}` : "")}
                      disabled
                      placeholder="Pincode (Set in Step 1)"
                      className="w-full border border-gray-200 dark:border-white/10 p-2.5 rounded-lg bg-gray-100 dark:bg-[#1A1A1A] text-gray-600 dark:text-gray-300 font-bold cursor-not-allowed text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="bg-gray-50 dark:bg-[#111111] p-5 rounded-2xl border border-gray-200 dark:border-white/10 shadow-sm transition-all hover:bg-white dark:hover:bg-[#2A2A2A] hover:shadow-md">
              <h2 className="text-lg font-bold mb-4 capitalize flex items-center gap-2 text-orange-700">
                <div className="w-2 h-6 bg-orange-50 dark:bg-orange-500/100 rounded-full"></div>
                Billing Details
              </h2>
              <div className="mb-4">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Bill To</label>
                <select
                  name="billTo"
                  value={formData.billTo}
                  onChange={handleChange}
                  className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white"
                >
                  <option value="Sender">Same as Sender</option>
                  <option value="Receiver">Same as Receiver</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              {formData.billTo === "Other" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in slide-in-from-top-2">
                  <div>
                    <input name="billingName" value={formData.billingName} onChange={handleChange} placeholder="Billing Name" className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white" required />
                  </div>
                  <div>
                    <input name="billingPhone" value={formData.billingPhone} onChange={handleChange} placeholder="Billing Mobile" className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white" required />
                  </div>
                  <div className="sm:col-span-2">
                    <input name="billingAddress" value={formData.billingAddress} onChange={handleChange} placeholder="Billing Address" className="w-full border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] dark:text-white" required />
                  </div>
                </div>
              )}
            </div>

            <div className="bg-orange-50 dark:bg-orange-500/10 p-6 rounded-2xl border border-orange-100 dark:border-orange-500/10 space-y-4">
              <h2 className="text-lg font-bold text-orange-800 mb-2">Additional Options</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      name="fragile"
                      checked={formData.fragile}
                      onChange={handleChange}
                      className="w-5 h-5 rounded-md border-gray-300 dark:border-white/10 text-orange-600 focus:ring-orange-500"
                    />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-orange-600 transition-colors">Fragile Item</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      name="insuranceRequired"
                      checked={formData.insuranceRequired}
                      onChange={handleChange}
                      className="w-5 h-5 rounded-md border-gray-300 dark:border-white/10 text-orange-600 focus:ring-orange-500"
                    />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-orange-600 transition-colors">Insurance Required</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <div className="flex justify-between items-center mb-1 ml-1 text-orange-700">
                    <label className="block text-xs font-bold uppercase">{formData.isWithoutGST ? "Base Amount (Without GST)" : "Total Amount (With GST)"} (₹)</label>
                    <button 
                      type="button" 
                      onClick={() => setFormData(prev => ({...prev, isWithoutGST: !prev.isWithoutGST}))}
                      className={`text-[10px] px-2 py-1 rounded font-bold transition-all border ${formData.isWithoutGST ? 'bg-orange-600 text-white border-orange-600' : 'bg-white dark:bg-[#111111] text-orange-600 border-orange-200 dark:border-orange-500/20'}`}
                    >
                      {formData.isWithoutGST ? "✓ Without GST" : "Add Without GST?"}
                    </button>
                  </div>
                  <input
                    name="totalAmount"
                    type="number"
                    value={formData.totalAmount}
                    onChange={handleChange}
                    onKeyDown={(e) => {
                      if (["e", "E", "+", "-"].includes(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    placeholder="Enter Amount"
                    className="w-full border border-orange-200 dark:border-orange-500/20 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] font-bold"
                    required
                  />
                  {formData.totalAmount && (
                    <div className="flex justify-between items-center mt-2 px-1">
                       <p className="text-[10px] text-gray-500 dark:text-gray-400 italic">
                        {formData.isWithoutGST ? `+ ₹${(parseFloat(formData.totalAmount) * 0.18).toFixed(2)} GST will be added` : `Incl. ₹${(parseFloat(formData.totalAmount) - parseFloat(formData.totalAmount)/1.18).toFixed(2)} GST`}
                      </p>
                      <p className="text-xs font-extrabold text-orange-600">
                        Final Total: ₹{formData.isWithoutGST ? (parseFloat(formData.totalAmount) * 1.18).toFixed(2) : parseFloat(formData.totalAmount).toFixed(2)}
                      </p>
                    </div>
                  )}
                </div>

                {/* PAYMENT STATUS BLOCK */}
                <div className="sm:col-span-2 mt-4 border-t border-orange-100 dark:border-white/10 pt-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-orange-700 uppercase mb-1 ml-1">Payment Status</label>
                      <select
                        name="paymentStatus"
                        value={formData.paymentStatus}
                        onChange={handleChange}
                        className="w-full border border-orange-200 dark:border-orange-500/20 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] font-bold"
                      >
                        <option value="pending">Pending</option>
                        <option value="paid">Paid</option>
                        <option value="partial">Partial Paid</option>
                      </select>
                    </div>

                    {formData.paymentStatus === "partial" && (
                      <div>
                        <label className="block text-xs font-bold text-orange-700 uppercase mb-1 ml-1">Amount Received</label>
                        <input
                          name="amountReceived"
                          type="number"
                          value={formData.amountReceived}
                          onChange={handleChange}
                          placeholder="e.g. 500"
                          className="w-full border border-orange-200 dark:border-orange-500/20 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] font-bold"
                          required={formData.paymentStatus === "partial"}
                        />
                      </div>
                    )}

                    {(formData.paymentStatus === "paid" || formData.paymentStatus === "partial") && (
                      <div className={formData.paymentStatus === "paid" ? "sm:col-span-2" : ""}>
                        <label className="block text-xs font-bold text-orange-700 uppercase mb-1 ml-1">Payment Proof (Screenshot)</label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            if (file && file.size > 100 * 1024) {
                              alert("File size must be less than 100KB");
                              e.target.value = null;
                              setPaymentProof(null);
                            } else {
                              setPaymentProof(file);
                            }
                          }}
                          className="w-full border border-orange-200 dark:border-orange-500/20 p-2 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] text-xs file:mr-4 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100"
                          required={(formData.paymentStatus === "paid" || formData.paymentStatus === "partial") && !paymentProof}
                        />
                        <p className="text-[10px] text-gray-500 mt-1 ml-1">Max size: 100KB. Required for paid/partial.</p>
                      </div>
                    )}
                  </div>
                </div>

              </div>
              <div className="pt-2">
                <label className="block text-xs font-bold text-orange-700 uppercase mb-1 ml-1">Admin Notes</label>
                <textarea
                  name="notes"
                  value={formData.notes}
                  onChange={handleChange}
                  placeholder="Special instructions for the team..."
                  className="w-full border border-orange-200 dark:border-orange-500/20 p-2.5 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] text-sm"
                  rows="2"
                />
              </div>
            </div>

            <div className="bg-gray-100 dark:bg-[#2A2A2A] p-4 rounded-xl space-y-3 border-l-4 border-orange-500">
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase">
                  Booking ID {isManualId ? "(Manual)" : "(Auto-Generated)"}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (isManualId) {
                      // Switching back to Auto: clear any manual input
                      setIsManualId(false);
                      setFormData(prev => ({ ...prev, bookingId: "" }));
                    } else {
                      setIsManualId(true);
                    }
                  }}
                  className={`text-[10px] font-bold px-2 py-1 rounded border transition-all ${isManualId ? 'bg-orange-600 text-white border-orange-600' : 'bg-white dark:bg-[#2A2A2A] text-gray-600 dark:text-gray-400 border-gray-300 dark:border-white/10'}`}
                >
                  {isManualId ? "Switch to Auto" : "Enter Manually"}
                </button>
              </div>
              <div className="flex items-center gap-0">
                <div className="bg-gray-200 border border-gray-300 dark:border-white/10 border-r-0 p-2.5 rounded-l-lg text-sm font-bold text-gray-600 dark:text-gray-400 px-4">
                  EP
                </div>
                <input
                  name="bookingId"
                  value={isManualId ? formData.bookingId.replace(/^EP/i, '') : "XXXXX"}
                  onChange={(e) => {
                    if (!isManualId) return;
                    const val = e.target.value.replace(/\D/g, ''); // only numbers
                    setFormData(prev => ({ ...prev, bookingId: val }));
                  }}
                  placeholder={isManualId ? "e.g. 04410" : "AUTO"}
                  disabled={!isManualId}
                  className={`flex-1 border border-gray-300 dark:border-white/10 p-2.5 rounded-r-lg outline-none focus:ring-2 focus:ring-orange-500 text-sm font-mono font-bold ${!isManualId ? 'bg-gray-50 dark:bg-[#111111] text-gray-400 cursor-not-allowed' : 'bg-white dark:bg-[#111111] text-gray-900 dark:text-white'}`}
                  required={isManualId}
                />
                <select
                  name="deliveryStatus"
                  value={formData.deliveryStatus}
                  onChange={handleChange}
                  className="ml-2 w-32 border border-gray-300 dark:border-white/10 p-2.5 rounded-lg outline-none bg-white dark:bg-[#111111] text-xs font-bold appearance-none text-center dark:text-white"
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <p className="text-[10px] text-gray-500 dark:text-gray-400 italic">
                {isManualId ? "Enter only the numeric part after EP." : "ID will be automatically assigned sequentially."}
              </p>
            </div>

            <div className="flex gap-4 pt-4">
              <button
                type="button"
                onClick={handleBack}
                className="flex-1 bg-gray-100 dark:bg-[#2A2A2A] text-gray-600 dark:text-gray-400 font-bold py-4 rounded-xl hover:bg-gray-200 transition-all border border-gray-200 dark:border-white/10"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`flex-[2] bg-orange-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-orange-200 dark:shadow-none transition-all ${isSubmitting ? 'opacity-70 cursor-not-allowed' : 'hover:bg-orange-700 hover:-translate-y-0.5'}`}
              >
                {isSubmitting ? (
                  <div className="flex items-center justify-center gap-2">
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Creating Booking...</span>
                  </div>
                ) : (
                  "Create Booking"
                )}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="text-center space-y-6 py-8">
            <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <h2 className="text-3xl font-extrabold text-gray-900 dark:text-white">Booking Confirmed!</h2>
              <p className="text-gray-500 dark:text-gray-400 mt-2">Manual entry has been successfully recorded.</p>
            </div>

            <div className="bg-gray-50 dark:bg-[#111111] rounded-2xl p-6 border border-gray-200 dark:border-white/10 text-left space-y-4 shadow-inner">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="bg-white dark:bg-[#1A1A1A] p-3 rounded-xl border border-gray-100 dark:border-white/5">
                  <p className="text-[10px] uppercase font-bold text-gray-400 mb-1">Booking ID</p>
                  <p className="font-mono font-bold text-lg text-orange-600">{generatedId || (isManualId ? `EP${formData.bookingId.replace(/^EP/i, '')}` : 'PENDING')}</p>
                </div>
                <div className="bg-white dark:bg-[#1A1A1A] p-3 rounded-xl border border-gray-100 dark:border-white/5">
                  <p className="text-[10px] uppercase font-bold text-gray-400 mb-1">Service Type</p>
                  <p className="font-bold text-lg text-gray-800 dark:text-gray-200">{formData.serviceType}</p>
                </div>
                <div className="bg-white dark:bg-[#1A1A1A] p-3 rounded-xl border border-gray-100 dark:border-white/5 border-l-4 border-l-green-500">
                  <p className="text-[10px] uppercase font-bold text-gray-400 mb-1">Total Amount</p>
                  <p className="font-bold text-lg text-green-600">{formData.isVendorBooking ? 'CREDIT' : `₹${formData.totalAmount}`}</p>
                </div>
              </div>
              <div className="space-y-2 border-t dark:border-white/10 pt-4">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Sender:</span>
                  <span className="font-bold text-gray-900 dark:text-white">{formData.senderName} ({formData.senderPhone})</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Receiver:</span>
                  <span className="font-bold text-gray-900 dark:text-white">{formData.receiverName} ({formData.receiverPhone})</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Route:</span>
                  <span className="font-bold text-gray-900 dark:text-white">{formData.pickupPincode} ➔ {formData.deliveryPincode}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Quantity:</span>
                  <span className="font-bold text-gray-900 dark:text-white">{formData.boxQuantity} Box{formData.boxQuantity > 1 ? 'es' : ''}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {generatedId && (
                <div className="flex flex-col sm:flex-row gap-3">
                  <Link
                    to={`/bookings/${generatedId}`}
                    className="flex-1 bg-orange-600 text-white font-black py-3.5 px-4 rounded-xl hover:bg-orange-700 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Package className="w-4 h-4" />
                    <span>View Booking ({generatedId})</span>
                  </Link>
                  {formData.leadId && (
                    <Link
                      to="/leads"
                      className="flex-1 bg-emerald-600 text-white font-black py-3.5 px-4 rounded-xl hover:bg-emerald-700 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Back to Leads Deck</span>
                    </Link>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsManualId(false);
                  setGeneratedId("");
                  setFormData({
                    leadId: "",
                    pickupPincode: "",
                    deliveryPincode: "",
                    serviceType: "Surface",
                    actualWeight: "",
                    weightUnit: "kg",
                    dimensions: [{ length: "", width: "", height: "", actualWeight: "", chargeableWeight: "" }],
                    boxQuantity: 1,
                    goodsDescription: "",
                    declaredValue: "",
                    senderName: "",
                    senderPhone: "",
                    senderEmail: "",
                    senderAddress: "",
                    senderAddress2: "",
                    senderCity: "",
                    senderState: "",
                    senderLandmark: "",
                    receiverName: "",
                    receiverPhone: "",
                    receiverEmail: "",
                    receiverAddress: "",
                    receiverAddress2: "",
                    receiverCity: "",
                    receiverState: "",
                    receiverLandmark: "",
                    bookingId: "",
                    deliveryStatus: "confirmed",
                    bookingDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
                    pickupDate: new Date().toISOString().split("T")[0],
                    pickupSlot: "Anytime",
                    insuranceRequired: true,
                    fragile: false,
                    premiumItemType: "",
                    notes: "",
                    totalAmount: "",
                  });
                  setStep(1);
                }}
                className="w-full bg-gray-900 text-white font-bold py-3.5 rounded-xl hover:bg-black transition-all shadow-lg cursor-pointer"
              >
                Enter Another Booking
              </button>
            </div>
          </div>
        )}
      </form>

      {showPaymentLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl shadow-2xl border border-gray-100 dark:border-white/10 p-6 max-w-md w-full mx-4 transform transition-all animate-in zoom-in-95 duration-200">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Generate Payment Link?</h3>
            <p className="text-gray-500 dark:text-gray-400 text-sm mb-6">
              Do you want to generate and send a Razorpay payment link to the customer for this vendor booking?
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowPaymentLinkModal(false);
                  processSubmission(false);
                }}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-white/5 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 font-bold rounded-xl transition-colors"
              >
                No, Skip Link
              </button>
              <button
                onClick={() => {
                  setShowPaymentLinkModal(false);
                  processSubmission(true);
                }}
                className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl shadow-lg shadow-orange-500/30 transition-all flex items-center gap-2"
              >
                Yes, Send Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
