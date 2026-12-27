"use client"

import { useState, useEffect, useMemo } from "react"
import { useParams, useNavigate, useLocation, Link } from "react-router-dom"
import axios from "axios"
import toast from "react-hot-toast"
import { Package, Truck, MapPin, Calendar, Clock, User, Phone, Mail, Edit2, Save, ArrowLeft, ArrowRight, CreditCard, XCircle, Tag, Bike, RefreshCw, CheckCircle2, Lock, AlertTriangle, AlertCircle, Wallet, TrendingUp, TrendingDown } from "lucide-react"
import { useAuth } from "../contexts/AuthContext"
import { getVerificationAttention, getTimeAgo } from "./Bookings"



const BookingDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const isAdmin = user && (!user.role || user.role.toLowerCase() === 'admin' || user.role.toLowerCase() === 'main_admin' || user.role.toLowerCase() === 'office_admin');


  const [booking, setBooking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sendingLink, setSendingLink] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [riders, setRiders] = useState([])
  const [otherVendor, setOtherVendor] = useState(false)
  const [showETDPopup, setShowETDPopup] = useState(false)
  const [tempETD, setTempETD] = useState("")
  const [deliveryNotifyModal, setDeliveryNotifyModal] = useState({ open: false, type: "", data: null })
  const [rolesEnforcementModal, setRolesEnforcementModal] = useState({ open: false, trackData: null, isMainSave: false })
  const [unassignModal, setUnassignModal] = useState({ open: false })
  const [unassigning, setUnassigning] = useState(false)
  const [initialTrackingId, setInitialTrackingId] = useState("")
  const [isTrackingIdEditable, setIsTrackingIdEditable] = useState(false)
  const [markingChecked, setMarkingChecked] = useState(false)

  // Direct Shipment Costs State
  const [costModalOpen, setCostModalOpen] = useState(false)
  const [costPreset, setCostPreset] = useState("all") // "all", "courier", "shifting"
  const [cardGstMode, setCardGstMode] = useState("with_gst") // "with_gst", "without_gst"
  const [costFormData, setCostFormData] = useState({
    courierCost: "",
    packagingCost: "",
    riderCost: "",
    labourCost: "",
    labourCount: "",
    labourRatePerPerson: "",
    labourRemarks: "",
    commissionAmount: "",
    commissionPayee: "",
    otherCost: "",
    taxCalculationMode: "with_gst",
    notes: ""
  })
  const [savingCost, setSavingCost] = useState(false)
  const [savingPenalty, setSavingPenalty] = useState(false)
  const [penaltyReasonInput, setPenaltyReasonInput] = useState("")
  const [showPenaltyForm, setShowPenaltyForm] = useState(false)

  const handleTogglePackingPenalty = async (enablePenalty) => {
    try {
      setSavingPenalty(true)
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${booking._id}/packing-penalty`,
        {
          packingPenalty: enablePenalty,
          packingPenaltyReason: enablePenalty ? (penaltyReasonInput.trim() || "Poor packing / Weight dispute penalty") : ""
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (res.data?.success) {
        toast.success(res.data.message)
        setBooking(prev => ({
          ...prev,
          packingPenalty: res.data.booking.packingPenalty,
          packingPenaltyReason: res.data.booking.packingPenaltyReason
        }))
        setShowPenaltyForm(false)
        setPenaltyReasonInput("")
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update packing penalty")
    } finally {
      setSavingPenalty(false)
    }
  }

  const handleOpenCostModal = () => {
    const savedMode = booking?.expenses?.taxCalculationMode || "with_gst"
    setCostFormData({
      courierCost: booking?.expenses?.courierCost ?? "",
      packagingCost: booking?.expenses?.packagingCost ?? "",
      riderCost: booking?.expenses?.riderCost ?? "",
      labourCost: booking?.expenses?.labourCost ?? "",
      labourCount: booking?.expenses?.labourCount ?? "",
      labourRatePerPerson: booking?.expenses?.labourRatePerPerson ?? "",
      labourRemarks: booking?.expenses?.labourRemarks ?? "",
      commissionAmount: booking?.expenses?.commissionAmount ?? "",
      commissionPayee: booking?.expenses?.commissionPayee ?? "",
      otherCost: booking?.expenses?.otherCost ?? "",
      taxCalculationMode: savedMode,
      notes: booking?.expenses?.notes ?? ""
    })
    setCostPreset(
      (booking?.expenses?.labourCost > 0 || booking?.expenses?.commissionAmount > 0) ? "shifting" :
      (booking?.expenses?.courierCost > 0) ? "courier" : "all"
    )
    setCostModalOpen(true)
  }

  const handleSaveCosts = async (e) => {
    e.preventDefault()
    try {
      setSavingCost(true)
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${booking._id}/expenses`,
        costFormData,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (res.data.success) {
        toast.success("Shipment direct expenses updated")
        setBooking(prev => ({
          ...prev,
          expenses: res.data.expenses
        }))
        setCostModalOpen(false)
      }
    } catch (err) {
      console.error("Error saving expenses:", err)
      toast.error(err.response?.data?.message || "Failed to save expenses")
    } finally {
      setSavingCost(false)
    }
  }

  // Dedicated Internal Roles Editing & Creator Access Control
  const [rolesEditMode, setRolesEditMode] = useState(false)
  const [savingRoles, setSavingRoles] = useState(false)
  const [tempRoles, setTempRoles] = useState({
    salesAgent: '',
    handlingAgent: '',
    packagingAgent: '',
    trackingAgent: ''
  })

  const getUserId = (u) => u?._id?.toString() || u?.id?.toString() || ''

  const isCreator = useMemo(() => {
    if (!booking || !user) return false;
    const currentUid = getUserId(user);
    if (!currentUid) return false;

    // Check createdBy
    const createdById = typeof booking.createdBy === 'object'
      ? getUserId(booking.createdBy)
      : booking.createdBy?.toString();
    if (createdById && createdById === currentUid) return true;

    // Check agentId
    const agentId = typeof booking.agentId === 'object'
      ? getUserId(booking.agentId)
      : booking.agentId?.toString();
    if (agentId && agentId === currentUid) return true;

    // Check seededBy
    const seededById = typeof booking.seededBy === 'object'
      ? getUserId(booking.seededBy)
      : booking.seededBy?.toString();
    if (seededById && seededById === currentUid) return true;

    // Check bookedByAgent or agentUsername
    if (booking.bookedByAgent && user.name && booking.bookedByAgent.trim().toLowerCase() === user.name.trim().toLowerCase()) {
      return true;
    }
    if (booking.agentUsername && user.username && booking.agentUsername.trim().toLowerCase() === user.username.trim().toLowerCase()) {
      return true;
    }

    return false;
  }, [booking, user]);

  const isStaffOrAgent = user && ['staff', 'agent', 'office_admin', 'admin', 'main_admin'].includes(user.role);
  const canEditRoles = isAdmin || isCreator || isStaffOrAgent;

  const startEditingRoles = () => {
    setTempRoles({
      salesAgent: typeof booking.salesAgent === 'object' ? booking.salesAgent?._id : (booking.salesAgent || ''),
      handlingAgent: typeof booking.handlingAgent === 'object' ? booking.handlingAgent?._id : (booking.handlingAgent || ''),
      packagingAgent: typeof booking.packagingAgent === 'object' ? booking.packagingAgent?._id : (booking.packagingAgent || ''),
      trackingAgent: typeof booking.trackingAgent === 'object' ? booking.trackingAgent?._id : (booking.trackingAgent || '')
    });
    setRolesEditMode(true);
  };

  const handleSaveInternalRoles = async () => {
    setSavingRoles(true);
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const targetId = booking?._id || booking?.bookingId || id;

      const payload = {
        salesAgent: tempRoles.salesAgent || null,
        handlingAgent: tempRoles.handlingAgent || null,
        packagingAgent: tempRoles.packagingAgent || null,
        trackingAgent: tempRoles.trackingAgent || null
      };

      let res;
      try {
        res = await axios.put(
          `${import.meta.env.VITE_API_URL}/api/bookings/${targetId}/internal-roles`,
          payload,
          { headers: { Authorization: `Bearer ${t}` } }
        );
      } catch (endpointErr) {
        // Fallback to standard PUT /api/bookings/:id if dedicated /internal-roles returns 404
        if (endpointErr.response?.status === 404) {
          res = await axios.put(
            `${import.meta.env.VITE_API_URL}/api/bookings/${targetId}`,
            payload,
            { headers: { Authorization: `Bearer ${t}` } }
          );
          res.data = {
            success: true,
            message: "Internal roles updated successfully",
            booking: res.data
          };
        } else {
          throw endpointErr;
        }
      }

      if (res.data?.success || res.status === 200) {
        toast.success(res.data?.message || "Internal roles updated successfully!");
        if (res.data?.booking) {
          setBooking(res.data.booking);
        }
        setRolesEditMode(false);
        await fetchBooking();
      }
    } catch (err) {
      console.error("Failed to save internal roles:", err);
      toast.error(err.response?.data?.message || "Failed to update internal roles");
    } finally {
      setSavingRoles(false);
    }
  };

  useEffect(() => {
    if (editMode) {
      setInitialTrackingId(booking?.vendorTrackingId || "")
      setIsTrackingIdEditable(false)
    }
  }, [editMode])

  // Reschedule State
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false)
  const [rescheduleData, setRescheduleData] = useState({
    type: "pickup",
    date: "",
    slot: "Anytime",
    source: "customer"
  })
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  
  // Cancellation State
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelSource, setCancelSource] = useState("admin") // admin or customer
  const [cancelling, setCancelling] = useState(false)

  const [assignmentData, setAssignmentData] = useState({
    riderId: "",
    assignedFor: "pickup"
  })

  useEffect(() => {
    if (id) fetchBooking()
    fetchRiders()
  }, [id])

  const fetchRiders = async () => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      // Fetch riders, agents, and staff who can be assigned tasks
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/users?roles=rider,agent,staff`, {
        headers: { Authorization: `Bearer ${t}` }
      })
      setRiders(res.data.filter(r => r.isActive))
    } catch (e) {
      console.error("Failed to fetch riders from /api/users, trying /api/leads/staff-list fallback", e)
      try {
        const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
        const fallbackRes = await axios.get(`${import.meta.env.VITE_API_URL}/api/leads/staff-list`, {
          headers: { Authorization: `Bearer ${t}` }
        })
        if (fallbackRes.data.staff) {
          setRiders(fallbackRes.data.staff)
        }
      } catch (err2) {
        console.error("Fallback riders fetch failed", err2)
      }
    }
  }

  const handleAssignRider = async (riderId, assignedFor) => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/${id}/assign`, {
        riderId: riderId || null,
        assignedFor: assignedFor || "pickup"
      }, { headers: { Authorization: `Bearer ${t}` } })
      setBooking(res.data)
      toast.success(riderId ? "Rider assigned successfully" : "Rider unassigned")
    } catch (error) {
      toast.error("Failed to assign rider")
      console.error(error)
    }
  }

  const handleMarkChecked = async () => {
    try {
      setMarkingChecked(true)
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${id}/mark-checked`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (res.data?.success) {
        setBooking((prev) => ({
          ...prev,
          lastCheckedAt: res.data.lastCheckedAt,
          lastCheckedByName: res.data.lastCheckedByName
        }))
        toast.success("Shipment verification recorded!")
      }
    } catch (err) {
      console.error("Failed to record check:", err)
      toast.error(err.response?.data?.message || "Failed to record verification check")
    } finally {
      setMarkingChecked(false)
    }
  }

  const handleReschedule = async () => {
    try {
      setSaving(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const response = await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/${id}/reschedule`, {}, {
        headers: { Authorization: `Bearer ${t}` }
      })
      toast.success("Booking rescheduled successfully")
      setBooking(response.data)
      setEditMode(false)
    } catch (error) {
      toast.error("Failed to reschedule booking")
      console.error(error)
    } finally {
      setSaving(false)
    }
  }

  const handleCancelBooking = async () => {
    if (!cancelReason) return toast.error("Please provide a reason")
    try {
      setCancelling(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const response = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${id}/cancel`,
        { reason: cancelReason, initiatedBy: cancelSource },
        { headers: { Authorization: `Bearer ${t}` } }
      )
      toast.success("Booking cancelled successfully")
      setBooking(response.data)
      setCancelModalOpen(false)
    } catch (error) {
      toast.error("Failed to cancel booking")
      console.error(error)
    } finally {
      setCancelling(false)
    }
  }

  const handleUnassignDocket = async () => {
    try {
      setUnassigning(true);
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const response = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${id}/unassign-docket`,
        {},
        { headers: { Authorization: `Bearer ${t}` } }
      );
      toast.success("Docket unassigned successfully!");
      setBooking(response.data);
      setInitialTrackingId(""); // Clear the initial tracking ID so they can type freely now
      setIsTrackingIdEditable(true);
      setUnassignModal({ open: false });
    } catch (error) {
      console.error(error);
      toast.error("Failed to unassign docket");
    } finally {
      setUnassigning(false);
    }
  };

  const handleDownloadOfficeLabel = async () => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const response = await axios.get(
        `${import.meta.env.VITE_API_URL}/api/bookings/${id}/office-label`,
        {
          headers: { Authorization: `Bearer ${t}` },
          responseType: "blob"
        }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Office_Label_${booking?.bookingId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Office label downloaded");
    } catch (error) {
      toast.error("Failed to download office label");
    }
  }

  const handleSendPaymentLink = async () => {
    try {
      setSendingLink(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/bookings/${id}/payment-link`, {}, {
        headers: { Authorization: `Bearer ${t}` }
      })
      setBooking(prev => ({ ...prev, paymentLink: res.data.paymentLink }))
      toast.success("Payment link generated and sent!")
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to send link")
    } finally {
      setSendingLink(false)
    }
  }

  const fetchNextDocket = async (vendor) => {
    if (!vendor || vendor === "other") return;
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/dockets/next/${vendor}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.docketId) {
        handleInputChange("vendorTrackingId", res.data.docketId);
        toast.success(`Fetched next ID for ${vendor}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchBooking = async () => {
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/${id}`)
      const data = response.data
      if (data && data.pricing) {
        const curTotal = Number(data.pricing.totalAmount)
        const base = Number(data.pricing.basePrice) || 0
        if ((!curTotal || curTotal <= 0) && base > 0) {
          const tax = Number(data.pricing.tax) || 0
          const pkg = Number(data.pricing.packagingCharge) || 0
          const disc = Number(data.pricing.discount || data.couponDiscount) || 0
          data.pricing.totalAmount = Math.round((base + tax + pkg - disc) * 100) / 100
        }
      }
      setBooking(data)
      // Initialize assignment state
      setAssignmentData({
        riderId: data.assignedRider?._id || data.assignedRider || "",
        assignedFor: data.assignedFor || "pickup"
      })
    } catch (error) {
      toast.error("Error fetching booking details")
      console.error("Error:", error)
    } finally {
      setLoading(false)
    }
  }

  const handleTrackingSave = async (track, notifyValue = null) => {
    try {
      if (notifyValue === null && track.status?.toLowerCase() === "delivered") {
        const missingRoles = !booking.isVendorBooking && (!booking.salesAgent || !booking.handlingAgent || !booking.packagingAgent || !booking.trackingAgent || !booking.internalRolesDescription);
        if (missingRoles) {
          setRolesEnforcementModal({ open: true, trackData: track, isMainSave: false });
          return false;
        }
        setDeliveryNotifyModal({ open: true, type: "tracking", data: track });
        return false; // Did not save yet
      }

      setSaving(true)
      let url = `${import.meta.env.VITE_API_URL}/api/bookings/${id}/tracking`;
      if (track._id) {
        url = `${import.meta.env.VITE_API_URL}/api/bookings/${id}/tracking/${track._id}`;
      }

      const response = await axios.put(url, { ...track, notify: !!notifyValue })
      toast.success("Tracking updated successfully")
      setBooking(response.data)
      setDeliveryNotifyModal({ open: false, type: "", data: null });
      return true; // Successfully saved
    } catch (err) {
      console.error(err)
      toast.error("Failed to update tracking")
      return false;
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (notify = null) => {
    try {
      if ((notify === null || notify === undefined) && booking.status?.toLowerCase() === "delivered") {
        const missingRoles = !booking.isVendorBooking && (!booking.salesAgent || !booking.handlingAgent || !booking.packagingAgent || !booking.trackingAgent || !booking.internalRolesDescription);
        if (missingRoles) {
          setRolesEnforcementModal({ open: true, trackData: null, isMainSave: true });
          return;
        }
        setDeliveryNotifyModal({ open: true, type: "save", data: null });
        return;
      }

      // Ensure totalAmount is calculated if basePrice > 0
      let bookingToSave = { ...booking };
      const curTotal = Number(bookingToSave.pricing?.totalAmount);
      const base = Number(bookingToSave.pricing?.basePrice) || 0;
      if ((!curTotal || curTotal <= 0) && base > 0) {
        const tax = Number(bookingToSave.pricing?.tax) || 0;
        const pkg = Number(bookingToSave.pricing?.packagingCharge) || 0;
        const disc = Number(bookingToSave.pricing?.discount || bookingToSave.couponDiscount) || 0;
        bookingToSave.pricing = {
          ...bookingToSave.pricing,
          totalAmount: Math.round((base + tax + pkg - disc) * 100) / 100
        };
      }

      setSaving(true)
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/${id}`, { ...bookingToSave, notify: !!notify })
      toast.success("Booking updated successfully")
      setEditMode(false)
      setDeliveryNotifyModal({ open: false, type: "", data: null });
      if (res.data) {
        setBooking(res.data)
      }
      await fetchBooking()
    } catch (error) {
      toast.error(error.response?.data?.message || error.response?.data?.error || "Error updating booking")
      console.error("Error:", error)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    const confirmDelete = window.confirm("Are you sure you want to delete this booking?");
    if (!confirmDelete) return;

    const confirmPermanentDelete = window.confirm(
      "This will permanently delete the booking. Do you want to proceed?"
    );
    if (!confirmPermanentDelete) return;

    try {
      const response = await axios.delete(`${import.meta.env.VITE_API_URL}/api/bookings/${id}`);
      // const response = await axios.delete(`${import.meta.env.VITE_API_URL}/api/bookings/${id}`);

      if (response.data.success) {
        toast.success("Booking deleted successfully");
        navigate("/bookings");
      } else {
        toast.error(response.data.message || "Failed to delete booking");
      }
    } catch (error) {
      toast.error("Error deleting booking");
      console.error("Error:", error);
    }
  };

  const handleInputChange = (field, value, nested = null) => {
    if (nested === 'pricing') {
      setBooking((prev) => {
        const currentPricing = prev.pricing || {};
        const newPricing = { ...currentPricing, [field]: value };

        // Auto-calculate logic
        const base = Number(field === 'basePrice' ? value : currentPricing.basePrice) || 0;
        const packaging = Number(field === 'packagingCharge' ? value : currentPricing.packagingCharge) || 0;
        const discount = Number(field === 'discount' ? value : (currentPricing.discount || 0)) || 0;
        
        if (field === 'basePrice' || field === 'packagingCharge') {
          // Update GST and Total when base or packaging changes
          const gst = Math.round((base + packaging) * 0.18 * 100) / 100;
          newPricing.tax = gst;
          newPricing.totalAmount = Math.round((base + packaging + gst - discount) * 100) / 100;
        } else if (field === 'tax') {
          // Update Total when GST is manually adjusted
          const gst = Number(value) || 0;
          newPricing.totalAmount = Math.round((base + packaging + gst - discount) * 100) / 100;
        } else if (field === 'discount') {
          // Update Total when discount changes
          const gst = Number(currentPricing.tax) || 0;
          newPricing.totalAmount = Math.round((base + packaging + gst - discount) * 100) / 100;
        }

        return {
          ...prev,
          pricing: newPricing,
        };
      });
      return;
    }

    if (nested === 'packageDetails' && field === 'weight') {
      setBooking((prev) => {
        const actualWeight = Number(value) || 0;
        const weightUnit = prev.packageDetails?.weightUnit || "kg";
        const actualInKg = weightUnit === "g" ? actualWeight / 1000 : actualWeight;
        const dims = prev.packageDetails?.dimensions || [];
        const volInKg = dims.reduce((acc, dim) => acc + ((Number(dim.length) * Number(dim.width) * Number(dim.height)) / 2700 || 0), 0);
        const calculatedChargeableWeightInKg = Math.max(actualInKg, volInKg);
        
        const chargeableWeightUnit = prev.packageDetails?.chargeableWeightUnit || "kg";
        const displayChargeable = chargeableWeightUnit === "g" ? calculatedChargeableWeightInKg * 1000 : calculatedChargeableWeightInKg;

        return {
          ...prev,
          packageDetails: {
            ...prev.packageDetails,
            weight: actualWeight,
            chargeableWeight: displayChargeable % 1 === 0 ? displayChargeable : Number(displayChargeable.toFixed(3)),
          }
        };
      });
      return;
    }

    if (nested === 'packageDetails' && field === 'weightUnit') {
      setBooking((prev) => {
        const actualWeight = Number(prev.packageDetails?.weight) || 0;
        const actualInKg = value === "g" ? actualWeight / 1000 : actualWeight;
        const dims = prev.packageDetails?.dimensions || [];
        const volInKg = dims.reduce((acc, dim) => acc + ((Number(dim.length) * Number(dim.width) * Number(dim.height)) / 2700 || 0), 0);
        const calculatedChargeableWeightInKg = Math.max(actualInKg, volInKg);
        
        const chargeableWeightUnit = value; // Sync with weightUnit
        const displayChargeable = chargeableWeightUnit === "g" ? calculatedChargeableWeightInKg * 1000 : calculatedChargeableWeightInKg;

        return {
          ...prev,
          packageDetails: {
            ...prev.packageDetails,
            weightUnit: value,
            chargeableWeightUnit: value,
            chargeableWeight: displayChargeable % 1 === 0 ? displayChargeable : Number(displayChargeable.toFixed(3)),
          }
        };
      });
      return;
    }

    if (nested) {
      setBooking((prev) => ({
        ...prev,
        [nested]: {
          ...prev?.[nested],
          [field]: value,
        },
      }))
    } else {
      setBooking((prev) => ({
        ...prev,
        [field]: value,
      }))
    }
  }

  const handleDimensionChange = (index, field, value) => {
    setBooking((prev) => {
      const newDimensions = [...(prev.packageDetails?.dimensions || [])];
      if (newDimensions[index]) {
        newDimensions[index] = { ...newDimensions[index], [field]: Number(value) || 0 };
      }

      const volInKg = newDimensions.reduce((acc, dim) => acc + ((Number(dim.length) * Number(dim.width) * Number(dim.height)) / 2700 || 0), 0);
      const actualWeight = Number(prev.packageDetails?.weight) || 0;
      const weightUnit = prev.packageDetails?.weightUnit || "kg";
      const actualInKg = weightUnit === "g" ? actualWeight / 1000 : actualWeight;
      const calculatedChargeableWeightInKg = Math.max(actualInKg, volInKg);

      const chargeableWeightUnit = prev.packageDetails?.chargeableWeightUnit || "kg";
      const displayChargeable = chargeableWeightUnit === "g" ? calculatedChargeableWeightInKg * 1000 : calculatedChargeableWeightInKg;

      return {
        ...prev,
        packageDetails: {
          ...prev.packageDetails,
          dimensions: newDimensions,
          volumetricWeight: volInKg,
          chargeableWeight: displayChargeable % 1 === 0 ? displayChargeable : Number(displayChargeable.toFixed(3)),
        },
      };
    });
  };

  const handleBoxQuantityChange = (qty) => {
    const newQty = parseInt(qty) || 1;
    setBooking((prev) => {
      const newDimensions = [...(prev.packageDetails?.dimensions || [])];

      if (newQty > newDimensions.length) {
        for (let i = newDimensions.length; i < newQty; i++) {
          newDimensions.push({ length: 0, width: 0, height: 0 });
        }
      } else if (newQty < newDimensions.length) {
        newDimensions.splice(newQty);
      }

      return {
        ...prev,
        packageDetails: {
          ...prev.packageDetails,
          boxQuantity: newQty,
          dimensions: newDimensions,
        },
      };
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 dark:text-gray-400">Booking not found</p>
      </div>
    )
  }

  return (
    <>
    <div className="p-3 sm:p-4 md:p-6">
      {/* Header Section - Now fully responsive */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-start sm:items-center gap-3 sm:gap-4 mb-4">
          <button
            onClick={() => (location.state?.from ? navigate(location.state.from) : navigate(-1))}
            title="Go Back"
            className="p-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:text-white shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white truncate">Booking Details</h1>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">Booking ID: {booking.bookingId || "N/A"}</p>
              {(booking.bookingSource === 'Agent' || booking.bookingSource === 'E-Docket' || booking.bookedByAgent || booking.agentUsername || booking.seededBy || (booking.notes && booking.notes.toLowerCase().includes('intake')) || (booking.notes && booking.notes.toLowerCase().includes('e-docket'))) ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded-full bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-800/40">
                    Booked by E-Docket: {booking.bookedByAgent || booking.agentUsername || booking.agentId?.name || (booking.createdBy?.role === 'agent' ? booking.createdBy?.name : null) || "Agent"}
                  </span>
                  {(booking.seededByName || booking.verifiedByName || (booking.seededBy && (booking.seededBy.name || booking.seededBy.username))) && (
                    <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40">
                      Synced by: {booking.seededByName || booking.verifiedByName || booking.seededBy?.name || booking.seededBy?.username || "Admin"}
                    </span>
                  )}
                </div>
              ) : (
                booking.createdBy && (
                  <span className="text-xs text-gray-500 font-medium">
                    Created by: {booking.createdBy?.name || booking.createdBy?.username || (booking.officeId ? "Office" : "Main Office")}
                  </span>
                )
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons - Responsive Layout */}
        <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3">
          {editMode ? (
            <>
              <button
                onClick={() => setEditMode(false)}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-white/10 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] text-sm sm:text-base"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full sm:w-auto px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50 flex items-center justify-center text-sm sm:text-base"
              >
                <Save className="h-4 w-4 mr-2" />
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </>
          ) : (
            <>
              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {!editMode ? (
                  <>
                    <button
                      onClick={handleDownloadOfficeLabel}
                      className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 border border-blue-200 transition-all font-bold text-xs"
                    >
                      <Tag className="h-4 w-4" />
                      Office Label
                    </button>

                    {booking.status !== 'cancelled' && (
                      <button
                        onClick={() => setCancelModalOpen(true)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 border border-red-200 transition-all font-bold text-xs"
                      >
                        <XCircle className="h-4 w-4" />
                        Cancel Order
                      </button>
                    )}

                    <button
                      onClick={() => {
                        if (!booking.estimatedDelivery) {
                          setShowETDPopup(true);
                          return;
                        }
                        setEditMode(true);
                      }}
                      className="flex items-center gap-2 px-3 py-1.5 bg-primary-50 text-primary-600 rounded-lg hover:bg-primary-100 border border-primary-200 transition-all font-bold text-xs"
                    >
                      <Edit2 className="h-4 w-4" />
                      Edit Order
                    </button>
                  </>
                ) : (
                  <></>
                )}
              </div>
              <button
                onClick={handleDelete}
                className="w-full sm:w-auto px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 text-sm sm:text-base"
              >
                Delete Booking
              </button>
              {booking.serviceType?.toLowerCase() === 'campus-parcel' && (
                <button
                  onClick={() => {
                    setRescheduleData({
                      type: "pickup",
                      date: booking.pickupDate ? new Date(booking.pickupDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
                      slot: booking.pickupSlot || "Anytime",
                      source: "customer"
                    });
                    setRescheduleModalOpen(true);
                  }}
                  className="w-full sm:w-auto px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 text-sm sm:text-base flex items-center justify-center gap-2 shadow-md transition-all active:scale-95"
                >
                  <Calendar className="h-4 w-4" />
                  Reschedule Timing
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Rider Assignment Section */}
      <div className="mb-4 sm:mb-6 bg-gradient-to-r from-orange-50 to-amber-50 dark:from-[#111111] dark:to-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 border border-orange-200 dark:border-white/10">
        <div className="flex items-center mb-3">
          <Bike className="h-5 w-5 text-orange-500 mr-2" />
          <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Rider Assignment</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Assignment Controls */}
          {booking.status === "pending" || (booking.serviceType === 'campus-parcel' && booking.status === 'empty_box_delivered') ? (
            <div className="bg-white dark:bg-[#1A1A1A]/50 p-4 rounded-xl border border-orange-100 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">Select Rider</label>
                  <select
                    value={assignmentData.riderId}
                    onChange={(e) => setAssignmentData({ ...assignmentData, riderId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
                  >
                    <option value="">Unassigned</option>
                    {riders.map(r => (
                      <option key={r._id} value={r._id}>{r.name} ({r.phone})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">Assigned For</label>
                  <select
                    value={assignmentData.assignedFor}
                    onChange={(e) => setAssignmentData({ ...assignmentData, assignedFor: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
                  >
                    <option value="pickup">Box Pickup</option>
                    <option value="delivery">Box Delivery</option>
                    <option value="both">Both (Pickup & Delivery)</option>
                  </select>
                </div>
              </div>
              <button
                onClick={() => handleAssignRider(assignmentData.riderId, assignmentData.assignedFor)}
                className="w-full py-2 bg-primary-600 text-white text-sm font-bold rounded-lg hover:bg-primary-700 transition-all shadow-md active:scale-95 flex items-center justify-center gap-2"
              >
                <Bike className="h-4 w-4" />
                {booking.status === 'empty_box_delivered' ? 'Assign for Box Pickup' : 'Confirm Assignment'}
              </button>
            </div>
          ) : (
            <div className={`${booking.status === 'cancelled' ? 'bg-red-50 border-red-200' : 'bg-orange-100/50 border-orange-200 dark:border-white/10'} border rounded-xl px-4 py-4 h-full flex flex-col justify-center`}>
              <p className={`text-sm ${booking.status === 'cancelled' ? 'text-red-800' : 'text-orange-800 dark:text-orange-400'} flex items-center`}>
                <span className="font-bold mr-2">Order Status:</span>
                <span className="capitalize">
                  {booking.serviceType?.toLowerCase() === 'campus-parcel' 
                    ? (booking.status === 'empty_box_delivered' ? 'Box Delivered (For Packing)' :
                       booking.status === 'filled_box_picked' ? 'Box Picked (Ready)' :
                       booking.status)
                    : booking.status}
                </span>
              </p>
              {booking.status === 'cancelled' && booking.rejectionReason && (
                <p className="mt-2 p-2 bg-white dark:bg-[#1A1A1A]/50 border border-red-100 rounded text-sm text-red-700 italic">
                  <span className="font-bold not-italic">REASON:</span> {booking.rejectionReason}
                </p>
              )}
              <p className={`text-xs ${booking.status === 'cancelled' ? 'text-red-600' : 'text-orange-600'} mt-1`}>
                {booking.status === 'cancelled'
                  ? "Order was rejected. Click 'Reschedule Order' if you want to make it assignable again."
                  : (booking.serviceType === 'campus-parcel' && booking.status === 'filled_box_picked')
                    ? "Box has been picked up. Final delivery assignment can be managed if needed."
                    : `Rider assignment is locked for ${booking.status} orders.`}
              </p>
              {booking.status === 'cancelled' && (
                <button
                  onClick={handleReschedule}
                  className="mt-3 px-4 py-1.5 bg-green-600 text-white text-xs font-bold rounded-md hover:bg-green-700 shadow-sm flex items-center gap-1 w-fit"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reschedule Order
                </button>
              )}
            </div>
          )}

          {/* Current Assignment Status */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase px-1">
              Live Assignment Status
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Pickup Rider Info */}
              <div className="bg-white dark:bg-[#1A1A1A] p-3 rounded-xl border border-blue-100 shadow-sm flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                  <Package className="h-5 w-5 text-blue-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-gray-400 uppercase leading-none mb-1">Pickup Rider</p>
                  <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {booking.pickupRider ? (typeof booking.pickupRider === 'object' ? booking.pickupRider.name : 'Rider Assigned') : 'Unassigned'}
                  </p>
                </div>
              </div>
              
              {/* Delivery Rider Info */}
              <div className="bg-white dark:bg-[#1A1A1A] p-3 rounded-xl border border-purple-100 shadow-sm flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-purple-50 flex items-center justify-center shrink-0">
                  <Truck className="h-5 w-5 text-purple-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-gray-400 uppercase leading-none mb-1">Delivery Rider</p>
                  <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {booking.deliveryRider ? (typeof booking.deliveryRider === 'object' ? booking.deliveryRider.name : 'Rider Assigned') : 'Unassigned'}
                  </p>
                </div>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Internal Roles Assignment */}
      <div className="mb-4 sm:mb-6 bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 border border-gray-100 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <User className="h-5 w-5 text-blue-500 mr-1" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Internal Roles (Performance Tracking)</h3>
            {(booking.isVendorBooking || booking.partnerId || booking.vendorId) && (
              <span className="px-2.5 py-0.5 bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-md border border-rose-200 dark:border-rose-500/30">
                Partner Order · Not Eligible for Incentive
              </span>
            )}
            {isCreator && (
              <span className="px-2 py-0.5 bg-green-50 text-green-700 text-xs font-bold rounded-md border border-green-200">
                Created by You
              </span>
            )}
            {!canEditRoles && (
              <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs font-medium rounded-md border border-gray-200 flex items-center gap-1">
                <Lock className="w-3 h-3 text-gray-400" />
                Only editable by creator ({booking?.createdBy?.name || booking?.bookedByAgent || 'Creator'})
              </span>
            )}
          </div>

          {/* Dedicated Roles Edit Controls */}
          {canEditRoles && (
            <div className="flex items-center gap-2">
              {rolesEditMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRolesEditMode(false)}
                    disabled={savingRoles}
                    className="px-3 py-1 text-xs font-semibold text-gray-600 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveInternalRoles}
                    disabled={savingRoles}
                    className="px-3 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingRoles ? "Saving..." : "Save Roles"}
                  </button>
                </>
              ) : !editMode ? (
                <button
                  type="button"
                  onClick={startEditingRoles}
                  className="px-3 py-1 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors flex items-center gap-1.5 shadow-2xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit Roles
                </button>
              ) : null}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Sales Agent */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Lead Generation (Lead by)</label>
            {rolesEditMode ? (
              <select
                value={tempRoles.salesAgent || ""}
                onChange={(e) => setTempRoles({ ...tempRoles, salesAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50/30 dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : editMode && canEditRoles ? (
              <select
                value={typeof booking.salesAgent === 'object' ? (booking.salesAgent?._id || '') : (booking.salesAgent || '')}
                onChange={(e) => setBooking({ ...booking, salesAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : (
              <p className="text-sm sm:text-base font-medium">
                {booking.salesAgent ? (
                  <span className="text-gray-900 dark:text-white">
                    {typeof booking.salesAgent === 'object' ? booking.salesAgent.name : 'Staff Assigned'}
                  </span>
                ) : (
                  <span className="text-gray-400 dark:text-gray-500 italic">None</span>
                )}
              </p>
            )}
          </div>

          {/* Handling Agent */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Lead Conversion (Handled by)</label>
            {rolesEditMode ? (
              <select
                value={tempRoles.handlingAgent || ""}
                onChange={(e) => setTempRoles({ ...tempRoles, handlingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50/30 dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : editMode && canEditRoles ? (
              <select
                value={typeof booking.handlingAgent === 'object' ? (booking.handlingAgent?._id || '') : (booking.handlingAgent || '')}
                onChange={(e) => setBooking({ ...booking, handlingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : (
              <p className="text-sm sm:text-base font-medium">
                {booking.handlingAgent ? (
                  <span className="text-gray-900 dark:text-white">
                    {typeof booking.handlingAgent === 'object' ? booking.handlingAgent.name : 'Staff Assigned'}
                  </span>
                ) : (
                  <span className="text-gray-400 dark:text-gray-500 italic">None</span>
                )}
              </p>
            )}
          </div>

          {/* Packaging Agent */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Dispatch by</label>
            {rolesEditMode ? (
              <select
                value={tempRoles.packagingAgent || ""}
                onChange={(e) => setTempRoles({ ...tempRoles, packagingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50/30 dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : editMode && canEditRoles ? (
              <select
                value={typeof booking.packagingAgent === 'object' ? (booking.packagingAgent?._id || '') : (booking.packagingAgent || '')}
                onChange={(e) => setBooking({ ...booking, packagingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : (
              <p className="text-sm sm:text-base font-medium">
                {booking.packagingAgent ? (
                  <span className="text-gray-900 dark:text-white">
                    {typeof booking.packagingAgent === 'object' ? booking.packagingAgent.name : 'Staff Assigned'}
                  </span>
                ) : (
                  <span className="text-gray-400 dark:text-gray-500 italic">None</span>
                )}
              </p>
            )}
          </div>

          {/* Tracking Agent */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tracking by</label>
            {rolesEditMode ? (
              <select
                value={tempRoles.trackingAgent || ""}
                onChange={(e) => setTempRoles({ ...tempRoles, trackingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-blue-50/30 dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : editMode && canEditRoles ? (
              <select
                value={typeof booking.trackingAgent === 'object' ? (booking.trackingAgent?._id || '') : (booking.trackingAgent || '')}
                onChange={(e) => setBooking({ ...booking, trackingAgent: e.target.value })}
                className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]"
              >
                <option value="">None</option>
                {riders.map(r => (
                  <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                ))}
              </select>
            ) : (
              <p className="text-sm sm:text-base font-medium">
                {booking.trackingAgent ? (
                  <span className="text-gray-900 dark:text-white">
                    {typeof booking.trackingAgent === 'object' ? booking.trackingAgent.name : 'Staff Assigned'}
                  </span>
                ) : (
                  <span className="text-gray-400 dark:text-gray-500 italic">None</span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Lead Generation vs Conversion 40% / 20%+20% Attribution Summary */}
        {(() => {
          const getAgentId = (a) => (typeof a === "object" ? a?._id : a) || "";
          const getAgentName = (a) => {
            if (!a) return "";
            if (typeof a === "object" && a.name) return a.name;
            const idStr = typeof a === "object" ? a._id : a;
            return riders.find((r) => r._id === idStr)?.name || "Staff Assigned";
          };
          const activeSales = rolesEditMode ? tempRoles.salesAgent : booking.salesAgent;
          const activeHandling = rolesEditMode ? tempRoles.handlingAgent : booking.handlingAgent;
          const salesId = getAgentId(activeSales);
          const handlingId = getAgentId(activeHandling);

          if (!booking.isVendorBooking && salesId && handlingId && salesId !== handlingId) {
            return (
              <div className="mt-3 px-3 py-2 rounded-lg bg-blue-50/80 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-800 dark:text-blue-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  40% Lead Share Split Equally (2 Employees):{" "}
                  <strong>{getAgentName(activeSales)} (20% Lead Gen)</strong> +{" "}
                  <strong>{getAgentName(activeHandling)} (20% Conversion)</strong>
                </span>
              </div>
            );
          }
          if (!booking.isVendorBooking && (salesId || handlingId)) {
            return (
              <div className="mt-3 px-3 py-2 rounded-lg bg-emerald-50/80 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Single Employee Attribution (Full 40%):{" "}
                  <strong>{getAgentName(activeSales || activeHandling)}</strong> receives full 40% Lead &amp; Conversion share
                </span>
              </div>
            );
          }
          return null;
        })()}

        {/* Admin Packing / Weight Penalty Control */}
        {isAdmin && (
          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            {booking.packingPenalty ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 font-semibold">
                  Packing/Weight Penalty Active · Dispatch EP Points Forfeited
                  {booking.packingPenaltyReason ? ` (${booking.packingPenaltyReason})` : ""}
                </span>
                <button
                  type="button"
                  disabled={savingPenalty}
                  onClick={() => handleTogglePackingPenalty(false)}
                  className="px-2.5 py-1 rounded-md bg-gray-100 hover:bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-200 font-semibold disabled:opacity-50"
                >
                  {savingPenalty ? "Updating..." : "Clear Penalty"}
                </button>
              </div>
            ) : showPenaltyForm ? (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="Reason (e.g. Overweight / Box damaged)"
                  value={penaltyReasonInput}
                  onChange={(e) => setPenaltyReasonInput(e.target.value)}
                  className="px-3 py-1 text-xs border border-rose-300 rounded-lg dark:bg-[#1A1A1A] dark:text-white min-w-[240px]"
                />
                <button
                  type="button"
                  disabled={savingPenalty}
                  onClick={() => handleTogglePackingPenalty(true)}
                  className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {savingPenalty ? "Applying..." : "Confirm Forfeit Dispatch Pts"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPenaltyForm(false)}
                  className="px-2.5 py-1 bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 rounded-lg text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full text-xs text-gray-500 dark:text-gray-400">
                <span>Packing &amp; Weight Compliance: Eligible (No penalty)</span>
                <button
                  type="button"
                  onClick={() => setShowPenaltyForm(true)}
                  className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 font-semibold"
                >
                  Flag Packing/Weight Penalty
                </button>
              </div>
            )}
          </div>
        )}
        
        {(isAdmin || canEditRoles) && booking?.roleChangesHistory?.length > 0 && (
          <div className="mt-6 border-t border-gray-200 dark:border-white/10 pt-4">
            <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-orange-500" />
                Internal Role Change &amp; Attribution Log
              </span>
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {booking.roleChangesHistory.length} {booking.roleChangesHistory.length === 1 ? "entry" : "entries"}
              </span>
            </h4>
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
              {booking.roleChangesHistory.slice().reverse().map((change, idx) => {
                const changedByName =
                  change.updatedByName ||
                  (typeof change.updatedBy === "object" ? (change.updatedBy?.name || change.updatedBy?.username) : "") ||
                  "Admin / System";
                const changedByRole =
                  change.updatedByRole ||
                  (typeof change.updatedBy === "object" ? change.updatedBy?.role : "") ||
                  "";
                const readableAction = (change.action || "Updated Role")
                  .replace("salesAgent", "Lead Generation (Lead by)")
                  .replace("handlingAgent", "Lead Conversion (Handled by)")
                  .replace("packagingAgent", "Dispatch by")
                  .replace("trackingAgent", "Tracking by");
                return (
                  <div key={idx} className="bg-gray-50 dark:bg-[#111111] p-3 rounded-lg text-sm border border-gray-200/80 dark:border-white/10">
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-1">
                      <span className="font-semibold text-gray-900 dark:text-gray-100 text-xs sm:text-sm">
                        {readableAction}
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400">
                        {change.timestamp ? new Date(change.timestamp).toLocaleString() : ""}
                      </span>
                    </div>
                    <p className="text-gray-700 dark:text-gray-300 text-xs mb-1.5">
                      {change.oldValueName && change.newValueName
                        ? `${change.oldValueName} → ${change.newValueName}`
                        : change.details}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 font-semibold text-gray-700 dark:text-gray-200">
                        Changed by: {changedByName}{changedByRole ? ` (${changedByRole})` : ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Converted Customer Lead Origin Banner */}
        {booking.leadId && (
          <div className="lg:col-span-2 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 dark:from-emerald-950/20 dark:via-[#1A1A1A] dark:to-emerald-950/20 border-2 border-emerald-300 dark:border-emerald-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                🎯
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Converted Lead Order
                  </span>
                  <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-[10px] font-black rounded-md border border-emerald-300">
                    Lead &rarr; Order Pipeline
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                  Originated from Customer Lead: <strong className="text-emerald-900 dark:text-emerald-100">{booking.leadName || booking.senderDetails?.name}</strong> {booking.leadPhone && <span>({booking.leadPhone})</span>}
                </p>
              </div>
            </div>
            <Link
              to="/leads"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <span>View In Leads Deck</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Corporate Partner Account Banner */}
        <div className="lg:col-span-2">
          {booking.isVendorBooking && (booking.partnerName || booking.partnerId || booking.vendorId) ? (
            <div className="bg-gradient-to-r from-pink-50 via-purple-50 to-pink-50 dark:from-pink-950/20 dark:via-[#1A1A1A] dark:to-pink-950/20 border-2 border-pink-200 dark:border-pink-500/30 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-pink-600 to-rose-500 text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                    {(booking.partnerName || booking.vendorId || "P").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-pink-700 dark:text-pink-300">Corporate Partner Account</span>
                      {(booking.partnerId || (booking.vendorId?.startsWith('PAT') ? booking.vendorId : '')) && (
                        <span className="px-2 py-0.5 bg-pink-100 dark:bg-pink-900/50 text-pink-700 dark:text-pink-300 text-xs font-mono font-bold rounded-md border border-pink-200 dark:border-pink-500/30">
                          {booking.partnerId || booking.vendorId}
                        </span>
                      )}
                    </div>
                    <h4 className="text-lg font-black text-gray-900 dark:text-white mt-0.5">
                      {booking.partnerName || booking.vendorId}
                    </h4>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-pink-500/10 text-pink-600 dark:text-pink-400 font-bold text-xs rounded-full border border-pink-500/20">
                    B2B Client Order
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl p-3 flex items-center justify-between text-xs font-medium text-gray-600 dark:text-gray-400">
              <span className="font-semibold text-gray-700 dark:text-gray-300">Customer Account: Direct Retail Customer</span>
              <span className="text-[10px] uppercase font-bold text-gray-500 bg-gray-200 dark:bg-white/10 px-2 py-0.5 rounded">Individual</span>
            </div>
          )}
        </div>

        {/* Sender Details */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6">
          <div className="flex items-center mb-4">
            <User className="h-5 w-5 text-primary-500 mr-2" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Sender Details</h3>
          </div>
          <div className="space-y-3 sm:space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.senderDetails.name}
                  onChange={(e) => handleInputChange("name", e.target.value, "senderDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.senderDetails.name}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Phone</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.senderDetails.phone}
                  onChange={(e) => handleInputChange("phone", e.target.value, "senderDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.senderDetails.phone}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
              {editMode ? (
                <input
                  type="email"
                  value={booking.senderDetails.email || ""}
                  onChange={(e) => handleInputChange("email", e.target.value, "senderDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.senderDetails.email || "N/A"}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Address Line 1</label>
              {editMode ? (
                <textarea
                  value={booking.senderDetails.address}
                  onChange={(e) => handleInputChange("address", e.target.value, "senderDetails")}
                  rows={2}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.senderDetails.address}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Address Line 2 (Optional)</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.senderDetails.address2 || ""}
                  onChange={(e) => handleInputChange("address2", e.target.value, "senderDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.senderDetails.address2 || "N/A"}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pincode</label>
                {editMode ? (
                  <input
                    type="text"
                    value={booking.senderDetails.pincode}
                    onChange={(e) => handleInputChange("pincode", e.target.value, "senderDetails")}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.senderDetails.pincode}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                {editMode ? (
                  <input
                    type="text"
                    value={booking.senderDetails.city || ""}
                    onChange={(e) => handleInputChange("city", e.target.value, "senderDetails")}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.senderDetails.city || "N/A"}</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Receiver Details */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6">
          <div className="flex items-center mb-4">
            <MapPin className="h-5 w-5 text-primary-500 mr-2" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Receiver Details</h3>
          </div>
          <div className="space-y-3 sm:space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.receiverDetails.name}
                  onChange={(e) => handleInputChange("name", e.target.value, "receiverDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.receiverDetails.name}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Phone</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.receiverDetails.phone}
                  onChange={(e) => handleInputChange("phone", e.target.value, "receiverDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.receiverDetails.phone}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
              {editMode ? (
                <input
                  type="email"
                  value={booking.receiverDetails.email || ""}
                  onChange={(e) => handleInputChange("email", e.target.value, "receiverDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.receiverDetails.email || "N/A"}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Address Line 1</label>
              {editMode ? (
                <textarea
                  value={booking.receiverDetails.address}
                  onChange={(e) => handleInputChange("address", e.target.value, "receiverDetails")}
                  rows={2}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.receiverDetails.address}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Address Line 2 (Optional)</label>
              {editMode ? (
                <input
                  type="text"
                  value={booking.receiverDetails.address2 || ""}
                  onChange={(e) => handleInputChange("address2", e.target.value, "receiverDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.receiverDetails.address2 || "N/A"}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pincode</label>
                {editMode ? (
                  <input
                    type="text"
                    value={booking.receiverDetails.pincode}
                    onChange={(e) => handleInputChange("pincode", e.target.value, "receiverDetails")}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.receiverDetails.pincode}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                {editMode ? (
                  <input
                    type="text"
                    value={booking.receiverDetails.city || ""}
                    onChange={(e) => handleInputChange("city", e.target.value, "receiverDetails")}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.receiverDetails.city || "N/A"}</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Billing Details */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 lg:col-span-2">
          <div className="flex items-center mb-4">
            <User className="h-5 w-5 text-primary-500 mr-2" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Billing Details</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Bill To</label>
              {editMode ? (
                <select
                  value={booking.billingDetails?.billTo || "Sender"}
                  onChange={(e) => handleInputChange("billTo", e.target.value, "billingDetails")}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                >
                  <option value="Sender">Same as Sender</option>
                  <option value="Receiver">Same as Receiver</option>
                  <option value="Other">Other</option>
                </select>
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.billingDetails?.billTo || "Sender"}</p>
              )}
            </div>
            
            {booking.billingDetails?.billTo === 'Other' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Billing Name</label>
                  {editMode ? (
                    <input
                      type="text"
                      value={booking.billingDetails?.name || ""}
                      onChange={(e) => handleInputChange("name", e.target.value, "billingDetails")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.billingDetails?.name || "N/A"}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Billing Phone</label>
                  {editMode ? (
                    <input
                      type="text"
                      value={booking.billingDetails?.phone || ""}
                      onChange={(e) => handleInputChange("phone", e.target.value, "billingDetails")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.billingDetails?.phone || "N/A"}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Billing Address</label>
                  {editMode ? (
                    <textarea
                      value={booking.billingDetails?.address || ""}
                      onChange={(e) => handleInputChange("address", e.target.value, "billingDetails")}
                      rows={2}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.billingDetails?.address || "N/A"}</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Shipping Courier & Docket Details */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 lg:col-span-2">
          <div className="flex items-center mb-4">
            <Truck className="h-5 w-5 text-primary-500 mr-2" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Shipping Courier & Docket</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Courier Partner</label>
              {editMode ? (
                <>
                  <select
                    value={otherVendor ? "Other" : (booking.courierName || booking.vendorName || "")}
                    onChange={(e) => {
                      if (e.target.value === "Other") {
                        setOtherVendor(true)
                        handleInputChange("courierName", "")
                        handleInputChange("vendorName", "")
                      } else {
                        setOtherVendor(false)
                        handleInputChange("courierName", e.target.value)
                        handleInputChange("vendorName", e.target.value)
                        fetchNextDocket(e.target.value)
                      }
                    }}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Select Courier Partner</option>
                    <option value="BlueDart">BlueDart</option>
                    <option value="DTDC (Hirak)">DTDC (Hirak)</option>
                    <option value="DTDC (Sanjay)">DTDC (Sanjay)</option>
                    <option value="Delhivery">Delhivery</option>
                    <option value="Safe Express">Safe Express</option>
                    <option value="India Post">India Post</option>
                    <option value="I Carry">I Carry</option>
                    <option value="Other">Other</option>
                  </select>
                  {otherVendor && (
                    <input
                      type="text"
                      value={booking.courierName || booking.vendorName || ""}
                      onChange={(e) => {
                        handleInputChange("courierName", e.target.value)
                        handleInputChange("vendorName", e.target.value)
                      }}
                      placeholder="Type Courier Name"
                      className="w-full mt-2 px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  )}
                </>
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white capitalize">{booking.courierName || booking.vendorName || "Not Assigned"}</p>
              )}
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Courier Tracking ID / Docket</label>
                {editMode && !isTrackingIdEditable && (
                  <button
                    onClick={() => {
                      if (initialTrackingId) {
                        setUnassignModal({ open: true })
                      } else {
                        setIsTrackingIdEditable(true)
                        handleInputChange("vendorTrackingId", "")
                      }
                    }}
                    className="text-[10px] font-bold text-teal-600 dark:text-teal-400 hover:text-teal-700 uppercase tracking-wider bg-teal-50 dark:bg-teal-500/10 px-2 py-1 rounded-md transition-colors"
                  >
                    Manual Entry
                  </button>
                )}
              </div>
              {editMode ? (
                <div className="relative">
                  <input
                    type="text"
                    value={booking.vendorTrackingId || ""}
                    onChange={(e) => handleInputChange("vendorTrackingId", e.target.value)}
                    readOnly={!isTrackingIdEditable}
                    className={`w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 pr-10 ${!isTrackingIdEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
                    placeholder={isTrackingIdEditable ? "Enter Tracking ID manually..." : "Select Courier to auto-fetch..."}
                  />
                  {isTrackingIdEditable && booking.vendorTrackingId && (
                    <button
                      onClick={() => handleInputChange("vendorTrackingId", "")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-red-500 transition-colors"
                      title="Clear Tracking ID"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <p className="text-sm sm:text-base font-mono font-bold text-gray-900 dark:text-white">{booking.vendorTrackingId || "Not Assigned"}</p>
                  {booking.vendorTrackingId && (
                    (booking.courierName || booking.vendorName || "").toLowerCase().includes("delhivery") ? (
                      <a href="https://www.delhivery.com/tracking" target="_blank" rel="noopener noreferrer" className="text-xs text-orange-600 hover:underline font-medium">Track on Delhivery &rarr;</a>
                    ) : (booking.courierName || booking.vendorName || "").toLowerCase().includes("dtdc") ? (
                      <a href="https://www.dtdc.com/track-your-shipment/" target="_blank" rel="noopener noreferrer" className="text-xs text-red-600 hover:underline font-medium">Track on DTDC &rarr;</a>
                    ) : null
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Shifting Details - ONLY FOR SHIFTING SERVICE */}
        {booking.serviceType === 'shifting' && (
          <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 lg:col-span-2">
            <div className="flex items-center mb-4">
              <Truck className="h-5 w-5 text-purple-500 mr-2" />
              <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Shifting Details</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Vehicle Type</label>
                {editMode ? (
                  <select
                    value={booking.shiftingDetails?.vehicleType || ""}
                    onChange={(e) => setBooking(prev => ({ ...prev, shiftingDetails: { ...prev.shiftingDetails, vehicleType: e.target.value } }))}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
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
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.shiftingDetails?.vehicleType || "N/A"}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Items to Shift</label>
                {editMode ? (
                  <input
                    type="text"
                    value={booking.shiftingDetails?.itemsDescription || ""}
                    onChange={(e) => setBooking(prev => ({ ...prev, shiftingDetails: { ...prev.shiftingDetails, itemsDescription: e.target.value } }))}
                    placeholder="e.g. Sofa, Fridge, Beds..."
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.shiftingDetails?.itemsDescription || "N/A"}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pickup Floor</label>
                {editMode ? (
                  <select
                    value={booking.shiftingDetails?.senderFloor || "Ground"}
                    onChange={(e) => setBooking(prev => ({ ...prev, shiftingDetails: { ...prev.shiftingDetails, senderFloor: e.target.value } }))}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="Ground">Ground Floor</option>
                    <option value="1st">1st Floor</option>
                    <option value="2nd">2nd Floor</option>
                    <option value="3rd">3rd Floor</option>
                    <option value="4th">4th Floor</option>
                    <option value="5th+">5th Floor & Above</option>
                  </select>
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.shiftingDetails?.senderFloor || "Ground"}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Floor</label>
                {editMode ? (
                  <select
                    value={booking.shiftingDetails?.receiverFloor || "Ground"}
                    onChange={(e) => setBooking(prev => ({ ...prev, shiftingDetails: { ...prev.shiftingDetails, receiverFloor: e.target.value } }))}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="Ground">Ground Floor</option>
                    <option value="1st">1st Floor</option>
                    <option value="2nd">2nd Floor</option>
                    <option value="3rd">3rd Floor</option>
                    <option value="4th">4th Floor</option>
                    <option value="5th+">5th Floor & Above</option>
                  </select>
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.shiftingDetails?.receiverFloor || "Ground"}</p>
                )}
              </div>
              <div className="flex items-center gap-6 sm:col-span-2">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${booking.shiftingDetails?.liftAvailable ? 'bg-green-100 text-green-700 dark:bg-green-500/10 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
                    {booking.shiftingDetails?.liftAvailable ? '✓' : '✗'} Lift Available
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${booking.shiftingDetails?.laborRequired ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
                    {booking.shiftingDetails?.laborRequired ? '✓' : '✗'} Labor Required
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Logistics & Timing - ONLY FOR CAMPUS PARCEL */}
        {booking.serviceType === 'campus-parcel' && (
          <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 lg:col-span-1">
            <div className="flex items-center mb-4">
              <Truck className="h-5 w-5 text-primary-500 mr-2" />
              <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Logistics & Picking</h3>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pickup Method</label>
                  {editMode ? (
                    <select
                      value={booking.pickupMethod || "hub"}
                      onChange={(e) => handleInputChange("pickupMethod", e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="hub">Self (At Hub)</option>
                      <option value="doorstep">Doorstep Pickup</option>
                    </select>
                  ) : (
                    <p className="text-sm font-medium text-gray-900 dark:text-white capitalize">{booking.pickupMethod || "hub"}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pickup Slot</label>
                  {editMode ? (
                    <input
                      type="text"
                      value={booking.pickupSlot || ""}
                      onChange={(e) => handleInputChange("pickupSlot", e.target.value)}
                      placeholder="e.g. 10AM - 2PM"
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm text-gray-900 dark:text-white">{booking.pickupSlot || "N/A"}</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Booking Date</label>
                  {editMode && isAdmin ? (
                    <input
                      type="date"
                      value={(booking.bookingDate || booking.createdAt) ? (/^\d{4}-\d{2}-\d{2}$/.test(String(booking.bookingDate || "")) ? booking.bookingDate : new Date(booking.bookingDate || booking.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) : ""}
                      onChange={(e) => handleInputChange("bookingDate", e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm text-gray-900 dark:text-white">
                      {(booking.bookingDate || booking.createdAt) ? new Date(booking.bookingDate || booking.createdAt).toLocaleDateString('en-IN') : "N/A"}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pickup Date</label>
                  {editMode ? (
                    <input
                      type="date"
                      value={booking.pickupDate ? new Date(booking.pickupDate).toISOString().split('T')[0] : ""}
                      onChange={(e) => handleInputChange("pickupDate", e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm text-gray-900 dark:text-white">{booking.pickupDate ? new Date(booking.pickupDate).toLocaleDateString() : "N/A"}</p>
                  )}
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider">Box/Material Delivery</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Type</label>
                    {editMode ? (
                      <select
                        value={booking.boxDeliveryType || "self"}
                        onChange={(e) => handleInputChange("boxDeliveryType", e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                      >
                        <option value="self">Self Collection</option>
                        <option value="delivered">Company Delivered</option>
                      </select>
                    ) : (
                      <p className="text-sm font-medium text-gray-900 dark:text-white capitalize">{booking.boxDeliveryType || "self"}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Slot</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={booking.boxDeliverySlot || ""}
                        onChange={(e) => handleInputChange("boxDeliverySlot", e.target.value)}
                        placeholder="e.g. Afternoon"
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                      />
                    ) : (
                      <p className="text-sm text-gray-900 dark:text-white">{booking.boxDeliverySlot || "N/A"}</p>
                    )}
                  </div>
                </div>
                <div className="mt-4">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Box Delivery Date</label>
                  {editMode ? (
                    <input
                      type="date"
                      value={booking.boxDeliveryDate ? new Date(booking.boxDeliveryDate).toISOString().split('T')[0] : ""}
                      onChange={(e) => handleInputChange("boxDeliveryDate", e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm text-gray-900 dark:text-white">{booking.boxDeliveryDate ? new Date(booking.boxDeliveryDate).toLocaleDateString() : "N/A"}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Package Details */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6">
          <div className="flex items-center mb-4">
            <Package className="h-5 w-5 text-primary-500 mr-2" />
            <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Package Details</h3>
          </div>
          <div className="space-y-3 sm:space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Actual Weight</label>
                {editMode ? (
                  <div className="flex">
                    <input
                      type="number"
                      value={booking.packageDetails.weight}
                      onChange={(e) => handleInputChange("weight", Number.parseFloat(e.target.value), "packageDetails")}
                      className="flex-1 px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-l-lg focus:ring-2 focus:ring-primary-500"
                    />
                    <select
                      value={booking.packageDetails.weightUnit}
                      onChange={(e) => handleInputChange("weightUnit", e.target.value, "packageDetails")}
                      className="px-2 sm:px-3 py-2 text-sm sm:text-base border border-l-0 border-gray-300 dark:border-white/10 rounded-r-lg focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="g">g</option>
                      <option value="kg">kg</option>
                    </select>
                  </div>
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">
                    {booking.packageDetails.weight} {booking.packageDetails.weightUnit}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Chargeable Weight</label>
                {editMode ? (
                  <div className="flex">
                    <input
                      type="number"
                      value={booking.packageDetails.chargeableWeight || ""}
                      onChange={(e) => handleInputChange("chargeableWeight", Number.parseFloat(e.target.value), "packageDetails")}
                      className="flex-1 px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-l-lg focus:ring-2 focus:ring-primary-500"
                    />
                    <select
                      value={booking.packageDetails.chargeableWeightUnit || "kg"}
                      onChange={(e) => handleInputChange("chargeableWeightUnit", e.target.value, "packageDetails")}
                      className="px-2 sm:px-3 py-2 text-sm sm:text-base border border-l-0 border-gray-300 dark:border-white/10 rounded-r-lg focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="g">g</option>
                      <option value="kg">kg</option>
                    </select>
                  </div>
                ) : (
                  <p className="text-sm sm:text-base text-gray-900 dark:text-white">
                    {booking.packageDetails.chargeableWeight || booking.packageDetails.weight || 0} {booking.packageDetails.chargeableWeightUnit || booking.packageDetails.weightUnit || "kg"}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Service Type</label>
                {editMode ? (
                  <>
                    <select
                      value={booking.serviceType}
                      onChange={(e) => handleInputChange("serviceType", e.target.value)}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="courier">Courier</option>
                      <option value="shifting">Shifting</option>
                      <option value="local">Local</option>
                      <option value="international">International</option>
                      <option value="surface">Surface</option>
                      <option value="air">Air</option>
                      <option value="express">Express</option>
                      <option value="premium">Premium</option>
                      <option value="campus-parcel">Campus Parcel</option>
                    </select>
                    {booking.serviceType === "premium" && (
                      <div className="mt-2 space-y-2">
                        <select
                          value={booking.premiumItemType || ""}
                          onChange={(e) => handleInputChange("premiumItemType", e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-orange-200 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-orange-500 bg-orange-50 dark:bg-[#1A1A1A] font-medium"
                        >
                          <option value="">Select Category</option>
                          <option value="Documents">Documents</option>
                          <option value="Mobile Phones">Mobile Phones</option>
                          <option value="Electronics">Electronics</option>
                          <option value="Medicine">Medicine</option>
                          <option value="Other">Other</option>
                        </select>
                        {booking.premiumItemType === "Other" && (
                          <input
                            type="text"
                            value={booking.otherPremiumItem || ""}
                            onChange={(e) => handleInputChange("otherPremiumItem", e.target.value)}
                            placeholder="Describe item..."
                            className="w-full px-3 py-2 text-sm border border-orange-200 dark:border-white/10 rounded-lg bg-orange-50 dark:bg-[#1A1A1A]"
                          />
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white capitalize font-bold">{booking.serviceType}</p>
                    {booking.serviceType?.toLowerCase() === "premium" && booking.premiumItemType && (
                      <div className="bg-orange-50 dark:bg-[#1A1A1A] px-2 py-1 rounded border border-orange-100 flex flex-col gap-1">
                        <p className="text-[10px] text-orange-600 font-black uppercase tracking-widest">Premium Category</p>
                        <p className="text-sm font-bold text-orange-900">{booking.premiumItemType}</p>
                        {booking.premiumItemType === "Other" && booking.otherPremiumItem && (
                          <p className="text-xs text-orange-700 italic">"{booking.otherPremiumItem}"</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="border-t pt-4 mt-2">
              <div className="flex justify-between items-center mb-2">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300">Dimensions</label>
                {editMode ? (
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] uppercase font-bold text-gray-400">Box Quantity:</label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={booking.packageDetails?.boxQuantity || 1}
                      onChange={(e) => handleBoxQuantityChange(e.target.value)}
                      className="w-16 px-2 py-1 text-xs border border-gray-300 dark:border-white/10 rounded focus:ring-1 focus:ring-primary-500 outline-none font-bold text-center"
                    />
                  </div>
                ) : (
                  <span className="text-[10px] bg-gray-100 dark:bg-white/5 px-2 py-0.5 rounded-full font-bold text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-white/10 uppercase">
                    {booking.packageDetails?.boxQuantity || 1} Box{(booking.packageDetails?.boxQuantity || 1) > 1 ? 'es' : ''}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3">
                {editMode ? (
                  (booking.packageDetails?.dimensions || []).map((dim, idx) => (
                    <div key={idx} className="bg-gray-50 dark:bg-[#111111] p-3 rounded-lg border border-gray-200 dark:border-white/10 shadow-sm relative pt-6">
                      <span className="absolute top-2 left-2 bg-orange-100 text-orange-600 rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-bold border border-orange-200 dark:border-white/10">
                        {idx + 1}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] uppercase text-gray-400 font-bold mb-1">Length</label>
                          <input
                            type="number"
                            value={dim.length || 0}
                            onChange={(e) => handleDimensionChange(idx, "length", e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-white/10 rounded focus:ring-1 focus:ring-primary-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase text-gray-400 font-bold mb-1">Width</label>
                          <input
                            type="number"
                            value={dim.width || 0}
                            onChange={(e) => handleDimensionChange(idx, "width", e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-white/10 rounded focus:ring-1 focus:ring-primary-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase text-gray-400 font-bold mb-1">Height</label>
                          <input
                            type="number"
                            value={dim.height || 0}
                            onChange={(e) => handleDimensionChange(idx, "height", e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-white/10 rounded focus:ring-1 focus:ring-primary-500 outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  booking.packageDetails?.dimensions && Array.isArray(booking.packageDetails.dimensions) ? (
                    booking.packageDetails.dimensions.map((dim, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-sm bg-gray-50 dark:bg-[#111111] p-2 rounded border border-gray-100 dark:border-white/5">
                        <span className="w-5 h-5 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center text-[10px] font-bold">{idx + 1}</span>
                        <span className="font-semibold">{dim.length || 0}</span>
                        <span className="text-gray-400">×</span>
                        <span className="font-semibold">{dim.width || 0}</span>
                        <span className="text-gray-400">×</span>
                        <span className="font-semibold">{dim.height || 0}</span>
                        <span className="text-gray-400 ml-1">cm</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm bg-gray-50 dark:bg-[#111111] p-2 rounded border border-gray-100 dark:border-white/5 flex items-center gap-2">
                      <span className="w-5 h-5 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center text-[10px] font-bold">1</span>
                      <span className="font-semibold">{booking.packageDetails?.dimensions?.length || 0}</span>
                      <span className="text-gray-400">×</span>
                      <span className="font-semibold">{booking.packageDetails?.dimensions?.width || 0}</span>
                      <span className="text-gray-400">×</span>
                      <span className="font-semibold">{booking.packageDetails?.dimensions?.height || 0}</span>
                      <span className="text-gray-400 ml-1">cm</span>
                    </div>
                  )
                )}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Description</label>
              {editMode ? (
                <textarea
                  value={booking.packageDetails.description || ""}
                  onChange={(e) => handleInputChange("description", e.target.value, "packageDetails")}
                  rows={2}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                />
              ) : (
                <p className="text-sm sm:text-base text-gray-900 dark:text-white break-words">{booking.packageDetails.description || "N/A"}</p>
              )}
            </div>

            {/* Content Display - NEW */}
            {(booking.packageDetails?.edlContents?.length > 0 || booking.packageDetails?.otherContentText || editMode) && (
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
                <label className="block text-xs font-bold text-blue-600 uppercase mb-2">Package Contents</label>
                {booking.packageDetails?.edlContents?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {booking.packageDetails.edlContents.map((content, idx) => (
                      <span key={idx} className="bg-white dark:bg-[#1A1A1A] px-2 py-0.5 rounded text-[11px] font-medium text-blue-700 border border-blue-200">
                        {content}
                      </span>
                    ))}
                  </div>
                )}
                {editMode ? (
                  <div className="mt-2 text-xs">
                    <label className="block text-gray-400 font-bold mb-1 uppercase tracking-tighter">Other / Custom Content</label>
                    <input
                      type="text"
                      value={booking.packageDetails?.otherContentText || ""}
                      onChange={(e) => handleInputChange("otherContentText", e.target.value, "packageDetails")}
                      placeholder="e.g. Special documents"
                      className="w-full px-2 py-1.5 border border-blue-200 rounded focus:ring-1 focus:ring-blue-500 outline-none italic"
                    />
                  </div>
                ) : (
                  booking.packageDetails?.otherContentText && (
                    <p className="text-xs text-blue-800 bg-white dark:bg-[#1A1A1A] p-2 rounded border border-blue-100 italic">
                      <span className="font-bold not-italic mr-1">Other:</span> {booking.packageDetails.otherContentText}
                    </p>
                  )
                )}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Status</label>
              {editMode ? (
                <select
                  value={booking.status}
                  onChange={(e) => handleInputChange("status", e.target.value)}
                  className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  {booking.serviceType?.toLowerCase() === 'campus-parcel' && (
                    <>
                      <option value="empty_box_delivered">Box Delivered (For Packing)</option>
                      <option value="filled_box_picked">Box Picked (Ready)</option>
                    </>
                  )}
                  <option value="picked">Picked</option>
                  <option value="in-transit">In Transit</option>
                  <option value="out-for-delivery">Out for Delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              ) : (
                <span
                  className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${booking.status === "delivered"
                    ? "bg-green-100 text-green-800"
                    : booking.status === "cancelled"
                      ? "bg-red-100 text-red-800"
                      : booking.status === "pending"
                        ? "bg-yellow-100 text-yellow-800"
                        : "bg-blue-100 text-blue-800"
                    }`}
                >
                  {booking.serviceType?.toLowerCase() === 'campus-parcel' 
                    ? (booking.status === 'empty_box_delivered' ? 'Box Delivered (For Packing)' :
                       booking.status === 'filled_box_picked' ? 'Box Picked (Ready)' :
                       booking.status)
                    : booking.status}
                </span>
              )}
            </div>
          </div>
        </div>


        {/* Pricing & Payment Details */}
        {(() => {
          const isPartnerOrder = Boolean(booking.isVendorBooking || booking.partnerId || booking.vendorId);
          const effectiveTotal = Number(booking.pricing?.totalAmount) > 0
            ? Number(booking.pricing.totalAmount)
            : (() => {
                const base = Number(booking.pricing?.basePrice) || 0;
                if (base > 0) {
                  const tax = Number(booking.pricing?.tax) || 0;
                  const pkg = Number(booking.pricing?.packagingCharge) || 0;
                  const disc = Number(booking.pricing?.discount || booking.couponDiscount) || 0;
                  return Math.round((base + tax + pkg - disc) * 100) / 100;
                }
                return 0;
              })();
          const displayBasePrice = (
            isPartnerOrder &&
            !Number(booking.pricing?.basePrice) &&
            !Number(booking.pricing?.tax) &&
            !Number(booking.pricing?.packagingCharge) &&
            effectiveTotal > 0
          ) ? effectiveTotal : (booking.pricing?.basePrice || 0);
          const customerOrderAmt = Number(booking.customerAmount || booking.codAmount || 0);
          const vendorPaidAmt = Number(booking.vendorPaidAmount || 0);
          const vendorDueAmt = Math.max(0, Math.round((effectiveTotal - vendorPaidAmt) * 100) / 100);
          const vendorStatus = booking.vendorPaymentStatus || "Pending";

          return (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center">
              <CreditCard className="h-5 w-5 text-primary-500 mr-2" />
              <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">Pricing & Payment</h3>
            </div>
            {isPartnerOrder && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30">
                Two-Sided Payment (Customer + Partner)
              </span>
            )}
          </div>

          <div className="space-y-4">
            {/* SIDE 1: Partner / Booking Rate Breakdown */}
            <div className={isPartnerOrder ? "p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-3" : "space-y-3 sm:space-y-4"}>
              {isPartnerOrder && (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Partner Billing (Partner &rarr; Engineer's Parcel)
                  </span>
                  <span className={`inline-flex px-2 py-0.5 text-[11px] font-bold rounded-full ${
                    vendorStatus === "Paid"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"
                      : vendorStatus === "Partially Paid"
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                      : "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300"
                  }`}>
                    Partner: {vendorStatus}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Base Price</label>
                  {editMode ? (
                    <input
                      type="number"
                      value={displayBasePrice}
                      onChange={(e) => handleInputChange("basePrice", Number(e.target.value), "pricing")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white">₹{displayBasePrice}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Packaging</label>
                  {editMode ? (
                    <input
                      type="number"
                      value={booking.pricing?.packagingCharge || 0}
                      onChange={(e) => handleInputChange("packagingCharge", Number(e.target.value), "pricing")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white">₹{booking.pricing?.packagingCharge || 0}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">GST (18%)</label>
                  {editMode ? (
                    <input
                      type="number"
                      value={booking.pricing?.tax || 0}
                      onChange={(e) => handleInputChange("tax", Number(e.target.value), "pricing")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
                    />
                  ) : (
                    <p className="text-sm sm:text-base text-gray-900 dark:text-white">₹{booking.pricing?.tax || 0}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {isPartnerOrder ? "Total Partner Charge" : "Total Amount"}
                  </label>
                  {editMode ? (
                    <input
                      type="number"
                      value={booking.pricing?.totalAmount || 0}
                      onChange={(e) => handleInputChange("totalAmount", Number(e.target.value), "pricing")}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 font-semibold"
                    />
                  ) : (
                    <p className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white">₹{effectiveTotal}</p>
                  )}
                </div>
              </div>

              {/* Partner-to-EP Settlement Fields (for Partner Bookings) */}
              {isPartnerOrder && (
                <div className="pt-3 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">Partner Payment Status</label>
                    {editMode ? (
                      <select
                        value={vendorStatus}
                        onChange={(e) => {
                          const nextStatus = e.target.value;
                          setBooking(prev => ({
                            ...prev,
                            vendorPaymentStatus: nextStatus,
                            vendorPaidAmount: nextStatus === "Paid" && !Number(prev.vendorPaidAmount) ? effectiveTotal : (nextStatus === "Pending" ? 0 : prev.vendorPaidAmount)
                          }));
                        }}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Partially Paid">Partially Paid</option>
                        <option value="Paid">Paid</option>
                      </select>
                    ) : (
                      <p className="text-sm font-bold text-gray-900 dark:text-white">{vendorStatus}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">
                      Partner Paid Amount {(!editMode && vendorDueAmt > 0) ? `(Due: ₹${vendorDueAmt})` : ""}
                    </label>
                    {editMode ? (
                      <input
                        type="number"
                        min={0}
                        value={vendorPaidAmt}
                        onChange={(e) => {
                          const paid = Number(e.target.value) || 0;
                          const due = effectiveTotal - paid;
                          const nextStatus = effectiveTotal > 0 && due <= 0 ? "Paid" : (paid > 0 ? "Partially Paid" : "Pending");
                          setBooking(prev => ({
                            ...prev,
                            vendorPaidAmount: paid,
                            vendorPaymentStatus: nextStatus
                          }));
                        }}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      />
                    ) : (
                      <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        ₹{vendorPaidAmt} {vendorDueAmt > 0 && <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold">(Due ₹{vendorDueAmt})</span>}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">Partner Payment Mode</label>
                    {editMode ? (
                      <select
                        value={booking.vendorPaymentMethod || ""}
                        onChange={(e) => handleInputChange("vendorPaymentMethod", e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      >
                        <option value="">Not Set</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="NEFT/RTGS">NEFT / RTGS</option>
                        <option value="Cash">Cash</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    ) : (
                      <p className="text-sm text-gray-800 dark:text-gray-200">{booking.vendorPaymentMethod || "—"}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">Partner Payment Date</label>
                    {editMode ? (
                      <input
                        type="date"
                        value={booking.vendorPaymentDate ? new Date(booking.vendorPaymentDate).toISOString().split('T')[0] : ""}
                        onChange={(e) => handleInputChange("vendorPaymentDate", e.target.value || null)}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      />
                    ) : (
                      <p className="text-sm text-gray-800 dark:text-gray-200">
                        {booking.vendorPaymentDate ? new Date(booking.vendorPaymentDate).toLocaleDateString() : "—"}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {(booking.couponCode || booking.pricing?.discount > 0 || editMode) && (
              <div className="p-3 bg-green-50 border border-green-100 rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center">
                    <Tag className="h-4 w-4 text-green-600 mr-2" />
                    <span className="text-sm font-bold text-green-800 uppercase tracking-tight">Coupon Details</span>
                  </div>
                  {!editMode && booking.couponCode && (
                    <span className="bg-white dark:bg-[#1A1A1A] px-2 py-0.5 rounded text-[11px] font-bold text-green-700 border border-green-200">
                      {booking.couponCode}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {editMode ? (
                    <>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">Coupon Code</label>
                        <input
                          type="text"
                          value={booking.couponCode || ""}
                          onChange={(e) => handleInputChange("couponCode", e.target.value.toUpperCase())}
                          className="w-full px-2 py-1.5 text-xs border border-green-200 rounded focus:ring-1 focus:ring-green-500"
                          placeholder="CODE"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">Discount amount</label>
                        <input
                          type="number"
                          value={booking.pricing?.discount || 0}
                          onChange={(e) => handleInputChange("discount", Number(e.target.value), "pricing")}
                          className="w-full px-2 py-1.5 text-xs border border-green-200 rounded focus:ring-1 focus:ring-green-500"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <p className="text-[10px] text-green-600 font-bold uppercase">Code Applied</p>
                        <p className="text-sm text-green-900 font-medium">{booking.couponCode || 'None'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-green-600 font-bold uppercase">Discount Given</p>
                        <p className="text-sm text-green-900 font-bold">- ₹{booking.pricing?.discount || booking.couponDiscount || 0}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* SIDE 2: Customer-End Payment (Manipulatable via Partner API & Admin) */}
            <div className={isPartnerOrder ? "p-3.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-500/20 space-y-3" : "space-y-3"}>
              {isPartnerOrder && (
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-blue-800 dark:text-blue-300">
                    Customer End Payment (Customer &harr; Partner / COD)
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-[#111111] text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                    Synced with Partner API
                  </span>
                </div>
              )}

              {isPartnerOrder && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      Customer Order / COD Amount
                    </label>
                    {editMode ? (
                      <input
                        type="number"
                        min={0}
                        value={customerOrderAmt}
                        onChange={(e) => {
                          const amt = Number(e.target.value) || 0;
                          setBooking(prev => ({
                            ...prev,
                            customerAmount: amt,
                            codAmount: prev.paymentMethod === "COD" ? amt : prev.codAmount
                          }));
                        }}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      />
                    ) : (
                      <p className="text-sm font-bold text-gray-900 dark:text-white">
                        ₹{customerOrderAmt}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      Customer Amount Received
                    </label>
                    {editMode ? (
                      <input
                        type="number"
                        min={0}
                        value={booking.amountReceived || 0}
                        onChange={(e) => handleInputChange("amountReceived", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                      />
                    ) : (
                      <p className="text-sm font-bold text-gray-900 dark:text-white">
                        ₹{booking.amountReceived || 0}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {isPartnerOrder ? "Customer Payment Status" : "Payment Status"}
                  </label>
                  {editMode ? (
                    <select
                      value={booking.paymentStatus || "pending"}
                      onChange={(e) => handleInputChange("paymentStatus", e.target.value)}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                    >
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                      <option value="partial">Partial</option>
                      <option value="failed">Failed</option>
                      <option value="refunded">Refunded</option>
                    </select>
                  ) : (
                    <span
                      className={`inline-flex px-2.5 py-1 text-xs font-semibold rounded-full capitalize ${booking.paymentStatus === "paid"
                        ? "bg-green-100 text-green-800"
                        : booking.paymentStatus === "partial"
                          ? "bg-blue-100 text-blue-800"
                        : booking.paymentStatus === "failed"
                          ? "bg-red-100 text-red-800"
                          : "bg-yellow-100 text-yellow-800"
                        }`}
                    >
                      {booking.paymentStatus || "pending"}
                    </span>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {isPartnerOrder ? "Customer Payment Method" : "Payment Method"}
                  </label>
                  {editMode ? (
                    <select
                      value={booking.paymentMethod || "COD"}
                      onChange={(e) => handleInputChange("paymentMethod", e.target.value)}
                      className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-[#111111]"
                    >
                      <option value="COD">Cash on Delivery (COD)</option>
                      <option value="online">Online / Prepaid</option>
                    </select>
                  ) : (
                    <p className="text-sm sm:text-base font-medium text-gray-900 dark:text-white">
                      {booking.paymentMethod === "online" || booking.paymentMethod === "Online" ? "Online / Prepaid" : (booking.paymentMethod || "COD")}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Payment Link Section */}
            <div className="pt-2 border-t border-gray-100 dark:border-white/5">
                <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Razorpay Payment Link</label>
                {booking.paymentLink ? (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                    <a 
                      href={booking.paymentLink} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline text-sm font-mono break-all bg-blue-50 px-3 py-2 rounded-lg border border-blue-100 flex-1"
                    >
                      {booking.paymentLink}
                    </a>
                    <button
                      onClick={handleSendPaymentLink}
                      disabled={sendingLink}
                      className="w-full sm:w-auto px-4 py-2 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-700 transition-all flex items-center justify-center gap-2"
                    >
                      {sendingLink ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CreditCard className="w-3 h-3" />}
                      RESEND
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={handleSendPaymentLink}
                      disabled={sendingLink || effectiveTotal <= 0}
                      className="w-full px-4 py-3 bg-indigo-600 text-white text-sm font-bold rounded-xl hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {sendingLink ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                      GENERATE & SEND PAYMENT LINK
                    </button>
                    {effectiveTotal <= 0 && (
                      <p className="text-[10px] text-red-500 mt-1 font-medium italic">* Amount must be greater than 0 to generate a link</p>
                    )}
                  </>
                )}
            </div>
          </div>
        </div>
          );
        })()}

        {/* 💰 Shipment Cost & Profit Margin Card */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6 mt-4 sm:mt-6 border-l-4 border-emerald-500">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center">
              <Wallet className="h-5 w-5 text-emerald-600 dark:text-emerald-400 mr-2" />
              <div>
                <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span>Shipment Cost & Profit Margin</span>
                  {booking.expenses?.taxCalculationMode && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                      Saved: {booking.expenses.taxCalculationMode === "without_gst" ? "Excl. GST" : "With GST"}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Direct courier, packaging, rider, labour & commission costs with live margin
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* With / Without GST Calculation Toggle */}
              <div className="inline-flex items-center bg-gray-100 dark:bg-white/10 p-0.5 rounded-lg border border-gray-200 dark:border-white/10 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setCardGstMode("with_gst")}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    cardGstMode === "with_gst"
                      ? "bg-white dark:bg-emerald-600 text-gray-900 dark:text-white shadow-xs font-black"
                      : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                  }`}
                >
                  With GST
                </button>
                <button
                  type="button"
                  onClick={() => setCardGstMode("without_gst")}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    cardGstMode === "without_gst"
                      ? "bg-white dark:bg-emerald-600 text-gray-900 dark:text-white shadow-xs font-black"
                      : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                  }`}
                >
                  Without GST
                </button>
              </div>

              <button
                onClick={handleOpenCostModal}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Costs</span>
              </button>
            </div>
          </div>

          {(() => {
            const grossBilled = Number(booking.pricing?.totalAmount || booking.totalAmount || 0) || (() => {
              const base = Number(booking.pricing?.basePrice) || 0;
              if (base > 0) {
                const tax = Number(booking.pricing?.tax) || 0;
                const pkg = Number(booking.pricing?.packagingCharge) || 0;
                const disc = Number(booking.pricing?.discount || booking.couponDiscount) || 0;
                return Math.round((base + tax + pkg - disc) * 100) / 100;
              }
              return 0;
            })();
            const taxAmount = Number(booking.pricing?.tax || 0) || Math.round(grossBilled - (grossBilled / 1.18));
            const netRevenue = Math.max(0, grossBilled - taxAmount);
            const activeRevenue = cardGstMode === "without_gst" ? netRevenue : grossBilled;

            const courierCost = Number(booking.expenses?.courierCost || 0);
            const packagingCost = Number(booking.expenses?.packagingCost || 0);
            const riderCost = Number(booking.expenses?.riderCost || 0);
            const labourCost = Number(booking.expenses?.labourCost || 0);
            const commissionAmount = Number(booking.expenses?.commissionAmount || 0);
            const otherCost = Number(booking.expenses?.otherCost || 0);

            const totalDirect = courierCost + packagingCost + riderCost + labourCost + commissionAmount + otherCost;
            const netProfit = activeRevenue - totalDirect;
            const margin = activeRevenue > 0 ? ((netProfit / activeRevenue) * 100).toFixed(1) : 0;
            const isProfit = netProfit >= 0;

            return (
              <div className="space-y-4 text-xs">
                {/* Cost Breakdown Grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 p-3.5 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-white/5">
                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">
                      {cardGstMode === "without_gst" ? "Net Rev (Excl. Tax):" : "Customer Billed:"}
                    </span>
                    <p className="font-bold text-sm text-gray-900 dark:text-white font-mono mt-0.5">
                      ₹{activeRevenue.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {cardGstMode === "without_gst" ? `Gross: ₹${grossBilled}` : `Tax: ₹${taxAmount}`}
                    </span>
                  </div>

                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">Carrier Freight:</span>
                    <p className="font-bold text-sm text-amber-600 dark:text-amber-400 font-mono mt-0.5">
                      ₹{courierCost.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400">DTDC / 3PL</span>
                  </div>

                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">Packaging:</span>
                    <p className="font-bold text-sm text-gray-700 dark:text-gray-300 font-mono mt-0.5">
                      ₹{packagingCost.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400">Boxes & material</span>
                  </div>

                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">Rider / Fuel:</span>
                    <p className="font-bold text-sm text-gray-700 dark:text-gray-300 font-mono mt-0.5">
                      ₹{riderCost.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400">Pickup & drop</span>
                  </div>

                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">Labour Cost:</span>
                    <p className="font-bold text-sm text-indigo-600 dark:text-indigo-400 font-mono mt-0.5">
                      ₹{labourCost.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400 truncate block" title={booking.expenses?.labourRemarks || ""}>
                      {booking.expenses?.labourCount ? `${booking.expenses.labourCount} lab` : "Loading / helper"}
                    </span>
                  </div>

                  <div>
                    <span className="text-gray-500 dark:text-gray-400 font-medium block">Commission:</span>
                    <p className="font-bold text-sm text-purple-600 dark:text-purple-400 font-mono mt-0.5">
                      ₹{commissionAmount.toLocaleString("en-IN")}
                    </p>
                    <span className="text-[10px] text-gray-400 truncate block" title={booking.expenses?.commissionPayee || ""}>
                      {booking.expenses?.commissionPayee || "Broker / referral"}
                    </span>
                  </div>
                </div>

                {/* Shifting / Labour Details Pills if present */}
                {(labourCost > 0 || commissionAmount > 0 || otherCost > 0) && (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 bg-blue-50/50 dark:bg-blue-950/20 rounded-lg border border-blue-100 dark:border-blue-900/30 text-[11px]">
                    <span className="font-bold text-blue-700 dark:text-blue-300">Cost Details:</span>
                    {labourCost > 0 && (
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111] text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-white/10 font-mono">
                        👷 {booking.expenses?.labourCount ? `${booking.expenses.labourCount} Labourers` : "Labour"}
                        {booking.expenses?.labourRatePerPerson ? ` @ ₹${booking.expenses.labourRatePerPerson}/person` : ""}
                        {booking.expenses?.labourRemarks ? ` (${booking.expenses.labourRemarks})` : ""}
                      </span>
                    )}
                    {commissionAmount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111] text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/40 font-mono">
                        🤝 Commission: ₹{commissionAmount} {booking.expenses?.commissionPayee ? `to ${booking.expenses.commissionPayee}` : ""}
                      </span>
                    )}
                    {otherCost > 0 && (
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-white/10 font-mono">
                        Other: ₹{otherCost}
                      </span>
                    )}
                  </div>
                )}

                {/* Net Profit Banner */}
                <div
                  className={`p-4 rounded-xl flex items-center justify-between border ${
                    isProfit
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-200"
                      : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/40 text-rose-900 dark:text-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {isProfit ? (
                      <TrendingUp className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                    ) : (
                      <TrendingDown className="w-5 h-5 text-rose-600 flex-shrink-0" />
                    )}
                    <div>
                      <span className="font-black text-xs uppercase tracking-wider block">
                        Order Net Profit ({cardGstMode === "without_gst" ? "Net Without GST" : "Gross With GST"})
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400">
                        Total Direct Outflow: ₹{totalDirect.toLocaleString("en-IN")} • Revenue Basis: ₹{activeRevenue.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-black font-mono block">
                      ₹{netProfit.toLocaleString("en-IN")}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/60 dark:bg-white/10">
                      {margin}% Margin
                    </span>
                  </div>
                </div>

                {booking.expenses?.notes && (
                  <p className="text-[11px] text-gray-400 italic">
                    Note: {booking.expenses.notes}
                  </p>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Notes */}
      {(booking.notes || editMode) && (
        <div className="mt-4 sm:mt-6 bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-4 sm:p-6">
          <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white mb-4">Notes</h3>
          {editMode ? (
            <textarea
              value={booking.notes || ""}
              onChange={(e) => handleInputChange("notes", e.target.value)}
              rows={3}
              className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
              placeholder="Add notes..."
            />
          ) : (
            <p className="text-sm sm:text-base text-gray-900 dark:text-white">{booking.notes || "No notes available"}</p>
          )}
        </div>
      )}




      {/* Tracking History Section */}



      {/* Tracking History Section */}
      {/* Estimated Delivery Section */}
      <div className="mt-6 bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-6">
        <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
          Estimated Delivery (ETD)
        </h3>
        {editMode ? (
          <input
            type="text"
            value={booking.estimatedDelivery || ""}
            onChange={(e) => handleInputChange("estimatedDelivery", e.target.value)}
            placeholder="e.g. 3-5 Business Days or March 30"
            className="w-full px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500"
          />
        ) : (
          <p className="text-gray-900 dark:text-white">
            {booking.estimatedDelivery || "No ETD assigned"}
          </p>
        )}
      </div>

      {/* ETD Missing Popup */}
      {showETDPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-xl shadow-2xl max-w-md w-full p-6 animate-in zoom-in duration-200">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Missing Estimated Delivery</h3>
            <p className="text-gray-600 dark:text-gray-400 mb-6 text-sm">
              The Estimated Delivery (ETD) has not been set for this booking yet. Please provide it now or continue anyway.
            </p>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Estimated Delivery Time</label>
                <input
                  type="text"
                  placeholder="e.g. 3-5 Business Days"
                  value={tempETD}
                  onChange={(e) => setTempETD(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                  autoFocus
                />
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => {
                    if (tempETD.trim()) {
                      handleInputChange("estimatedDelivery", tempETD);
                    }
                    setShowETDPopup(false);
                    setEditMode(true);
                  }}
                  className="w-full py-2.5 bg-primary-600 text-white font-bold rounded-lg hover:bg-primary-700 transition-colors"
                >
                  Save & Edit
                </button>
                <button
                  onClick={() => {
                    setShowETDPopup(false);
                    setEditMode(true);
                  }}
                  className="w-full py-2.5 bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300 font-bold rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Edit Later
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {rolesEnforcementModal.open && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black bg-opacity-60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-orange-100">
            <div className="bg-orange-50 dark:bg-orange-900/20 px-6 py-4 border-b border-orange-100 dark:border-orange-500/20">
              <h3 className="text-lg font-bold text-orange-800 dark:text-orange-400">Complete Internal Roles First</h3>
              <p className="text-sm text-orange-600 dark:text-orange-300 mt-1">
                You must assign all internal roles and provide a description before marking this package as Delivered.
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Lead Generation (Lead by)</label>
                  <select
                    value={typeof booking.salesAgent === 'object' ? booking.salesAgent?._id : (booking.salesAgent || '')}
                    onChange={(e) => setBooking({ ...booking, salesAgent: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] border-gray-300 dark:border-white/10"
                  >
                    <option value="">None</option>
                    {riders.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Lead Conversion (Handled by)</label>
                  <select
                    value={typeof booking.handlingAgent === 'object' ? booking.handlingAgent?._id : (booking.handlingAgent || '')}
                    onChange={(e) => setBooking({ ...booking, handlingAgent: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] border-gray-300 dark:border-white/10"
                  >
                    <option value="">None</option>
                    {riders.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Dispatch by</label>
                  <select
                    value={typeof booking.packagingAgent === 'object' ? booking.packagingAgent?._id : (booking.packagingAgent || '')}
                    onChange={(e) => setBooking({ ...booking, packagingAgent: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] border-gray-300 dark:border-white/10"
                  >
                    <option value="">None</option>
                    {riders.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Tracking by</label>
                  <select
                    value={typeof booking.trackingAgent === 'object' ? booking.trackingAgent?._id : (booking.trackingAgent || '')}
                    onChange={(e) => setBooking({ ...booking, trackingAgent: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] border-gray-300 dark:border-white/10"
                  >
                    <option value="">None</option>
                    {riders.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                  </select>
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Delivery Description / Note</label>
                <textarea
                  value={booking.internalRolesDescription || ''}
                  onChange={(e) => setBooking({ ...booking, internalRolesDescription: e.target.value })}
                  placeholder="Describe delivery details..."
                  rows={3}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white dark:bg-[#111111] ${!booking.internalRolesDescription ? 'border-red-300' : 'border-gray-300 dark:border-white/10'}`}
                />
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => {
                    const missingRoles = !booking.isVendorBooking && (!booking.salesAgent || !booking.handlingAgent || !booking.packagingAgent || !booking.trackingAgent || !booking.internalRolesDescription);
                    if (missingRoles) {
                      toast.error("Please fill all required fields before proceeding.");
                      return;
                    }
                    
                    // Proceed with delivery
                    setRolesEnforcementModal({ open: false, trackData: null, isMainSave: false });
                    
                    if (rolesEnforcementModal.isMainSave) {
                      setDeliveryNotifyModal({ open: true, type: "save", data: null });
                    } else {
                      setDeliveryNotifyModal({ open: true, type: "tracking", data: rolesEnforcementModal.trackData });
                    }
                  }}
                  className="flex-1 py-2 bg-orange-600 text-white font-bold rounded-lg hover:bg-orange-700 transition-all"
                >
                  Confirm & Proceed
                </button>
                <button
                  onClick={() => {
                    // Cancel delivery
                    setRolesEnforcementModal({ open: false, trackData: null, isMainSave: false });
                    if (rolesEnforcementModal.isMainSave) {
                      setBooking(prev => ({ ...prev, status: "out-for-delivery" })); // Revert status
                    } else if (rolesEnforcementModal.trackData) {
                       setBooking(prev => ({ ...prev, newStatus: "" }));
                    }
                  }}
                  className="flex-1 py-2 bg-gray-100 text-gray-700 font-bold rounded-lg hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Notification Confirmation Popup */}
      {deliveryNotifyModal.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black bg-opacity-60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden animate-in zoom-in duration-300 border border-green-100">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce duration-1000">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Marked as Delivered!</h3>
              <p className="text-gray-600 dark:text-gray-400 text-sm mb-6">
                Would you like to send a delivery confirmation email (with review link) to the customer?
              </p>
              
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    if (deliveryNotifyModal.type === "save") {
                      handleSave(true);
                    } else {
                      handleTrackingSave(deliveryNotifyModal.data, true);
                    }
                  }}
                  className="py-3 bg-green-600 text-white font-bold rounded-xl hover:bg-green-700 transition-all shadow-lg shadow-green-100 flex items-center justify-center gap-2"
                >
                  <Mail className="w-4 h-4" />
                  Yes, Send
                </button>
                <button
                  onClick={() => {
                    if (deliveryNotifyModal.type === "save") {
                      handleSave(false);
                    } else {
                      handleTrackingSave(deliveryNotifyModal.data, false);
                    }
                  }}
                  className="py-3 bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300 font-bold rounded-xl hover:bg-gray-200 transition-all"
                >
                  No, Skip
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 bg-white dark:bg-[#1A1A1A] rounded-lg shadow p-6">
        {(() => {
          const attention = getVerificationAttention(booking);
          return (
            <>
              {/* Header with Title, Attention Badge, and Mark as Checked Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 pb-3 border-b border-gray-100 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">Tracking History</h3>
                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${attention.badgeClass}`}>
                      {attention.tier === 'checked' && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
                      {attention.tier === 'day1' && <Clock className="w-3 h-3 text-yellow-500" />}
                      {attention.tier === 'day2' && <AlertTriangle className="w-3 h-3 text-orange-500" />}
                      {attention.tier === 'day3_plus' && <AlertCircle className="w-3 h-3 text-red-500" />}
                      {attention.tier === 'new' && <Clock className="w-3 h-3 text-blue-500" />}
                      {attention.tier === 'closed' && <CheckCircle2 className="w-3 h-3 text-gray-400" />}
                      <span>{attention.label}</span>
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Chronological shipment events and operational verification logs</p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleMarkChecked}
                    disabled={markingChecked}
                    className="px-4 py-2 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50 active:scale-95 cursor-pointer"
                  >
                    {markingChecked ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>Recording Verification...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{booking?.lastCheckedAt ? "Mark Checked Again" : "Mark as Checked"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Prominent Attention Alert Card */}
              {attention.needsAttention ? (
                <div className={`mb-5 p-3.5 rounded-2xl border flex items-start gap-3 ${
                  attention.tier === 'day3_plus' ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300' :
                  attention.tier === 'day2' ? 'bg-orange-500/10 border-orange-500/30 text-orange-700 dark:text-orange-300' :
                  'bg-yellow-500/10 border-yellow-500/30 text-yellow-700 dark:text-yellow-300'
                }`}>
                  {attention.tier === 'day3_plus' ? <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" /> :
                   attention.tier === 'day2' ? <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" /> :
                   <Clock className="w-5 h-5 text-yellow-500 shrink-0 mt-0.5" />}
                  <div className="flex-1">
                    <div className="font-bold text-xs uppercase tracking-wider">
                      {attention.tier === 'day3_plus' ? '🚨 Critical Attention Needed - 3+ Days Overdue' :
                       attention.tier === 'day2' ? '⚠️ High Attention Needed - 2 Days Unchecked' :
                       '⚠️ Attention Needed - 1 Day Unchecked'}
                    </div>
                    <div className="text-xs mt-1 leading-relaxed">
                      {attention.message} Please review the courier tracking movement logs below, inspect carrier tracking if needed, and click <strong>"Mark as Checked"</strong> to confirm you have verified this shipment.
                    </div>
                  </div>
                </div>
              ) : booking?.lastCheckedAt ? (
                <div className="mb-5 p-3 rounded-2xl border bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span><strong>Verified & Up to Date:</strong> Checked by <span className="font-bold">{booking.lastCheckedByName || "Staff"}</span> on {new Date(booking.lastCheckedAt).toLocaleString()} ({getTimeAgo(booking.lastCheckedAt)})</span>
                  </div>
                </div>
              ) : null}
            </>
          );
        })()}

        {(() => {
          const validTracking = (Array.isArray(booking?.trackingHistory) ? booking.trackingHistory : []).filter(track => {
            const desc = (track?.description || '').toLowerCase();
            return !desc.includes('seed') && !desc.includes('sync to main') && !desc.includes('verified and seeded') && !desc.includes('booking verified by');
          });

          if (validTracking.length === 0) {
            return (
              <div className="py-6 text-center bg-gray-50 dark:bg-white/5 rounded-xl border border-dashed border-gray-200 dark:border-white/10">
                <Truck className="w-8 h-8 text-gray-400 mx-auto mb-2 opacity-60" />
                <p className="text-sm font-medium text-gray-600 dark:text-gray-300">No courier movement updates recorded yet</p>
                <p className="text-xs text-gray-400 mt-0.5">Physical parcel tracking events will appear here once movement is logged.</p>
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {validTracking.map((track, index) => (
                <div key={track._id || index} className="border-b pb-2">
                  {track.editing ? (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                        <input
                          type="text"
                          value={track.status}
                          onChange={(e) =>
                            setBooking((prev) => {
                              const newHistory = [...prev.trackingHistory]
                              const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                              if (realIdx !== -1) newHistory[realIdx].status = e.target.value;
                              return { ...prev, trackingHistory: newHistory }
                            })
                          }
                          className="w-full px-2 py-1 border rounded"
                        />
                        <input
                          type="text"
                          value={track.location}
                          onChange={(e) =>
                            setBooking((prev) => {
                              const newHistory = [...prev.trackingHistory]
                              const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                              if (realIdx !== -1) newHistory[realIdx].location = e.target.value;
                              return { ...prev, trackingHistory: newHistory }
                            })
                          }
                          className="w-full px-2 py-1 border rounded"
                        />
                      </div>
                      <textarea
                        value={track.description}
                        onChange={(e) =>
                          setBooking((prev) => {
                            const newHistory = [...prev.trackingHistory]
                            const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                            if (realIdx !== -1) newHistory[realIdx].description = e.target.value;
                            return { ...prev, trackingHistory: newHistory }
                          })
                        }
                        rows={2}
                        className="w-full px-2 py-1 border rounded mb-2"
                      />
                      <div className="mb-2">
                        <input
                          type="datetime-local"
                          value={(() => {
                            if (!track.timestamp) return "";
                            try {
                              const date = new Date(track.timestamp);
                              if (isNaN(date.getTime())) return "";
                              date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
                              return date.toISOString().slice(0, 16);
                            } catch (e) {
                              return "";
                            }
                          })()}
                          onChange={(e) =>
                            setBooking((prev) => {
                              const newHistory = [...prev.trackingHistory]
                              const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                              if (realIdx !== -1) {
                                newHistory[realIdx].timestamp = e.target.value ? new Date(e.target.value).toISOString() : new Date().toISOString();
                              }
                              return { ...prev, trackingHistory: newHistory }
                            })
                          }
                          className="w-full px-2 py-1 border rounded text-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleTrackingSave(track)}
                          className="px-3 py-1 bg-primary-500 text-white rounded hover:bg-primary-600"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => {
                            setBooking((prev) => {
                              const newHistory = [...prev.trackingHistory]
                              const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                              if (realIdx !== -1) newHistory[realIdx].editing = false;
                              return { ...prev, trackingHistory: newHistory }
                            })
                          }}
                          className="px-3 py-1 border rounded hover:bg-gray-50 dark:bg-[#111111]"
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-gray-700 dark:text-gray-300">
                        <span className="font-semibold">Status:</span> {
                          track?.status === 'empty_box_delivered' ? 'Empty Box Delivered' :
                          track?.status === 'filled_box_picked' ? 'Filled Box Picked' :
                          track?.status || "—"
                        }
                      </p>
                      <p className="text-sm text-gray-700 dark:text-gray-300">
                        <span className="font-semibold">Location:</span> {track?.location || "—"}
                      </p>
                      <p className="text-sm text-gray-700 dark:text-gray-300">
                        <span className="font-semibold">Description:</span> {track?.description || "—"}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {track?.timestamp ? new Date(track.timestamp).toLocaleString() : "—"}
                      </p>
                      {editMode && (
                        <div className="flex items-center gap-3 mt-1">
                          <button
                            onClick={() =>
                              setBooking((prev) => {
                                const newHistory = [...prev.trackingHistory]
                                const realIdx = newHistory.findIndex(t => (t._id && track._id && t._id === track._id) || t === track);
                                if (realIdx !== -1) newHistory[realIdx].editing = true;
                                return { ...prev, trackingHistory: newHistory }
                              })
                            }
                            className="px-2 py-1 text-sm text-blue-600 hover:text-blue-800 hover:underline font-medium"
                          >
                            Edit
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm("Are you sure you want to completely delete this tracking update? This cannot be undone.")) return;
                              try {
                                setSaving(true);
                                const targetUrl = track._id
                                  ? `${import.meta.env.VITE_API_URL}/api/bookings/${id}/tracking/${track._id}`
                                  : `${import.meta.env.VITE_API_URL}/api/bookings/${id}/tracking`; // fallback though rare

                                if (!track._id) {
                                  toast.error("Cannot delete a tracking item without ID");
                                  return;
                                }

                                const response = await axios.delete(targetUrl);
                                toast.success("Tracking update deleted");
                                setBooking(response.data);
                              } catch (err) {
                                console.error(err);
                                toast.error("Failed to delete tracking update");
                              } finally {
                                setSaving(false);
                              }
                            }}
                            className="px-2 py-1 text-sm text-red-600 hover:text-red-800 hover:underline font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          );
        })()}

        {/* Quick Tracking Entry Form (Always Visible) */}
      </div>

      <div className="mt-6 bg-orange-50 dark:bg-[#1A1A1A] border border-orange-200 dark:border-white/10 rounded-lg shadow-sm p-4 sm:p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-2 h-full bg-primary-500"></div>

        <div className="flex items-center justify-between mb-5">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white flex items-center">
            <Truck className="w-5 h-5 mr-2 text-primary-500" />
            Quick Tracking Update
          </h3>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 dark:text-orange-400 border border-orange-200 dark:border-white/10">
            Manual Entry
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4">
          {/* Status */}
          <div className="col-span-1 md:col-span-2">
            <label className="block text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Status</label>
            <select
              value={booking?.newStatus || ""}
              onChange={(e) => setBooking((prev) => ({ ...prev, newStatus: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-md focus:ring-1 focus:ring-primary-500 bg-white dark:bg-[#1A1A1A] dark:text-white"
            >
              <option value="" disabled>Select...</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Booked</option>
              <option value="picked">Picked</option>
              <option value="in-transit">In Transit</option>
              <option value="reached">Reached destination</option>
              <option value="out-for-delivery">Out for Delivery</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {/* Location */}
          <div className="col-span-1 md:col-span-2">
            <label className="block text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Location</label>
            <input
              type="text"
              placeholder="e.g. Delhi Hub"
              value={booking?.newLocation || ""}
              onChange={(e) => setBooking((prev) => ({ ...prev, newLocation: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-md bg-white dark:bg-[#1A1A1A] focus:ring-1 focus:ring-primary-500"
            />
          </div>

          {/* Description */}
          <div className="col-span-1 md:col-span-3">
            <label className="block text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes / Description (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Out for delivery"
              value={booking?.newDescription || ""}
              onChange={(e) => setBooking((prev) => ({ ...prev, newDescription: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-md bg-white dark:bg-[#1A1A1A] focus:ring-1 focus:ring-primary-500"
              list="desc-templates"
            />
            <datalist id="desc-templates">
              <option value="Item reached your nearest location" />
              <option value="Out for delivery" />
              <option value="Item moved to next destination" />
              <option value="Connected to next facility" />
              <option value="Item left to facility" />
              <option value="Order canceled" />
              <option value="Item delivered successfully" />
            </datalist>
          </div>

          {/* DateTime Selection */}
          <div className="col-span-1 md:col-span-3">
            <label className="block text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date & Time</label>
            <input
              type="datetime-local"
              value={booking?.newTimestamp || (() => {
                const now = new Date();
                now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                return now.toISOString().slice(0, 16);
              })()}
              onChange={(e) => setBooking((prev) => ({ ...prev, newTimestamp: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-md bg-white dark:bg-[#1A1A1A] focus:ring-1 focus:ring-primary-500"
            />
          </div>


          {/* Submit Button */}
          <div className="col-span-1 md:col-span-2 flex items-end">
            <button
              onClick={() => {
                const { newStatus, newLocation, newDescription, newTimestamp } = booking || {};
                if (!newStatus || !newLocation) return toast.error("Status and Location are required");

                const trackingUpdate = {
                  status: newStatus,
                  location: newLocation,
                  description: newDescription || "Tracking Updated",
                  timestamp: newTimestamp ? new Date(newTimestamp) : new Date(),
                };

                handleTrackingSave(trackingUpdate).then((saved) => {
                  if (saved) {
                    // Clear form only after real success
                    setBooking(prev => ({
                      ...prev,
                      newStatus: "",
                      newLocation: "",
                      newDescription: "",
                      newTimestamp: ""
                    }));
                  }
                });
              }}
              disabled={saving}
              className="w-full px-4 py-2 bg-primary-600 text-white text-sm font-medium rounded-md hover:bg-primary-700 transition flex items-center justify-center disabled:opacity-60"
            >
              {saving ? "Saving..." : "Quick Add"}
            </button>
          </div>
        </div>

      </div>





    </div >

      {/* Reschedule Campus Modal */}
      {rescheduleModalOpen && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          {/* ... existing reschedule modal content ... */}
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setRescheduleModalOpen(false)}>
              <div className="absolute inset-0 bg-gray-50 dark:bg-[#111111]0 opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/5">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 sm:mx-0 sm:h-10 sm:w-10">
                    <Calendar className="h-6 w-6 text-orange-600" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Reschedule Campus Parcel
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Update the pickup or delivery schedule for <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{booking?.bookingId}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-5 bg-gray-50 dark:bg-[#111111] p-5 rounded-xl border border-gray-200 dark:border-white/10">
                  {/* Reschedule Type Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Reschedule For:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, type: "pickup" })}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${rescheduleData.type === 'pickup' ? 'bg-orange-600 border-orange-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-orange-300'}`}
                        >
                          Box Pickup
                        </button>
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, type: "delivery" })}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${rescheduleData.type === 'delivery' ? 'bg-orange-600 border-orange-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-orange-300'}`}
                        >
                          Box Delivery
                        </button>
                    </div>
                  </div>

                  {/* Reschedule Source Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Reschedule Initiated By:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, source: "admin" })}
                          className={`p-3 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1.5 ${rescheduleData.source === 'admin' ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-blue-300'}`}
                        >
                          <span className="text-center italic opacity-80 font-normal underline">Option 1</span>
                          <span>Admin/Company</span>
                        </button>
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, source: "customer" })}
                          className={`p-3 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1.5 ${rescheduleData.source === 'customer' ? 'bg-green-600 border-green-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-green-300'}`}
                        >
                          <span className="text-center italic opacity-80 font-normal underline">Option 2</span>
                          <span>Customer Side</span>
                        </button>
                    </div>
                    <p className="mt-2 text-[10px] text-gray-400 italic leading-tight">
                      * Selecting a source will trigger a personalized email notification to the customer.
                    </p>
                  </div>

                  {/* Current Schedule Info */}
                  <div className="p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                      <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Current Schedule Reference</span>
                    </div>
                    <div className="flex justify-between items-end">
                      <div>
                        <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                          {rescheduleData.type === 'pickup' 
                            ? (booking?.pickupDate ? new Date(booking.pickupDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not set')
                            : (booking?.boxDeliveryDate ? new Date(booking.boxDeliveryDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not set')}
                        </p>
                        <p className="text-[10px] text-gray-500 dark:text-gray-400 font-medium">
                          Slot: {rescheduleData.type === 'pickup' ? booking?.pickupSlot : (booking?.boxDeliverySlot || 'No slot selected')}
                        </p>
                      </div>
                      <div className="bg-blue-50 px-2 py-0.5 rounded text-[9px] font-bold text-blue-600 border border-blue-100 uppercase">
                        Live
                      </div>
                    </div>
                  </div>

                  {/* New Date */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">Select New Date:</label>
                    <input
                      type="date"
                      value={rescheduleData.date}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, date: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 font-medium"
                    />
                  </div>

                  {/* Slot Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">Select Time Slot:</label>
                    <select
                      value={rescheduleData.slot}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, slot: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 font-medium"
                    >
                      <option value="10:00 AM - 01:00 PM">10:00 AM - 01:00 PM</option>
                      <option value="02:00 PM - 05:00 PM">02:00 PM - 05:00 PM</option>
                      <option value="Anytime">Anytime</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                <button
                  type="button"
                  disabled={rescheduleLoading || !rescheduleData.date}
                  onClick={async () => {
                    try {
                      setRescheduleLoading(true)
                      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
                      const response = await axios.put(
                        `${import.meta.env.VITE_API_URL}/api/bookings/${booking?._id}/reschedule-campus`,
                        {
                          rescheduleType: rescheduleData.type,
                          newDate: rescheduleData.date,
                          newSlot: rescheduleData.slot,
                          source: rescheduleData.source
                        },
                        { headers: { Authorization: `Bearer ${t}` } }
                      )
                      toast.success(`Rescheduled ${rescheduleData.type === 'pickup' ? 'Pickup' : 'Delivery'} successfully`)
                      setRescheduleModalOpen(false)
                      setBooking(response.data) // Update local state
                    } catch (error) {
                      toast.error("Reschedule failed")
                      console.error(error)
                    } finally {
                      setRescheduleLoading(false)
                    }
                  }}
                  className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-orange-600 text-base font-bold text-white hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 sm:ml-3 sm:w-auto sm:text-sm transition-all active:scale-95 disabled:opacity-50"
                >
                  {rescheduleLoading ? 'Updating...' : 'Update Schedule'}
                </button>
                <button
                  type="button"
                  onClick={() => setRescheduleModalOpen(false)}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Modal */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setCancelModalOpen(false)}>
              <div className="absolute inset-0 bg-gray-50 dark:bg-[#111111]0 opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/5">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 sm:mx-0 sm:h-10 sm:w-10">
                    <XCircle className="h-6 w-6 text-red-600" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Cancel Booking
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Are you sure you want to cancel booking <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{booking?.bookingId}</span>? This action cannot be undone.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-4 bg-gray-50 dark:bg-[#111111] p-4 rounded-xl border border-gray-200 dark:border-white/10">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Cancellation Initiated By:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setCancelSource("admin")}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${cancelSource === 'admin' ? 'bg-red-600 border-red-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-red-300'}`}
                        >
                          Admin / Company
                        </button>
                        <button
                          onClick={() => setCancelSource("customer")}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${cancelSource === 'customer' ? 'bg-red-600 border-red-600 text-white shadow-md' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:border-red-300'}`}
                        >
                          Customer Side
                        </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Reason for Cancellation:</label>
                    <select
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-4 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 font-medium bg-white dark:bg-[#1A1A1A]"
                    >
                      <option value="">Select a reason...</option>
                      <option value="Customer requested cancellation">Customer requested cancellation</option>
                      <option value="Incorrect address provided">Incorrect address provided</option>
                      <option value="Duplicate booking">Duplicate booking</option>
                      <option value="Service unavailable in this area">Service unavailable in this area</option>
                      <option value="Packaging requirements not met">Packaging requirements not met</option>
                      <option value="Unforeseen operational issues">Unforeseen operational issues</option>
                      <option value="Others (Add to notes)">Others</option>
                    </select>
                  </div>

                  {cancelReason === "Others (Add to notes)" && (
                    <div className="mt-2 text-xs text-red-500 italic">
                      * Please ensure you provide details in the booking notes if selecting "Others".
                    </div>
                  )}

                  <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
                    <p className="text-[11px] text-blue-700 leading-tight">
                      <strong>Note:</strong> An email will be sent to the sender confirming cancellation and stating that any payments will be refunded within <strong>7 working days</strong>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                <button
                  type="button"
                  disabled={cancelling || !cancelReason}
                  onClick={handleCancelBooking}
                  className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-red-600 text-base font-bold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:ml-3 sm:w-auto sm:text-sm transition-all active:scale-95 disabled:opacity-50"
                >
                  {cancelling ? 'Processing...' : 'Confirm Cancellation'}
                </button>
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                >
                  Keep Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unassign Docket Modal */}
      {unassignModal.open && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setUnassignModal({ open: false })}>
              <div className="absolute inset-0 bg-gray-50 dark:bg-[#111111] opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/5">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 sm:mx-0 sm:h-10 sm:w-10">
                    <XCircle className="h-6 w-6 text-red-600" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Remove Tracking ID?
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Are you sure you want to remove the tracking ID from this order? 
                        This will instantly unassign it and mark the ID as available again in Docket Management.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                <button
                  type="button"
                  disabled={unassigning}
                  onClick={handleUnassignDocket}
                  className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-red-600 text-base font-bold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:ml-3 sm:w-auto sm:text-sm transition-all active:scale-95 disabled:opacity-50"
                >
                  {unassigning ? 'Removing...' : 'Yes, Remove ID'}
                </button>
                <button
                  type="button"
                  onClick={() => setUnassignModal({ open: false })}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 💰 Direct Shipment Costs Modal */}
      {costModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl shadow-2xl border border-gray-100 dark:border-white/10 max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-white/10 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>Direct Shipment Costs & Margins</span>
                </h3>
                <p className="text-xs text-gray-500 font-mono">
                  {booking.bookingId} — Billed: ₹{Number(booking.pricing?.totalAmount || booking.totalAmount || 0).toLocaleString("en-IN")}
                </p>
              </div>
              <button
                onClick={() => setCostModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCosts} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              {/* Quick Scenario Preset Chips */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                    Quick Scenario Preset:
                  </label>
                  <span className="text-[10px] text-gray-400">Tailors inputs to order type</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCostPreset("courier")}
                    className={`py-1.5 px-2 rounded-xl border text-center font-bold transition-all ${
                      costPreset === "courier"
                        ? "bg-emerald-50 border-emerald-500 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 shadow-xs"
                        : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    }`}
                  >
                    📦 Courier Parcel
                  </button>
                  <button
                    type="button"
                    onClick={() => setCostPreset("shifting")}
                    className={`py-1.5 px-2 rounded-xl border text-center font-bold transition-all ${
                      costPreset === "shifting"
                        ? "bg-blue-50 border-blue-500 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 shadow-xs"
                        : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    }`}
                  >
                    🚛 Shifting / Movers
                  </button>
                  <button
                    type="button"
                    onClick={() => setCostPreset("all")}
                    className={`py-1.5 px-2 rounded-xl border text-center font-bold transition-all ${
                      costPreset === "all"
                        ? "bg-purple-50 border-purple-500 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 shadow-xs"
                        : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
                    }`}
                  >
                    ✨ All Cost Fields
                  </button>
                </div>
              </div>

              {/* GST Margin Calculation Mode Toggle */}
              <div className="p-3 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-white/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-700 dark:text-gray-300">
                    Margin Calculation Mode:
                  </span>
                  <span className="text-[10px] text-gray-400">
                    Gross vs. True Net (Excl. 18% GST)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCostFormData({ ...costFormData, taxCalculationMode: "with_gst" })}
                    className={`py-2 px-3 rounded-lg border text-left font-bold transition-all ${
                      costFormData.taxCalculationMode === "with_gst"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "bg-white dark:bg-[#111] border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="text-[11px]">With GST (Gross)</div>
                    <div className="text-[10px] opacity-80 font-normal">Revenue = Total Billed Amount</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCostFormData({ ...costFormData, taxCalculationMode: "without_gst" })}
                    className={`py-2 px-3 rounded-lg border text-left font-bold transition-all ${
                      costFormData.taxCalculationMode === "without_gst"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "bg-white dark:bg-[#111] border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="text-[11px]">Without GST (Net)</div>
                    <div className="text-[10px] opacity-80 font-normal">Deducts GST before cost margin</div>
                  </button>
                </div>
              </div>

              {/* Standard Courier Freight & Packaging */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(costPreset === "all" || costPreset === "courier") && (
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                      Carrier Freight Cost (₹)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Paid to DTDC/Delhivery"
                      value={costFormData.courierCost}
                      onChange={(e) => setCostFormData({ ...costFormData, courierCost: e.target.value })}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                    Packaging Material Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Boxes, bubble wrap, tape"
                    value={costFormData.packagingCost}
                    onChange={(e) => setCostFormData({ ...costFormData, packagingCost: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Rider / Vehicle / Fuel */}
              <div>
                <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                  Rider Payout / Fuel / Tempo Cost (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 50 (Rider) or 1200 (Tata Ace / Tempo / Fuel)"
                  value={costFormData.riderCost}
                  onChange={(e) => setCostFormData({ ...costFormData, riderCost: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* 👷 Labour Charges (Crucial for shifting/relocation) */}
              {(costPreset === "all" || costPreset === "shifting") && (
                <div className="p-3.5 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-xl border border-indigo-100 dark:border-indigo-900/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                      <span>👷 Labour / Helper Charges</span>
                    </span>
                    <span className="text-[10px] text-indigo-500">How many labourers & rate</span>
                  </div>

                  {/* Labour Calculator Row */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase mb-1">
                        Labourers (Count)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="e.g. 3"
                        value={costFormData.labourCount}
                        onChange={(e) => {
                          const count = e.target.value;
                          const rate = costFormData.labourRatePerPerson;
                          const newCost = (count && rate) ? (Number(count) * Number(rate)).toString() : costFormData.labourCost;
                          setCostFormData({
                            ...costFormData,
                            labourCount: count,
                            labourCost: newCost
                          });
                        }}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg font-bold font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase mb-1">
                        Rate / Person (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="e.g. 500"
                        value={costFormData.labourRatePerPerson}
                        onChange={(e) => {
                          const rate = e.target.value;
                          const count = costFormData.labourCount;
                          const newCost = (count && rate) ? (Number(count) * Number(rate)).toString() : costFormData.labourCost;
                          setCostFormData({
                            ...costFormData,
                            labourRatePerPerson: rate,
                            labourCost: newCost
                          });
                        }}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg font-bold font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase mb-1">
                        Total Labour (₹)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="Total ₹"
                        value={costFormData.labourCost}
                        onChange={(e) => setCostFormData({ ...costFormData, labourCost: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111111] text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 rounded-lg font-black font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase mb-1">
                      Which Labour / Work Details / Remarks
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh, Suresh, Mohan (3rd floor heavy furniture lifting)"
                      value={costFormData.labourRemarks}
                      onChange={(e) => setCostFormData({ ...costFormData, labourRemarks: e.target.value })}
                      className="w-full px-3 py-1.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              )}

              {/* 🤝 Commission / Broker / Referral Payout */}
              {(costPreset === "all" || costPreset === "shifting") && (
                <div className="p-3.5 bg-purple-50/50 dark:bg-purple-950/20 rounded-xl border border-purple-100 dark:border-purple-900/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                      <span>🤝 Commission / Referral Payout</span>
                    </span>
                    <span className="text-[10px] text-purple-500">Amount & Who to pay</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-purple-800 dark:text-purple-300 uppercase mb-1">
                        Commission Amount (₹)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="e.g. 500"
                        value={costFormData.commissionAmount}
                        onChange={(e) => setCostFormData({ ...costFormData, commissionAmount: e.target.value })}
                        className="w-full px-3 py-1.5 bg-white dark:bg-[#111111] text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-700 rounded-lg font-black font-mono outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase mb-1">
                        Who to Pay (Name / Payee)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Agent Anand / Broker Rohan"
                        value={costFormData.commissionPayee}
                        onChange={(e) => setCostFormData({ ...costFormData, commissionPayee: e.target.value })}
                        className="w-full px-3 py-1.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg font-medium outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Other Direct Costs & Audit Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                    Other Direct Costs (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. Toll, parking, crane"
                    value={costFormData.otherCost}
                    onChange={(e) => setCostFormData({ ...costFormData, otherCost: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl font-bold font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                    Cost Notes / Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. DTDC invoice #502"
                    value={costFormData.notes}
                    onChange={(e) => setCostFormData({ ...costFormData, notes: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Live Dual Margin Preview */}
              {(() => {
                const grossBilled = Number(booking.pricing?.totalAmount || booking.totalAmount || 0);
                const taxAmount = Number(booking.pricing?.tax || 0) || Math.round(grossBilled - (grossBilled / 1.18));
                const netRevenue = Math.max(0, grossBilled - taxAmount);

                const courier = parseFloat(costFormData.courierCost) || 0;
                const pack = parseFloat(costFormData.packagingCost) || 0;
                const rider = parseFloat(costFormData.riderCost) || 0;
                const labour = parseFloat(costFormData.labourCost) || 0;
                const commission = parseFloat(costFormData.commissionAmount) || 0;
                const other = parseFloat(costFormData.otherCost) || 0;
                const totalDirect = courier + pack + rider + labour + commission + other;

                const profitWithGst = grossBilled - totalDirect;
                const marginWithGst = grossBilled > 0 ? ((profitWithGst / grossBilled) * 100).toFixed(1) : 0;

                const profitWithoutGst = netRevenue - totalDirect;
                const marginWithoutGst = netRevenue > 0 ? ((profitWithoutGst / netRevenue) * 100).toFixed(1) : 0;

                const isWithMode = costFormData.taxCalculationMode === "with_gst";
                const activeProfit = isWithMode ? profitWithGst : profitWithoutGst;

                return (
                  <div className="p-3.5 rounded-xl border bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-gray-500">Live Calculated Margins:</span>
                      <span className="font-mono text-rose-500">Total Outflow: ₹{totalDirect.toLocaleString("en-IN")}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {/* Gross with GST */}
                      <div
                        className={`p-2.5 rounded-lg border transition-all ${
                          isWithMode
                            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500"
                            : "bg-white dark:bg-[#111] border-gray-200 dark:border-white/10 opacity-70"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-gray-500">
                          <span>With GST</span>
                          {isWithMode && <span className="text-emerald-600 font-black">Active</span>}
                        </div>
                        <div className="text-sm font-black font-mono mt-0.5 text-gray-900 dark:text-white">
                          ₹{profitWithGst.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[10px] font-medium text-gray-400">
                          {marginWithGst}% on ₹{grossBilled.toLocaleString("en-IN")}
                        </div>
                      </div>

                      {/* True Net without GST */}
                      <div
                        className={`p-2.5 rounded-lg border transition-all ${
                          !isWithMode
                            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500"
                            : "bg-white dark:bg-[#111] border-gray-200 dark:border-white/10 opacity-70"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-gray-500">
                          <span>Without GST</span>
                          {!isWithMode && <span className="text-emerald-600 font-black">Active</span>}
                        </div>
                        <div className="text-sm font-black font-mono mt-0.5 text-gray-900 dark:text-white">
                          ₹{profitWithoutGst.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[10px] font-medium text-gray-400">
                          {marginWithoutGst}% on ₹{netRevenue.toLocaleString("en-IN")}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-2 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCostModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 dark:border-white/10 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCost}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-200 dark:shadow-none transition-all flex items-center gap-1.5"
                >
                  {savingCost && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Shipment Costs</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default BookingDetail
