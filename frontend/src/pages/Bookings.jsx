"use client"

import { useState, useEffect, useMemo } from "react"
import { Link, useSearchParams } from "react-router-dom"
import axios from "axios"
import toast from "react-hot-toast"
import { Search, Filter, Eye, FileText, Calendar, XCircle, X, Tag, RotateCcw, FileDown, CheckCircle2, UserPlus, Trash2, Plus, Clock, Wallet, Truck, AlertTriangle, AlertCircle } from "lucide-react"
import * as XLSX from "xlsx"
import { useAuth } from "../contexts/AuthContext"

// Helper functions for status visibility
const PRESET_NOTES = [
  "Shipment received at hub",
  "In-transit to next facility",
  "Out for delivery",
  "Package scanned at local facility",
  "Shipment delayed due to operational issues",
  "Ready for pickup",
  "Delivered successfully",
  "Address not found / Mobile switched off"
]

export const getTimeAgo = (date) => {
  const seconds = Math.floor((new Date() - new Date(date)) / 1000);
  if (isNaN(seconds)) return "N/A";
  if (seconds < 0) return "Just now";
  let interval = seconds / 31536000;
  if (interval > 1) return Math.floor(interval) + " years ago";
  interval = seconds / 2592000;
  if (interval > 1) return Math.floor(interval) + " months ago";
  interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + " days ago";
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + " hours ago";
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + " minutes ago";
  return Math.floor(seconds) + " seconds ago";
};

const isRecent = (date) => {
  if (!date) return false;
  const diff = new Date() - new Date(date);
  return diff < 3600000; // < 1 hour
};

const courierKeywords = ["bluedart", "dtdc", "delhivery", "safe express", "safex", "india post", "i carry", "icarry", "icl", "carry"];
const isCourierName = (name) => courierKeywords.some(c => (name || "").toLowerCase().includes(c));

/**
 * Computes the verification/attention age of a shipment:
 * - Green (< 24h): Checked recently
 * - Yellow (1 day / 24-48h): Needs attention
 * - Orange (2 days / 48-72h): High attention
 * - Red (3+ days / > 72h): Critical overdue
 */
export const getVerificationAttention = (booking) => {
  if (!booking) {
    return {
      tier: 'new',
      color: 'blue',
      badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      label: 'New',
      days: 0,
      hours: 0,
      needsAttention: false,
      message: 'New shipment'
    };
  }

  const status = (booking.status || '').trim().toLowerCase();
  const isFinished = status === 'delivered' || status === 'cancelled';

  // Filter out any sync/seed logs so only real courier tracking updates are evaluated
  const realTrackingHistory = (booking.trackingHistory || []).filter(t => {
    const desc = (t?.description || '').toLowerCase();
    return !desc.includes('seed') && !desc.includes('sync to main') && !desc.includes('verified and seeded') && !desc.includes('booking verified by');
  });

  const latestTrackDate = realTrackingHistory.length > 0
    ? new Date(realTrackingHistory[realTrackingHistory.length - 1].timestamp)
    : null;
  const lastCheckDate = booking.lastCheckedAt ? new Date(booking.lastCheckedAt) : null;

  // A check is only valid if it occurred at or after the latest tracking update
  const isCheckCurrent = Boolean(lastCheckDate && (!latestTrackDate || lastCheckDate >= latestTrackDate));

  // Baseline date: lastCheckedAt if check is current, otherwise latest tracking event or createdAt
  const baselineDate = isCheckCurrent
    ? lastCheckDate
    : (latestTrackDate || new Date(booking.createdAt || booking.date || Date.now()));

  const now = new Date();
  const diffMs = Math.max(0, now - baselineDate);
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);

  // If already checked recently (< 24 hours ago and check is current)
  if (isCheckCurrent && diffHours < 24) {
    return {
      tier: 'checked',
      color: 'emerald',
      badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20',
      label: `Checked ${getTimeAgo(booking.lastCheckedAt)}`,
      days: diffDays,
      hours: diffHours,
      needsAttention: false,
      message: `Verified by ${booking.lastCheckedByName || 'Staff'} (${getTimeAgo(booking.lastCheckedAt)})`
    };
  }

  // If completed/cancelled, don't show urgent alerts
  if (isFinished) {
    return {
      tier: 'closed',
      color: 'gray',
      badgeClass: 'bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-white/10 hover:bg-gray-200',
      label: booking.lastCheckedAt ? `Checked ${getTimeAgo(booking.lastCheckedAt)}` : (status === 'delivered' ? 'Delivered' : 'Cancelled'),
      days: diffDays,
      hours: diffHours,
      needsAttention: false,
      message: `Shipment is ${status}`
    };
  }

  // Active shipments:
  if (diffHours < 24) {
    return {
      tier: 'new',
      color: 'blue',
      badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 hover:bg-blue-500/20',
      label: 'New (< 24h)',
      days: 0,
      hours: diffHours,
      needsAttention: false,
      message: 'New shipment created within 24 hours'
    };
  } else if (diffDays === 1) {
    // 1 Day unchecked (24h - 48h) -> YELLOW
    return {
      tier: 'day1',
      color: 'yellow',
      badgeClass: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 border-yellow-500/40 hover:bg-yellow-500/25',
      label: '1d Unchecked',
      days: 1,
      hours: diffHours,
      needsAttention: true,
      message: '⚠️ Not checked for 1 day! Review update.'
    };
  } else if (diffDays === 2) {
    // 2 Days unchecked (48h - 72h) -> ORANGE
    return {
      tier: 'day2',
      color: 'orange',
      badgeClass: 'bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/40 hover:bg-orange-500/30',
      label: '2d Unchecked',
      days: 2,
      hours: diffHours,
      needsAttention: true,
      message: '⚠️ Not checked for 2 days! Review tracking updates.'
    };
  } else {
    // 3+ Days unchecked (> 72h) -> RED (CRITICAL ATTENTION)
    return {
      tier: 'day3_plus',
      color: 'red',
      badgeClass: 'bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/40 animate-pulse hover:bg-red-500/30',
      label: `${diffDays}d Overdue`,
      days: diffDays,
      hours: diffHours,
      needsAttention: true,
      message: `🚨 CRITICAL: Unchecked for ${diffDays} days! Urgent attention required.`
    };
  }
};

const TrackingHistoryTooltip = ({ booking, rowIndex = 0 }) => {
  const realTrackingHistory = (booking.trackingHistory || []).filter(t => {
    const desc = (t?.description || '').toLowerCase();
    return !desc.includes('seed') && !desc.includes('sync to main') && !desc.includes('verified and seeded') && !desc.includes('booking verified by');
  });

  const lastTrack = realTrackingHistory.length > 0
    ? realTrackingHistory[realTrackingHistory.length - 1]
    : null;

  const attention = getVerificationAttention(booking);

  // If near the top of the table (row 0 or 1), open downwards so it doesn't get clipped behind the table header
  const openDownward = rowIndex < 2;

  return (
    <div className={`absolute hidden group-hover:flex flex-col gap-2 z-[99] w-72 p-3.5 bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-slate-700/80 left-1/2 -translate-x-1/2 transition-all duration-200 ease-out pointer-events-auto ${openDownward ? "top-full mt-2.5" : "bottom-full mb-2.5"}`}>
      {/* Invisible hover bridge to prevent flicker when moving mouse into tooltip */}
      <div className={`absolute left-0 right-0 h-3 bg-transparent ${openDownward ? "bottom-full" : "top-full"}`}></div>

      {/* Tooltip arrow */}
      <div className={`absolute left-1/2 -translate-x-1/2 w-3 h-3 bg-slate-900 border-slate-700/80 rotate-45 ${openDownward ? "-top-1.5 border-t border-l" : "-bottom-1.5 border-b border-r"}`}></div>
      
      {/* Header: Last Status Update */}
      <div className="flex items-center justify-between border-b border-slate-700/80 pb-1.5">
        <span className="text-[10px] font-black text-orange-400 uppercase tracking-wider flex items-center gap-1">
          <Truck className="w-3 h-3" />
          Last Status Update
        </span>
        {lastTrack?.timestamp && (
          <span className="text-[9px] text-slate-400 font-medium">
            {getTimeAgo(lastTrack.timestamp)}
          </span>
        )}
      </div>

      {/* Movement Details */}
      {lastTrack ? (
        <div className="space-y-1 text-left text-xs">
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-[10px] font-semibold text-slate-400">Current Status:</span>
            <span className="text-xs font-bold text-white capitalize bg-white/10 px-2 py-0.5 rounded">
              {lastTrack.status === 'empty_box_delivered' ? 'Empty Box Delivered' :
               lastTrack.status === 'filled_box_picked' ? 'Filled Box Picked' :
               lastTrack.status}
            </span>
          </div>
          {lastTrack.location && (
            <div className="flex items-baseline justify-between gap-1.5 text-slate-300">
              <span className="text-[10px] font-semibold text-slate-400">Location:</span>
              <span className="text-[11px] font-medium text-slate-200">{lastTrack.location}</span>
            </div>
          )}
          {lastTrack.description && (
            <div className="mt-1 pt-1 border-t border-slate-800 text-[11px] text-slate-300 italic font-serif">
              "{lastTrack.description}"
            </div>
          )}
          <div className="text-[9px] text-slate-500 text-right font-mono">
            Updated: {new Date(lastTrack.timestamp).toLocaleString()}
          </div>
        </div>
      ) : (
        <div className="text-center py-1 text-slate-400 text-xs italic">
          No movement logs recorded yet
        </div>
      )}

      {/* Verification / Last Checked Section */}
      <div className="mt-1 pt-2 border-t border-slate-700/80 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-wider text-teal-400 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            Verification Check
          </span>
          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
            attention.tier === 'checked' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' :
            attention.tier === 'day1' ? 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30' :
            attention.tier === 'day2' ? 'text-orange-400 bg-orange-500/10 border-orange-500/30' :
            attention.tier === 'day3_plus' ? 'text-red-400 bg-red-500/10 border-red-500/30 animate-pulse' :
            'text-slate-400 bg-white/5 border-slate-700'
          }`}>
            {attention.label}
          </span>
        </div>

        {booking.lastCheckedAt ? (
          <div className="text-[10px] text-slate-300 flex justify-between items-center">
            <span className="text-slate-400">Checked By:</span>
            <span className="font-semibold text-white">{booking.lastCheckedByName || "Staff"}</span>
          </div>
        ) : (
          <p className="text-[10px] text-slate-400 italic">
            Not checked yet for updates.
          </p>
        )}

        {booking.lastCheckedAt && (
          <div className="text-[9px] text-slate-500 text-right font-mono">
            Checked: {new Date(booking.lastCheckedAt).toLocaleString()}
          </div>
        )}

        {/* Attention Warning Box if shipment has not been checked */}
        {attention.needsAttention && (
          <div className={`p-2 rounded-xl text-xs font-medium border flex items-start gap-2 mt-1 ${
            attention.tier === 'day3_plus' ? 'bg-red-500/15 border-red-500/40 text-red-200' :
            attention.tier === 'day2' ? 'bg-orange-500/15 border-orange-500/40 text-orange-200' :
            'bg-yellow-500/15 border-yellow-500/40 text-yellow-200'
          }`}>
            {attention.tier === 'day3_plus' ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" /> :
             attention.tier === 'day2' ? <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" /> :
             <Clock className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />}
            <div>
              <div className="font-bold text-[10px] uppercase tracking-wider">Attention Required</div>
              <div className="text-[10px] leading-tight mt-0.5">{attention.message}</div>
            </div>
          </div>
        )}

        {/* Action Link: Redirects to booking details so staff must inspect details rather than misusing quick-clicks */}
        <Link
          to={`/bookings/${booking._id}`}
          className="w-full mt-1.5 py-1.5 px-3 bg-gradient-to-r from-primary-600 to-orange-600 hover:from-primary-500 hover:to-orange-500 text-white rounded-xl text-[11px] font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Open Details to Verify & Check</span>
        </Link>
      </div>
    </div>
  );
};

const Bookings = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const currentUser = user || (() => {
    try {
      return JSON.parse(localStorage.getItem("userData"))
    } catch (e) {
      return null
    }
  })()
  const isStaff = currentUser?.role?.toLowerCase() === 'staff' || currentUser?.role?.toLowerCase() === 'rider' || currentUser?.role?.toLowerCase() === 'agent'
  const isAdmin = Boolean(currentUser && !isStaff && (!currentUser.role || currentUser.role.toLowerCase() === 'admin' || currentUser.role.toLowerCase() === 'main_admin' || currentUser.role.toLowerCase() === 'office_admin'))

  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedIds, setSelectedIds] = useState([])
  const [riders, setRiders] = useState([])
  const [bulkModal, setBulkModal] = useState({ open: false, type: "" }) // type: 'status' or 'assign'
  const [bulkUpdates, setBulkUpdates] = useState([])
  const [bulkNotify, setBulkNotify] = useState(true)
  const [bulkAssignment, setBulkAssignment] = useState({ riderId: "", assignedFor: "pickup" })
  const [bulkVendorAssignment, setBulkVendorAssignment] = useState({ vendorId: "", vendorName: "" })
  const [isBulkUpdating, setIsBulkUpdating] = useState(false)
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "")
  const [searchInput, setSearchInput] = useState(searchParams.get("search") || "")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all")
  const [serviceFilter, setServiceFilter] = useState(searchParams.get("service") || "all")
  const [currentPage, setCurrentPage] = useState(parseInt(searchParams.get("page")) || 1)
  const [limit, setLimit] = useState(parseInt(searchParams.get("limit")) || 10)
  const [vendorFilter, setVendorFilter] = useState(searchParams.get("vendor") || "all")
  const [partnerFilter, setPartnerFilter] = useState(searchParams.get("partner") || "all")
  const [officeFilter, setOfficeFilter] = useState(searchParams.get("office") || "main")
  const [staffFilter, setStaffFilter] = useState(searchParams.get("createdBy") || "all")
  const [paymentFilter, setPaymentFilter] = useState(searchParams.get("paymentStatus") || "all")
  const [paymentSummary, setPaymentSummary] = useState({
    totalPaidAmount: 0,
    totalPendingAmount: 0,
    totalAmount: 0,
    paidCount: 0,
    pendingCount: 0,
    partialCount: 0,
    totalCount: 0
  })
  const [verificationSummary, setVerificationSummary] = useState({
    checkedCount: 0,
    newCount: 0,
    day1Count: 0,
    day2Count: 0,
    day3Count: 0,
    totalAttentionCount: 0
  })
  const [offices, setOffices] = useState([])
  
  // Verification Attention Filter (Unchecked for 1 day, 2 days, 3+ days)
  const [attentionFilter, setAttentionFilter] = useState(searchParams.get("attention") || "all")

  // Date Filtering State
  const [dateFilter, setDateFilter] = useState(searchParams.get("date") || "all") // all, today, last7, last30, custom
  const [customStartDate, setCustomStartDate] = useState(searchParams.get("start") || "")
  const [customEndDate, setCustomEndDate] = useState(searchParams.get("end") || "")

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput)
      if (searchInput !== (searchParams.get("search") || "")) {
        setCurrentPage(1)
      }
    }, 500)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Sync state to URL
  useEffect(() => {
    const params = new URLSearchParams()
    if (searchTerm) params.set("search", searchTerm)
    if (statusFilter !== "all") params.set("status", statusFilter)
    if (attentionFilter !== "all") params.set("attention", attentionFilter)
    if (serviceFilter !== "all") params.set("service", serviceFilter)
    if (paymentFilter !== "all") params.set("paymentStatus", paymentFilter)
    if (currentPage !== 1) params.set("page", currentPage.toString())
    if (limit !== 10) params.set("limit", limit.toString())
    if (vendorFilter !== "all") params.set("vendor", vendorFilter)
    if (partnerFilter !== "all") params.set("partner", partnerFilter)
    if (officeFilter !== "all") params.set("office", officeFilter)
    if (staffFilter !== "all") params.set("createdBy", staffFilter)
    if (dateFilter !== "all") params.set("date", dateFilter)
    if (customStartDate) params.set("start", customStartDate)
    if (customEndDate) params.set("end", customEndDate)

    setSearchParams(params, { replace: true })
  }, [searchTerm, statusFilter, attentionFilter, serviceFilter, paymentFilter, currentPage, limit, vendorFilter, partnerFilter, officeFilter, staffFilter, dateFilter, customStartDate, customEndDate])

  const handleResetFilters = () => {
    setSearchInput("")
    setSearchTerm("")
    setStatusFilter("all")
    setAttentionFilter("all")
    setServiceFilter("all")
    setPaymentFilter("all")
    setCurrentPage(1)
    setVendorFilter("all")
    setOfficeFilter("main")
    setStaffFilter("all")
    setDateFilter("all")
    setCustomStartDate("")
    setCustomEndDate("")
  }

  const handleExportExcel = async () => {
    try {
      const toastId = toast.loading("Preparing export...")
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/export`, {
        params: {
          status: statusFilter,
          serviceType: serviceFilter,
          paymentStatus: paymentFilter === "all" ? "" : paymentFilter,
          search: searchTerm,
          startDate: customStartDate || getEffectiveStartDate(dateFilter),
          endDate: customEndDate || getEffectiveEndDate(dateFilter),
          vendorFilter: vendorFilter,
          courierFilter: vendorFilter,
          partnerFilter: partnerFilter === "all" ? "" : partnerFilter,
          officeId: officeFilter === "all" ? "" : officeFilter,
          createdBy: staffFilter === "all" ? "" : staffFilter
        },
        headers: { Authorization: `Bearer ${token}` }
      })

      const PARTNER_CUTOVER = new Date("2026-12-16T00:00:00.000Z")
      const data = response.data.map(b => {
        const isPartnerOrder = Boolean(
          b.isVendorBooking ||
          b.partnerId ||
          (b.vendorId && String(b.vendorId).toUpperCase().startsWith("PAT"))
        )
        const usePartnerSettlement = isPartnerOrder && b.createdAt && new Date(b.createdAt) >= PARTNER_CUTOVER
        const effectivePay = usePartnerSettlement
          ? (b.vendorPaymentStatus || "Pending")
          : (b.paymentStatus || "pending")
        return {
          "Booking ID": b.bookingId,
          "Date": b.isVendorBooking && b.pickupDate ? new Date(b.pickupDate).toLocaleDateString() : new Date(b.createdAt).toLocaleDateString(),
          "Service": b.serviceType,
          "Status": b.status,
          "Sender": b.senderDetails?.name,
          "Sender Phone": b.senderDetails?.phone,
          "Receiver": b.receiverDetails?.name,
          "Receiver Phone": b.receiverDetails?.phone,
          "Pincode": b.receiverDetails?.pincode,
          "Weight": b.packageDetails?.weight || b.weight,
          "Amount (₹)": b.pricing?.totalAmount,
          "Payment": effectivePay,
          "Customer Payment": `${b.paymentMethod || "COD"} (${b.paymentStatus || "pending"})`,
          "Vendor": b.vendorName || "Not Assigned",
          "Vendor Tracking ID": b.vendorTrackingId || "N/A"
        }
      })

      const ws = XLSX.utils.json_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, "Bookings")
      XLSX.writeFile(wb, `Bookings_Export_${new Date().toISOString().split('T')[0]}.xlsx`)
      toast.dismiss(toastId)
      toast.success("Export complete!")
    } catch (error) {
      console.error("Export Error:", error)
      toast.error("Export failed")
    }
  }

  const [vendors, setVendors] = useState([])

  const fetchRiders = async () => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/users?roles=rider,agent,staff`, {
        headers: { Authorization: `Bearer ${t}` }
      })
      setRiders(res.data.filter(r => r.isActive))
    } catch (e) {
      console.error("Failed to fetch riders", e)
    }
  }

  const fetchOffices = async () => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/offices`, {
        headers: { Authorization: `Bearer ${t}` }
      })
      setOffices(res.data)
    } catch (e) {
      console.error("Failed to fetch offices", e)
    }
  }

  const fetchVendors = async () => {
    try {
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/partners`, {
        headers: { Authorization: `Bearer ${t}` }
      })
      setVendors(res.data)
    } catch (e) {
      console.error("Failed to fetch vendors", e)
    }
  }

  const handleDownloadInvoicePdf = async (bookingId, invoiceNumber) => {
    try {
      const toastId = toast.loading("Downloading PDF...");
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      
      const response = await axios.get(
        `${import.meta.env.VITE_API_URL}/api/invoices/booking/${bookingId}/pdf`,
        {
          headers: { Authorization: `Bearer ${token}` },
          responseType: 'blob'
        }
      );
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Invoice_${invoiceNumber.replace(/\//g, '-')}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      toast.dismiss(toastId);
      toast.success("PDF downloaded successfully!");
    } catch (error) {
      console.error("Error downloading PDF:", error);
      toast.dismiss();
      toast.error("Failed to download PDF.");
    }
  };

  const handleDeleteInvoice = async () => {
    if (!existingInvoice) return;
    if (!window.confirm("Are you sure you want to delete this invoice? The sequence will be rolled back if this is the most recently generated invoice.")) return;
    
    setIsDeletingInvoice(true);
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/invoices/booking/${existingInvoice.bookingId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Invoice deleted successfully");
      setInvoiceModalOpen(false);
      setExistingInvoice(null);
    } catch (err) {
      console.error("Error deleting invoice:", err);
      toast.error(err.response?.data?.message || "Failed to delete invoice");
    } finally {
      setIsDeletingInvoice(false);
    }
  };

  useEffect(() => {
    fetchRiders()
    fetchOffices()
    fetchVendors()
  }, [])

  const handleBulkStatusUpdate = async () => {
    if (!bulkUpdates || bulkUpdates.length === 0) return toast.error("Please add at least one status update")
    for (let i = 0; i < bulkUpdates.length; i++) {
      if (!bulkUpdates[i].status) {
        return toast.error(`Please select a status for entry #${i + 1}`)
      }
    }

    try {
      setIsBulkUpdating(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      
      const formattedUpdates = bulkUpdates.map(up => ({
        status: up.status,
        location: up.location || "Hub",
        description: up.description || `Bulk status update to ${up.status.toUpperCase()} by admin.`,
        timestamp: up.timestamp ? new Date(up.timestamp).toISOString() : new Date().toISOString()
      }))

      const sortedUpdates = [...formattedUpdates].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
      const latestStatus = sortedUpdates[sortedUpdates.length - 1].status

      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/bulk/status`, {
        bookingIds: selectedIds,
        updates: formattedUpdates,
        notify: bulkNotify
      }, { headers: { Authorization: `Bearer ${t}` } })

      toast.success(`Updated ${selectedIds.length} bookings. Final status: ${latestStatus.toUpperCase()}`)
      setSelectedIds([])
      setBulkModal({ open: false, type: "" })
      setBulkUpdates([])
      fetchBookings()
    } catch (error) {
      console.error(error)
      toast.error("Bulk status update failed")
    } finally {
      setIsBulkUpdating(false)
    }
  }

  const handleBulkAssignRider = async () => {
    if (!bulkAssignment.riderId) return toast.error("Please select a rider")
    try {
      setIsBulkUpdating(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/bulk/assign`, {
        bookingIds: selectedIds,
        riderId: bulkAssignment.riderId,
        assignedFor: bulkAssignment.assignedFor
      }, { headers: { Authorization: `Bearer ${t}` } })

      toast.success(`Assigned ${selectedIds.length} bookings successfully`)
      setSelectedIds([])
      setBulkModal({ open: false, type: "" })
      fetchBookings()
    } catch (error) {
      toast.error("Bulk assignment failed")
    } finally {
      setIsBulkUpdating(false)
    }
  }

  const handleBulkAssignVendor = async () => {
    if (!bulkVendorAssignment.vendorId) return toast.error("Please select a vendor")
    try {
      setIsBulkUpdating(true)
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/bulk/assign-partner`, {
        bookingIds: selectedIds,
        partnerId: bulkVendorAssignment.vendorId,
        partnerName: bulkVendorAssignment.vendorName,
        vendorId: bulkVendorAssignment.vendorId,
        vendorName: bulkVendorAssignment.vendorName
      }, { headers: { Authorization: `Bearer ${t}` } })

      toast.success(`Assigned ${selectedIds.length} bookings to partner ${bulkVendorAssignment.vendorName} successfully`)
      setSelectedIds([])
      setBulkModal({ open: false, type: "" })
      fetchBookings()
    } catch (error) {
      toast.error("Bulk partner assignment failed")
    } finally {
      setIsBulkUpdating(false)
    }
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === bookings.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(bookings.map(b => b._id))
    }
  }

  const toggleSelect = (id) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(prev => prev.filter(i => i !== id))
    } else {
      setSelectedIds(prev => [...prev, id])
    }
  }

  const [totalPages, setTotalPages] = useState(1)

  // PDF Selection State
  const [pdfModalOpen, setPdfModalOpen] = useState(false)
  const [pdfBooking, setPdfBooking] = useState(null)
  const [pdfOptions, setPdfOptions] = useState({
    receipt: true,
    label: true,
    declaration: true
  })

  // Reschedule State
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false)
  const [reschedulingBooking, setReschedulingBooking] = useState(null)
  const [rescheduleData, setRescheduleData] = useState({
    type: "pickup",
    date: "",
    slot: "Anytime",
    source: "customer"
  })
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  
  // Cancellation State
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelBooking, setCancelBooking] = useState(null)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelSource, setCancelSource] = useState("admin")
  const [cancelling, setCancelling] = useState(false)

  // Docket Assignment State
  const [docketModal, setDocketModal] = useState({ open: false, booking: null })
  const [docketVendor, setDocketVendor] = useState("")
  const [otherDocketVendor, setOtherDocketVendor] = useState("");
  const [docketId, setDocketId] = useState("");
  const [receiptGst, setReceiptGst] = useState("");

  const [isAssigningDocket, setIsAssigningDocket] = useState(false)
  const [isTrackingIdEditable, setIsTrackingIdEditable] = useState(false)
  const [unassignModal, setUnassignModal] = useState({ open: false })
  const [unassigning, setUnassigning] = useState(false)
  // Payment Update State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [paymentBooking, setPaymentBooking] = useState(null)
  const [paymentStatus, setPaymentStatus] = useState("paid")
  const [amountReceived, setAmountReceived] = useState("")
  const [paymentProof, setPaymentProof] = useState(null)
  const [isUpdatingPayment, setIsUpdatingPayment] = useState(false)

  // Bulk Payment State
  const [bulkPaymentModalOpen, setBulkPaymentModalOpen] = useState(false)
  const [bulkPaymentMode, setBulkPaymentMode] = useState("online")
  const [bulkPaymentNotes, setBulkPaymentNotes] = useState("")
  const [isUpdatingBulkPayment, setIsUpdatingBulkPayment] = useState(false)

  // Filter selected bookings that are NOT already paid
  const pendingSelectedBookings = useMemo(() => {
    return bookings.filter(b => selectedIds.includes(b._id) && b.paymentStatus !== "paid")
  }, [bookings, selectedIds])

  const handleBulkMarkAsPaid = async (e) => {
    if (e) e.preventDefault()
    if (pendingSelectedBookings.length === 0) {
      toast.error("No pending payment orders selected.")
      return
    }

    try {
      setIsUpdatingBulkPayment(true)
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")

      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/bulk/payment-status`,
        {
          bookingIds: pendingSelectedBookings.map(b => b._id),
          paymentStatus: "paid",
          paymentMode: bulkPaymentMode,
          paymentNotes: bulkPaymentNotes.trim(),
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )

      toast.success(res.data.message || `Marked ${pendingSelectedBookings.length} bookings as PAID!`)
      setBulkPaymentModalOpen(false)
      setSelectedIds([])
      fetchBookings()
    } catch (err) {
      console.error("Bulk mark as paid error:", err)
      toast.error(err.response?.data?.message || "Failed to mark orders as paid.")
    } finally {
      setIsUpdatingBulkPayment(false)
    }
  }

  // Invoice State
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const [invoiceBookings, setInvoiceBookings] = useState([])
  const [senderGst, setSenderGst] = useState("")
  const [invoiceCompany, setInvoiceCompany] = useState("SRQ ENGINEERS PARCEL AND HAUL PRIVATE LIMITED")
  const [isGeneratingInvoice, setIsGeneratingInvoice] = useState(false)
  const [generatedInvoices, setGeneratedInvoices] = useState([])
  const [existingInvoice, setExistingInvoice] = useState(null)
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false)

  useEffect(() => {
    fetchBookings()
  }, [currentPage, statusFilter, attentionFilter, serviceFilter, paymentFilter, searchTerm, vendorFilter, partnerFilter, officeFilter, staffFilter, dateFilter, customStartDate, customEndDate])

  const fetchBookings = async () => {
    try {
      setLoading(true)
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")

      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          page: currentPage,
          limit: limit,
          status: statusFilter,
          attentionFilter: attentionFilter === "all" ? "" : attentionFilter,
          serviceType: serviceFilter,
          paymentStatus: paymentFilter,
          search: searchTerm,
          vendorFilter: vendorFilter,
          courierFilter: vendorFilter,
          partnerFilter: partnerFilter === "all" ? "" : partnerFilter,
          officeId: officeFilter === "all" ? "" : officeFilter,
          createdBy: staffFilter === "all" ? "" : staffFilter,
          startDate: getEffectiveStartDate(),
          endDate: getEffectiveEndDate(),
        },
      })

      setBookings(response.data.bookings)
      setTotalPages(response.data.totalPages)
      if (response.data.paymentSummary) {
        setPaymentSummary(response.data.paymentSummary)
      }
      if (response.data.verificationSummary) {
        setVerificationSummary(response.data.verificationSummary)
      }
    } catch (error) {
      toast.error("Error fetching bookings")
      console.error("Error fetching bookings:", error)
    } finally {
      setLoading(false)
    }
  }

  // Helper to calculate effective dates for API
  const formatLocalDate = (d) => {
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const getEffectiveStartDate = (overrideDateFilter) => {
    const activeDateFilter = overrideDateFilter || dateFilter
    if (activeDateFilter === "all") return ""
    if (activeDateFilter === "custom") return customStartDate

    const now = new Date()
    if (activeDateFilter === "today") {
      return formatLocalDate(now)
    }
    if (activeDateFilter === "last7") {
      const d = new Date()
      d.setDate(d.getDate() - 7)
      return formatLocalDate(d)
    }
    if (activeDateFilter === "last30") {
      const d = new Date()
      d.setDate(d.getDate() - 30)
      return formatLocalDate(d)
    }
    return ""
  }

  const getEffectiveEndDate = (overrideDateFilter) => {
    const activeDateFilter = overrideDateFilter || dateFilter
    if (activeDateFilter === "all") return ""
    if (activeDateFilter === "custom") return customEndDate
    return formatLocalDate(new Date())
  }

  const getStatusColor = (status) => {
    const colors = {
      pending: "bg-yellow-100 text-yellow-800",
      confirmed: "bg-blue-100 text-blue-800",
      picked: "bg-purple-100 text-purple-800",
      "in-transit": "bg-indigo-100 text-indigo-800",
      "out-for-delivery": "bg-orange-100 text-orange-800",
      delivered: "bg-green-100 text-green-800",
      cancelled: "bg-red-100 text-red-800",
      empty_box_delivered: "bg-blue-100 text-blue-800",
      filled_box_picked: "bg-teal-100 text-teal-800",
    }
    return colors[status] || "bg-gray-100 text-gray-800"
  }

  const handleSearch = (e) => {
    e.preventDefault()
    setCurrentPage(1)
    fetchBookings()
  }

  const handleUnassignDocket = async () => {
    try {
      setUnassigning(true);
      const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
      await axios.put(
        `${import.meta.env.VITE_API_URL}/api/bookings/${unassignModal.id}/unassign-docket`,
        {},
        { headers: { Authorization: `Bearer ${t}` } }
      );
      toast.success("Docket unassigned successfully!");
      setDocketId("");
      setIsTrackingIdEditable(true);
      setUnassignModal({ open: false, id: null });
      fetchBookings(); // Refresh list to show it's unassigned
    } catch (error) {
      console.error(error);
      toast.error("Failed to unassign docket");
    } finally {
      setUnassigning(false);
    }
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Bookings Management</h1>
        <p className="text-gray-600 dark:text-gray-400">Manage all courier bookings</p>
      </div>

      {/* Filters Section */}
      <div className="bg-white dark:bg-[#111111] rounded-2xl shadow-sm border border-gray-100 dark:border-white/10 p-5 md:p-6 mb-6 transition-colors">
        {/* Search Bar Row */}
        <div className="mb-4">
          <form onSubmit={handleSearch} className="w-full">
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 h-5 w-5 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by Booking ID, Track ID, Sender/Receiver Name, Phone, City..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full pl-11 pr-24 py-2.5 bg-gray-50/70 dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400 dark:placeholder-gray-500 text-sm font-medium transition-all outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("")
                    setCurrentPage(1)
                  }}
                  className="absolute right-20 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 transition-colors"
                  title="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="submit"
                className="absolute right-2 top-1/2 -translate-y-1/2 px-3.5 py-1.5 bg-primary-600 hover:bg-primary-700 active:scale-95 text-white rounded-lg text-xs font-bold shadow-sm transition-all flex items-center gap-1.5"
              >
                <span>Search</span>
              </button>
            </div>
          </form>
        </div>
        
        {/* Dropdown Filters Row */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
            <select
              value={serviceFilter}
              onChange={(e) => {
                setServiceFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm transition-colors"
            >
              <option value="all">All Services</option>
              <option value="campus-parcel">Campus Parcel</option>
              <option value="courier">Courier</option>
              <option value="shifting">Shifting</option>
              <option value="express">Express</option>
              <option value="premium">Premium</option>
              <option value="surface">Surface</option>
              <option value="air">Air</option>
              <option value="international">International</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm transition-colors"
            >
              <option value="all">All Status</option>
              <option value="active">Active (Non-Cancelled)</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="picked">Picked</option>
              <option value="in-transit">In-Transit</option>
              <option value="out-for-delivery">Out for Delivery</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {/* Tracking Verification Attention Filter */}
            <select
              value={attentionFilter}
              onChange={(e) => {
                setAttentionFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors font-medium"
              title="Filter by Verification Attention (Unchecked 1 day, 2 days, 3+ days)"
            >
              <option value="all">All Verification</option>
              <option value="new">🆕 New (&lt; 24h) ({verificationSummary.newCount || 0})</option>
              <option value="day3_plus">🚨 3+ Days Overdue ({verificationSummary.day3Count || 0})</option>
              <option value="day2">⚠️ 2 Days Unchecked ({verificationSummary.day2Count || 0})</option>
              <option value="day1">⚠️ 1 Day Unchecked ({verificationSummary.day1Count || 0})</option>
              <option value="attention_needed">⚠️ All Needs Attention ({verificationSummary.totalAttentionCount || 0})</option>
              <option value="checked">✓ Checked (&lt; 24h) ({verificationSummary.checkedCount || 0})</option>
            </select>

            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors"
            >
              <option value="all">All Payments</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
            </select>

            {/* Courier Partner Filter (Shipping Carrier) */}
            <select
              value={vendorFilter}
              onChange={(e) => {
                setVendorFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors font-medium"
              title="Filter by Shipping Courier (DTDC, Delhivery, BlueDart...)"
            >
              <option value="all">All Couriers</option>
              <option value="bluedart">BlueDart</option>
              <option value="dtdc (hirak)">DTDC (Hirak)</option>
              <option value="dtdc (sanjay)">DTDC (Sanjay)</option>
              <option value="delhivery">Delhivery</option>
              <option value="safe express">Safe Express</option>
              <option value="india post">India Post</option>
              <option value="i carry">I Carry</option>
              <option value="other">Other</option>
              <option value="none">No Courier Assigned</option>
            </select>

            {/* Corporate Partner Filter (B2B Business Client) */}
            <select
              value={partnerFilter}
              onChange={(e) => {
                setPartnerFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors font-medium"
              title="Filter by Corporate Partner (B2B Client) or Direct Customer"
            >
              <option value="all">All Partners & Direct</option>
              <option value="none">Direct Customers Only</option>
              {vendors.map((v) => (
                <option key={v._id} value={v.partnerId}>
                  {v.name} ({v.partnerId})
                </option>
              ))}
            </select>

            <select
              value={staffFilter}
              onChange={(e) => {
                setStaffFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors"
            >
              <option value="all">All Staff</option>
              {riders.map((user) => (
                <option key={user._id} value={user._id}>
                  {user.name || user.username} ({user.role})
                </option>
              ))}
            </select>

            <select
              value={officeFilter}
              onChange={(e) => {
                setOfficeFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 transition-colors"
            >
              <option value="main">Main Office</option>
              <option value="all">All Offices</option>
              {offices.map(office => (
                <option key={office._id} value={office._id}>{office.name} ({office.code})</option>
              ))}
            </select>

            <button
              onClick={handleExportExcel}
              className="flex items-center gap-2 px-3 py-2 bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 rounded-lg hover:bg-green-100 dark:hover:bg-green-500/20 transition-colors text-sm font-medium border border-green-200 dark:border-green-500/20"
              title="Export All Filtered to Excel"
            >
              <FileDown className="h-4 w-4" />
              Export
            </button>

            <button
              onClick={handleResetFilters}
              className="flex items-center gap-2 px-3 py-2 bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-white/10 transition-colors text-sm font-medium border border-gray-200 dark:border-white/10"
              title="Reset All Filters"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          </div>

        <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-gray-100 dark:border-white/10">
          <div className="flex items-center gap-2 font-medium text-gray-500 dark:text-gray-400">
            <Calendar className="h-4 w-4" />
            <span className="text-sm">Date Filter:</span>
            <select
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white rounded-lg px-3 py-2 text-sm ml-1 transition-colors"
            >
              <option value="all">Anytime</option>
              <option value="today">Today</option>
              <option value="last7">Last Week</option>
              <option value="last30">Last Month</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {dateFilter === "custom" && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => {
                  setCustomStartDate(e.target.value)
                  setCurrentPage(1)
                }}
                className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white color-scheme-light dark:color-scheme-dark rounded-lg px-3 py-2 text-sm transition-colors"
              />
              <span className="text-gray-400 dark:text-gray-500">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => {
                  setCustomEndDate(e.target.value)
                  setCurrentPage(1)
                }}
                className="border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] dark:text-white color-scheme-light dark:color-scheme-dark rounded-lg px-3 py-2 text-sm transition-colors"
              />
            </div>
          )}
        </div>

        {/* Verification Attention Quick Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100 dark:border-white/10">
          <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5 mr-1">
            <Clock className="w-3.5 h-3.5" />
            Verification Status:
          </span>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter("all")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
              attentionFilter === "all"
                ? "bg-gray-900 text-white dark:bg-white dark:text-black border-transparent shadow-sm"
                : "bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-white/10 hover:bg-gray-200"
            }`}
          >
            All Shipments
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "day3_plus" ? "all" : "day3_plus")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "day3_plus"
                ? "bg-red-600 text-white border-red-600 shadow-sm ring-2 ring-red-500/20"
                : "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30 hover:bg-red-500/20"
            }`}
            title="Filter bookings unchecked for 3+ days (Overdue)"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>🚨 3+ Days Overdue</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "day3_plus" ? "bg-white/20 text-white" : "bg-red-500/20 text-red-700 dark:text-red-300"
            }`}>
              {verificationSummary.day3Count || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "day2" ? "all" : "day2")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "day2"
                ? "bg-orange-600 text-white border-orange-600 shadow-sm ring-2 ring-orange-500/20"
                : "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30 hover:bg-orange-500/20"
            }`}
            title="Filter bookings unchecked for 2 days"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>⚠️ 2 Days Unchecked</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "day2" ? "bg-white/20 text-white" : "bg-orange-500/20 text-orange-700 dark:text-orange-300"
            }`}>
              {verificationSummary.day2Count || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "day1" ? "all" : "day1")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "day1"
                ? "bg-yellow-500 text-gray-900 border-yellow-500 shadow-sm ring-2 ring-yellow-500/20 font-extrabold"
                : "bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border-yellow-500/30 hover:bg-yellow-500/20"
            }`}
            title="Filter bookings unchecked for 1 day"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>⚠️ 1 Day Unchecked</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "day1" ? "bg-gray-900/20 text-gray-900" : "bg-yellow-500/20 text-yellow-700 dark:text-yellow-300"
            }`}>
              {verificationSummary.day1Count || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "attention_needed" ? "all" : "attention_needed")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "attention_needed"
                ? "bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-500/20"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
            }`}
            title="Filter all bookings needing attention (1d, 2d, 3d+ overdue)"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>⚠️ All Needs Attention</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "attention_needed" ? "bg-white/20 text-white" : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
            }`}>
              {verificationSummary.totalAttentionCount || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "checked" ? "all" : "checked")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "checked"
                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20"
                : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20"
            }`}
            title="Filter shipments checked in last 24 hours"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>✓ Checked (&lt; 24h)</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "checked" ? "bg-white/20 text-white" : "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
            }`}>
              {verificationSummary.checkedCount || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttentionFilter(attentionFilter === "new" ? "all" : "new")
              setCurrentPage(1)
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
              attentionFilter === "new"
                ? "bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-500/20"
                : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30 hover:bg-blue-500/20"
            }`}
            title="Filter new shipments created within last 24 hours"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>🆕 New (&lt; 24h)</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
              attentionFilter === "new" ? "bg-white/20 text-white" : "bg-blue-500/20 text-blue-700 dark:text-blue-300"
            }`}>
              {verificationSummary.newCount || 0}
            </span>
          </button>
        </div>
      </div>

      {/* Payment & Revenue Summary Cards (Visible only to Admin, hidden from Staff) */}
      {isAdmin && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {/* Paid Amount Card */}
          <div
            onClick={() => {
              setPaymentFilter(paymentFilter === "paid" ? "all" : "paid")
              setCurrentPage(1)
            }}
            className={`cursor-pointer rounded-xl p-4 transition-all duration-200 border ${
              paymentFilter === "paid"
                ? "bg-green-50/80 dark:bg-green-950/30 border-green-500 ring-2 ring-green-500/20 shadow-sm"
                : "bg-white dark:bg-[#111111] border-gray-200 dark:border-white/10 hover:border-green-300 dark:hover:border-green-500/30"
            }`}
            title="Click to toggle Paid filter"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Paid Amount
              </span>
              <div className={`p-2 rounded-lg ${
                paymentFilter === "paid" ? "bg-green-600 text-white" : "bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-400"
              }`}>
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                ₹{Number(paymentSummary.totalPaidAmount || 0).toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-bold text-green-700 dark:text-green-400 bg-green-100 dark:bg-green-500/20 px-2 py-0.5 rounded-full">
                {paymentSummary.paidCount || 0} Paid
              </span>
            </div>
            <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
              {paymentFilter === "paid" ? "● Active Filter (Click to clear)" : "Click to view paid bookings"}
            </p>
          </div>

          {/* Pending Amount Card */}
          <div
            onClick={() => {
              setPaymentFilter(paymentFilter === "pending" ? "all" : "pending")
              setCurrentPage(1)
            }}
            className={`cursor-pointer rounded-xl p-4 transition-all duration-200 border ${
              paymentFilter === "pending"
                ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-500 ring-2 ring-amber-500/20 shadow-sm"
                : "bg-white dark:bg-[#111111] border-gray-200 dark:border-white/10 hover:border-amber-300 dark:hover:border-amber-500/30"
            }`}
            title="Click to toggle Pending filter"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Pending Amount
              </span>
              <div className={`p-2 rounded-lg ${
                paymentFilter === "pending" ? "bg-amber-600 text-white" : "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400"
              }`}>
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                ₹{Number(paymentSummary.totalPendingAmount || 0).toLocaleString("en-IN")}
              </span>
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 rounded-full">
                  {paymentSummary.pendingCount || 0} Pending
                </span>
              </div>
            </div>
            <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
              {paymentFilter === "pending" ? "● Active Filter (Click to clear)" : "Click to view pending bookings"}
            </p>
          </div>

          {/* Total Filtered Value Card */}
          <div
            onClick={() => {
              setPaymentFilter("all")
              setCurrentPage(1)
            }}
            className={`cursor-pointer rounded-xl p-4 transition-all duration-200 border ${
              paymentFilter === "all"
                ? "bg-blue-50/40 dark:bg-blue-950/20 border-blue-400/60 ring-1 ring-blue-400/20 shadow-sm"
                : "bg-white dark:bg-[#111111] border-gray-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-blue-500/30"
            }`}
            title="Click to reset payment filter to All"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Total Filtered Value
              </span>
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                ₹{Number(paymentSummary.totalAmount || 0).toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-bold text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-500/20 px-2 py-0.5 rounded-full">
                {paymentSummary.totalCount || 0} Total
              </span>
            </div>
            <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
              {paymentFilter === "all" ? "Showing all bookings" : "Click to show all bookings"}
            </p>
          </div>
        </div>
      )}

      {/* Bookings Table Table */}
      <div className="bg-white dark:bg-[#111111] rounded-lg shadow overflow-hidden transition-colors border border-transparent dark:border-white/10">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto styled-scrollbar styled-scrollbar-top min-h-[380px]">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-white/10">
                <thead className="bg-gray-50 dark:bg-white/5 transition-colors sticky top-0 z-10">
                  <tr>
                    <th className="px-6 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === bookings.length && bookings.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded border-gray-300 dark:border-white/10 bg-white dark:bg-transparent text-primary-600 focus:ring-primary-500 h-4 w-4"
                      />
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Booking ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Sender</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Receiver</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Bill To</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Item Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Service</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Amount</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">Chargeable Wt.</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">Payment</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Partner</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Courier & Docket</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Created By</th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-[#111111] divide-y divide-gray-200 dark:divide-white/10">
                  {bookings.map((booking, index) => (
                    <tr key={booking._id} className={`hover:bg-gray-50 dark:hover:bg-white/5 transition-colors relative hover:z-20 ${selectedIds.includes(booking._id) ? 'bg-primary-50/30 dark:bg-primary-500/10' : ''}`}>
                      <td className="px-6 py-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(booking._id)}
                          onChange={() => toggleSelect(booking._id)}
                          className="rounded border-gray-300 dark:border-white/10 bg-white dark:bg-transparent text-primary-600 focus:ring-primary-500 h-4 w-4"
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                          {booking.isVendorBooking && booking.pickupDate ? (
                            new Date(booking.pickupDate).toLocaleDateString('en-GB', {
                              day: '2-digit', month: 'short', year: 'numeric'
                            })
                          ) : (
                            new Date(booking.createdAt).toLocaleDateString('en-GB', {
                              day: '2-digit', month: 'short', year: 'numeric'
                            })
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {booking.isVendorBooking && booking.pickupDate ? (
                            new Date(booking.pickupDate).toLocaleTimeString('en-US', {
                              hour: '2-digit', minute: '2-digit'
                            })
                          ) : (
                            new Date(booking.createdAt).toLocaleTimeString('en-US', {
                              hour: '2-digit', minute: '2-digit'
                            })
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900 dark:text-white">{booking.bookingId}</div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {booking.edl > 0 && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 dark:bg-orange-500/20 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/20">
                              EDL {booking.edl}
                            </span>
                          )}
                          {booking.km > 0 && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20">
                              {booking.km} KM
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-gray-900 dark:text-white w-48 line-clamp-2" title={booking.senderDetails?.name}>
                          {booking.senderDetails?.name}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">{booking.senderDetails?.phone}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-gray-900 dark:text-white w-48 line-clamp-2" title={booking.receiverDetails?.name}>
                          {booking.receiverDetails?.name}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">{booking.receiverDetails?.phone}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {booking.billingDetails?.billTo === 'Sender' && (
                           <span className="inline-flex px-2 py-1 text-[10px] font-bold rounded-full bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-400 uppercase">
                             Sender
                           </span>
                        )}
                        {booking.billingDetails?.billTo === 'Receiver' && (
                           <span className="inline-flex px-2 py-1 text-[10px] font-bold rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400 uppercase">
                             Receiver
                           </span>
                        )}
                        {booking.billingDetails?.billTo === 'Other' && (
                           <div className="flex flex-col">
                             <span className="inline-flex px-2 py-1 text-[10px] font-bold rounded-full bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-400 w-max mb-1 uppercase">
                               Other
                             </span>
                             <span className="text-[10px] text-gray-500 font-medium w-32 line-clamp-1" title={booking.billingDetails?.address || booking.billingDetails?.name}>
                               {booking.billingDetails?.name}
                             </span>
                           </div>
                        )}
                        {(!booking.billingDetails || !booking.billingDetails.billTo) && (
                           <span className="text-gray-400 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-gray-900 dark:text-white w-48 line-clamp-2 capitalize" title={booking.packageDetails?.description || "—"}>
                          {booking.packageDetails?.description || "—"}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-bold text-gray-800 dark:text-gray-200 capitalize">{booking.serviceType}</div>
                        <div className="text-[10px] text-gray-400 font-medium">Source: {booking.bookingSource || 'web'}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap overflow-visible relative group hover:z-50">
                        {(() => {
                          const attention = getVerificationAttention(booking);
                          return (
                            <div className="flex flex-col gap-1 items-start relative">
                              {/* Top: Status Badge */}
                              <div className="flex items-center space-x-1.5 cursor-help">
                                <span className={`inline-flex px-2 py-0.5 text-[10px] font-bold uppercase rounded-full border ${getStatusColor(booking.status)}`}>
                                  {booking.serviceType?.toLowerCase() === 'campus-parcel' 
                                    ? (booking.status === 'empty_box_delivered' ? 'Box Delivered (For Packing)' :
                                       booking.status === 'filled_box_picked' ? 'Box Picked (Ready)' :
                                       booking.status)
                                    : booking.status}
                                </span>
                                {isRecent(booking.updatedAt) && (
                                  <span className="flex h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" title="Updated in last 1 hour"></span>
                                )}
                              </div>

                              {/* Bottom: Last Checked Verification / Attention Indicator */}
                              <div>
                                <Link
                                  to={`/bookings/${booking._id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  title={`${attention.message} Click to open details and verify.`}
                                  className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded border transition-all cursor-pointer ${attention.badgeClass}`}
                                >
                                  {attention.tier === 'checked' && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500 shrink-0" />}
                                  {attention.tier === 'day1' && <Clock className="w-2.5 h-2.5 text-yellow-500 shrink-0" />}
                                  {attention.tier === 'day2' && <AlertTriangle className="w-2.5 h-2.5 text-orange-500 shrink-0" />}
                                  {attention.tier === 'day3_plus' && <AlertCircle className="w-2.5 h-2.5 text-red-500 shrink-0" />}
                                  {attention.tier === 'new' && <Clock className="w-2.5 h-2.5 text-blue-500 shrink-0" />}
                                  {attention.tier === 'closed' && <CheckCircle2 className="w-2.5 h-2.5 text-gray-400 shrink-0" />}
                                  <span>{attention.label}</span>
                                </Link>
                              </div>

                              {/* Hover Tooltip */}
                              <TrackingHistoryTooltip 
                                booking={booking} 
                                rowIndex={index}
                              />
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900 dark:text-white">
                        ₹{(() => {
                          const amt = Number(booking.pricing?.totalAmount);
                          if (amt > 0) return amt;
                          const base = Number(booking.pricing?.basePrice) || 0;
                          if (base > 0) {
                            const tax = Number(booking.pricing?.tax) || 0;
                            const pkg = Number(booking.pricing?.packagingCharge) || 0;
                            const disc = Number(booking.pricing?.discount || booking.couponDiscount) || 0;
                            return Math.round((base + tax + pkg - disc) * 100) / 100;
                          }
                          return 0;
                        })()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900 dark:text-white">
                        {booking.packageDetails?.chargeableWeight || booking.packageDetails?.weight || booking.weight || 0} {booking.packageDetails?.chargeableWeightUnit || booking.packageDetails?.weightUnit || booking.weightUnit || 'kg'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {(() => {
                          const isPartnerOrder = Boolean(
                            booking.isVendorBooking ||
                            booking.partnerId ||
                            (booking.vendorId && String(booking.vendorId).toUpperCase().startsWith('PAT'))
                          );
                          const isPostCutoverPartner =
                            isPartnerOrder &&
                            booking.createdAt &&
                            new Date(booking.createdAt) >= new Date("2026-12-16T00:00:00.000Z");

                          const effectiveStatus = isPostCutoverPartner
                            ? (
                                booking.vendorPaymentStatus === 'Paid'
                                  ? 'paid'
                                  : booking.vendorPaymentStatus === 'Partially Paid'
                                    ? 'partial'
                                    : 'pending'
                              )
                            : (booking.paymentStatus || 'pending');

                          return (
                            <div className="flex flex-col gap-1">
                              <span className={`inline-flex px-2 py-1 text-[10px] font-bold rounded-full w-max uppercase ${effectiveStatus === 'paid' ? 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-400' : effectiveStatus === 'partial' ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/20 dark:text-yellow-400'}`}>
                                {isPostCutoverPartner ? (booking.vendorPaymentStatus || 'Pending') : (booking.paymentStatus || 'pending')}
                              </span>
                              {!isPostCutoverPartner && effectiveStatus === 'partial' && booking.amountReceived > 0 && (
                                <span className="text-[10px] font-bold text-gray-500">₹{booking.amountReceived} Recv</span>
                              )}
                              {isPostCutoverPartner && booking.vendorPaidAmount > 0 && effectiveStatus === 'partial' && (
                                <span className="text-[10px] font-bold text-gray-500">₹{booking.vendorPaidAmount} Partner Recv</span>
                              )}
                              {isPostCutoverPartner && (
                                <span className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">
                                  Cust: {booking.paymentMethod || 'COD'} ({booking.paymentStatus || 'pending'})
                                  {Number(booking.customerAmount || booking.codAmount || 0) > 0 ? ` · ₹${booking.customerAmount || booking.codAmount}` : ''}
                                </span>
                              )}
                              {booking.paymentProof && (
                                <a href={`${import.meta.env.VITE_API_URL}${booking.paymentProof}`} target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-500 hover:underline flex items-center gap-1">
                                  View Proof
                                </a>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      {/* Corporate Partner (B2B Client) Cell */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {(() => {
                          let displayPartner = null;
                          let displayPartnerId = null;

                          if (booking.partnerName && !isCourierName(booking.partnerName)) {
                            displayPartner = booking.partnerName;
                            displayPartnerId = booking.partnerId;
                          } else if (booking.partnerId && !isCourierName(booking.partnerId)) {
                            displayPartnerId = booking.partnerId;
                            const matched = vendors.find(v => v.partnerId === booking.partnerId);
                            displayPartner = matched ? matched.name : (booking.partnerName || booking.partnerId);
                          } else if (booking.vendorId && String(booking.vendorId).startsWith('PAT')) {
                            displayPartnerId = booking.vendorId;
                            const matched = vendors.find(v => v.partnerId === booking.vendorId);
                            displayPartner = matched ? matched.name : (booking.senderDetails?.name || booking.vendorId);
                          } else if (booking.isVendorBooking && booking.vendorName && !isCourierName(booking.vendorName)) {
                            displayPartner = booking.vendorName;
                            displayPartnerId = booking.vendorId;
                          } else if (booking.isVendorBooking && booking.senderDetails?.name && !isCourierName(booking.senderDetails.name)) {
                            displayPartner = booking.senderDetails.name;
                          }

                          if (displayPartner) {
                            return (
                              <div className="flex flex-col">
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-700 dark:text-pink-400 truncate max-w-[160px]" title={displayPartner}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-pink-500 shrink-0"></span>
                                  {displayPartner}
                                </span>
                                {displayPartnerId && (
                                  <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500">
                                    {displayPartnerId}
                                  </span>
                                )}
                              </div>
                            );
                          }

                          return (
                            <span className="inline-flex px-2 py-0.5 text-[10px] font-medium rounded-full bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-gray-400">
                              Direct Customer
                            </span>
                          );
                        })()}
                      </td>

                      {/* Courier Partner & Docket Cell */}
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {(() => {
                          const courierCarrier = booking.courierName || (isCourierName(booking.vendorName) ? booking.vendorName : (isCourierName(booking.partnerName) ? booking.partnerName : ""));

                          if (courierCarrier || booking.vendorTrackingId) {
                            return (
                              <div className="flex flex-col">
                                <span className="text-xs font-bold uppercase text-gray-800 dark:text-gray-200">
                                  {courierCarrier || "Courier"}
                                </span>
                                {booking.vendorTrackingId ? (
                                  (courierCarrier || booking.vendorName)?.toLowerCase().includes('bluedart') ? (
                                    <a href="https://bluedart.com/home" target="_blank" rel="noopener noreferrer" className="text-[11px] font-mono font-bold text-blue-600 hover:underline">
                                      {booking.vendorTrackingId}
                                    </a>
                                  ) : (courierCarrier || booking.vendorName)?.toLowerCase().includes('delhivery') ? (
                                    <a href="https://www.delhivery.com/tracking" target="_blank" rel="noopener noreferrer" className="text-[11px] font-mono font-bold text-orange-600 hover:underline">
                                      {booking.vendorTrackingId}
                                    </a>
                                  ) : (courierCarrier || booking.vendorName)?.toLowerCase().includes('dtdc') ? (
                                    <a href="https://www.dtdc.com/track-your-shipment/" target="_blank" rel="noopener noreferrer" className="text-[11px] font-mono font-bold text-red-600 hover:underline">
                                      {booking.vendorTrackingId}
                                    </a>
                                  ) : (
                                    <span className="text-[11px] font-mono text-teal-600 dark:text-teal-400 font-bold">
                                      {booking.vendorTrackingId}
                                    </span>
                                  )
                                ) : (
                                  <span className="text-[10px] text-amber-500 font-medium">No Docket</span>
                                )}
                              </div>
                            );
                          }

                          return <span className="text-xs text-gray-400">-</span>;
                        })()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {booking.bookingSource === 'Agent' || booking.bookingSource === 'E-Docket' || booking.bookedByAgent || booking.agentUsername || booking.seededBy || (booking.notes && booking.notes.toLowerCase().includes('intake')) || (booking.notes && booking.notes.toLowerCase().includes('e-docket')) ? (
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex px-1.5 py-0.5 text-[10px] font-bold rounded bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-800/40">
                                E-Docket
                              </span>
                              <span className="text-sm font-bold text-gray-900 dark:text-white capitalize truncate max-w-[150px]" title={booking.bookedByAgent || booking.agentUsername || (booking.createdBy?.role === 'agent' ? booking.createdBy?.name : null) || "Agent"}>
                                {booking.bookedByAgent || booking.agentUsername || (booking.createdBy?.role === 'agent' ? booking.createdBy?.name : null) || "Agent"}
                              </span>
                            </div>
                            {(booking.seededByName || booking.verifiedByName || (booking.seededBy && (booking.createdBy?.name || booking.createdBy?.username))) && (
                              <span className="text-[11px] text-gray-500 dark:text-gray-400 font-medium mt-0.5">
                                Synced by: <span className="font-semibold text-gray-700 dark:text-gray-300">{booking.seededByName || booking.verifiedByName || "Admin"}</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-sm font-bold text-gray-900 dark:text-white capitalize">
                            {booking.createdBy?.name || booking.createdBy?.username || (booking.officeId ? "Office" : "Main Office")}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-medium">
                        <div className="flex items-center justify-center space-x-2">
                          <Link to={`/bookings/${booking._id}`} className="p-1 px-2.5 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-500/10 rounded-lg flex items-center gap-1.5 border border-primary-100 dark:border-primary-500/20 transition-colors">
                            <Eye className="h-4 w-4" />
                            <span className="text-xs font-bold">VIEW</span>
                          </Link>
                           {(booking.trackingId || booking.bookingId) && (
                            <button
                              onClick={() => {
                                setPdfBooking(booking);
                                setPdfOptions({
                                  receipt: true,
                                  label: true,
                                  declaration: true
                                });
                                setPdfModalOpen(true);
                              }}
                              className="p-1 px-2.5 text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg flex items-center gap-1.5 border border-red-100 dark:border-red-500/20 transition-colors"
                              title="Print Records"
                            >
                              <FileText className="h-4 w-4" />
                              <span className="text-xs font-bold uppercase">PDF</span>
                            </button>
                          )}
                          {(booking.trackingId || booking.bookingId) && (
                            <button
                              onClick={async () => {
                                setInvoiceBookings([booking._id]);
                                setSenderGst("");
                                setInvoiceCompany("SRQ ENGINEERS PARCEL AND HAUL PRIVATE LIMITED");
                                setGeneratedInvoices([]);
                                setExistingInvoice(null);
                                setInvoiceModalOpen(true);
                                
                                try {
                                  const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
                                  const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/invoices/booking/${booking._id}`, {
                                    headers: { Authorization: `Bearer ${t}` }
                                  });
                                  setExistingInvoice(res.data);
                                } catch (err) {
                                  if (err.response && err.response.status !== 404) {
                                    console.error("Error fetching invoice", err);
                                  }
                                }
                              }}
                              className="p-1 px-2.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded-lg flex items-center gap-1.5 border border-blue-100 dark:border-blue-500/20 transition-colors"
                              title="Generate Invoice"
                            >
                              <FileText className="h-4 w-4" />
                              <span className="text-xs font-bold uppercase">INVOICE</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setPaymentBooking(booking);
                              setPaymentStatus(booking.paymentStatus === "pending" ? "paid" : booking.paymentStatus || "paid");
                              setAmountReceived(booking.amountReceived || "");
                              setPaymentProof(null);
                              setPaymentModalOpen(true);
                            }}
                            className="p-1 px-2.5 text-green-600 dark:text-green-500 hover:bg-green-50 dark:hover:bg-green-500/10 rounded-lg flex items-center gap-1.5 border border-green-100 dark:border-green-500/20 transition-colors"
                            title="Update Payment"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span className="text-xs font-bold uppercase">PAYMENT</span>
                          </button>
                          {booking.status !== 'cancelled' && (
                            <button
                              onClick={() => {
                                setCancelBooking(booking);
                                setCancelReason("");
                                setCancelModalOpen(true);
                              }}
                              className="p-1 px-2.5 text-red-600 dark:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg flex items-center gap-1.5 border border-red-100 dark:border-red-500/20 transition-colors"
                              title="Cancel Order"
                            >
                              <XCircle className="h-4 w-4" />
                              <span className="text-xs font-bold uppercase">CANCEL</span>
                            </button>
                          )}
                          {booking.serviceType?.toLowerCase() === "campus-parcel" && (
                            <button
                              onClick={() => {
                                setReschedulingBooking(booking);
                                setRescheduleData({
                                  type: "pickup",
                                  date: new Date().toISOString().split('T')[0],
                                  slot: "Anytime",
                                  source: "customer"
                                });
                                setRescheduleModalOpen(true);
                              }}
                              className="p-1 px-2.5 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-500/10 rounded-lg flex items-center gap-1.5 border border-orange-100 dark:border-orange-500/20 transition-colors"
                              title="Reschedule Pickup/Delivery"
                            >
                              <Calendar className="h-4 w-4" />
                              <span className="text-xs font-bold uppercase">Reschedule</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setDocketModal({ open: true, booking: booking });
                              setDocketVendor(booking.vendorName || "");
                              setDocketId(booking.vendorTrackingId || "");
                              setIsTrackingIdEditable(false);
                            }}
                            className="p-1 px-2.5 text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 rounded-lg flex items-center gap-1.5 border border-teal-100 dark:border-teal-500/20 transition-colors"
                            title="Quick Assign Docket"
                          >
                            <Tag className="h-4 w-4" />
                            <span className="text-xs font-bold uppercase">DOCKET</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {bookings.length === 0 && (
                    <tr>
                      <td colSpan="10" className="px-6 py-10 text-center text-gray-500 dark:text-gray-400 italic">No bookings found matching your filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Bulk Action Floating Bar */}
            {selectedIds.length > 0 && (
              <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 bg-gray-900 dark:bg-black/90 dark:border dark:border-white/10 backdrop-blur-sm text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-6 animate-in slide-in-from-bottom-10 duration-300">
                <div className="flex items-center gap-3 border-r border-gray-700 dark:border-gray-800 pr-6">
                  <div className="bg-primary-500 text-white text-xs font-bold px-2 py-1 rounded-full">
                    {selectedIds.length}
                  </div>
                  <span className="text-sm font-medium">Selected</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const now = new Date();
                      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                      setBulkUpdates([{
                        status: "pending",
                        location: "",
                        description: "",
                        timestamp: now.toISOString().slice(0, 16)
                      }]);
                      setBulkModal({ open: true, type: "status" });
                    }}
                    className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-primary-400"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Update Status
                  </button>
                  <button
                    onClick={() => setBulkModal({ open: true, type: "assign" })}
                    className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-amber-400"
                  >
                    <UserPlus className="w-4 h-4" />
                    Assign Rider
                  </button>
                  <button
                    onClick={() => setBulkModal({ open: true, type: "vendor" })}
                    className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-pink-400"
                  >
                    <UserPlus className="w-4 h-4" />
                    Assign Partner
                  </button>
                  <button
                    onClick={() => {
                      setDocketModal({ open: true, booking: "bulk" });
                      setDocketVendor("");
                      setDocketId("");
                      setIsTrackingIdEditable(false);
                    }}
                    className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-teal-400"
                  >
                    <Tag className="w-4 h-4" />
                    Assign Courier & Docket
                  </button>
                  <button
                    onClick={() => {
                      setInvoiceBookings(selectedIds);
                      setSenderGst("");
                      setInvoiceCompany("SRQ ENGINEERS PARCEL AND HAUL PRIVATE LIMITED");
                      setGeneratedInvoices([]);
                      setExistingInvoice(null);
                      setInvoiceModalOpen(true);
                    }}
                    className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-blue-400"
                  >
                    <FileText className="w-4 h-4" />
                    Generate Invoice
                  </button>
                  {/* Mark as Paid Action - Only visible if there are pending payment orders selected */}
                  {pendingSelectedBookings.length > 0 && (
                    <button
                      onClick={() => {
                        setBulkPaymentMode("online");
                        setBulkPaymentNotes("");
                        setBulkPaymentModalOpen(true);
                      }}
                      className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30"
                      title="Mark pending selected orders as Paid"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>
                        Mark as Paid {pendingSelectedBookings.length > 1 ? `(${pendingSelectedBookings.length})` : ''}
                      </span>
                    </button>
                  )}
                  {selectedIds.length === 1 && pendingSelectedBookings.length === 1 && (
                    <button
                      onClick={() => {
                        const booking = bookings.find(b => b._id === selectedIds[0]);
                        if (booking) {
                          setPaymentBooking(booking);
                          setPaymentStatus("paid");
                          setAmountReceived(booking.pricing?.totalAmount || booking.totalAmount || "");
                          setPaymentProof(null);
                          setPaymentModalOpen(true);
                        }
                      }}
                      className="flex items-center gap-2 hover:bg-gray-800 px-3 py-2 rounded-xl transition-colors text-sm font-bold text-green-400"
                      title="Update payment details / upload proof"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      Edit Payment
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedIds([])}
                    className="ml-4 text-xs text-gray-400 hover:text-white transition-colors"
                  >
                    Deselect All
                  </button>
                </div>
              </div>
            )}

            {/* Bulk Update Modals */}
            {bulkModal.open && (
              <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                <div className="bg-white dark:bg-[#1A1A1A] border dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                  <div className="p-6 border-b border-gray-100 dark:border-white/10 flex justify-between items-center bg-gray-50 dark:bg-white/5 transition-colors">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                      {bulkModal.type === 'status' ? 'Bulk Status Update' : bulkModal.type === 'vendor' ? 'Bulk Corporate Partner Assignment' : 'Bulk Rider Assignment'}
                    </h3>
                    <button onClick={() => setBulkModal({ open: false, type: "" })} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                      <XCircle className="w-6 h-6" />
                    </button>
                  </div>

                  <div className="p-6">
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                      Applying changes to <span className="font-bold text-gray-900 dark:text-white">{selectedIds.length}</span> selected bookings.
                    </p>

                    {bulkModal.type === 'status' ? (
                      <div className="space-y-4">
                        <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar">
                          {bulkUpdates.map((update, index) => (
                            <div key={index} className="p-4 bg-gray-50 dark:bg-[#111111] border border-gray-250 dark:border-white/10 rounded-2xl relative space-y-3 shadow-sm border-2">
                              {/* Header with Card Number & Remove Button */}
                              <div className="flex justify-between items-center border-b border-gray-200 dark:border-white/10 pb-2">
                                <span className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">Status Update #{index + 1}</span>
                                {bulkUpdates.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBulkUpdates(prev => prev.filter((_, i) => i !== index))
                                    }}
                                    className="text-red-500 hover:text-red-700 text-xs font-bold flex items-center gap-1 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Remove
                                  </button>
                                )}
                              </div>

                              {/* Row 1: Status selection buttons */}
                              <div>
                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Status</label>
                                <div className="grid grid-cols-4 gap-1">
                                  {["pending", "picked", "in-transit", "reached", "out-for-delivery", "delivered", "cancelled"].map(s => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() => {
                                        setBulkUpdates(prev => {
                                          const copy = [...prev];
                                          copy[index].status = s;
                                          return copy;
                                        })
                                      }}
                                      className={`px-1.5 py-1 rounded-lg text-[9px] font-bold border transition-all truncate ${update.status === s
                                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-500/10 text-primary-700 dark:text-primary-400 shadow-sm'
                                        : 'border-gray-200 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20 bg-white dark:bg-transparent text-gray-600 dark:text-gray-300'
                                        }`}
                                    >
                                      {s.toUpperCase()}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Row 2: Location and DateTime */}
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Location</label>
                                  <input
                                    type="text"
                                    value={update.location}
                                    onChange={(e) => {
                                      setBulkUpdates(prev => {
                                        const copy = [...prev];
                                        copy[index].location = e.target.value;
                                        return copy;
                                      })
                                    }}
                                    placeholder="Hub Name, City"
                                    className="w-full px-3 py-1.5 bg-white dark:bg-[#111111] dark:text-white border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 transition-all font-medium"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Date & Time</label>
                                  <input
                                    type="datetime-local"
                                    value={update.timestamp}
                                    onChange={(e) => {
                                      setBulkUpdates(prev => {
                                        const copy = [...prev];
                                        copy[index].timestamp = e.target.value;
                                        return copy;
                                      })
                                    }}
                                    className="w-full px-3 py-1.5 bg-white dark:bg-[#111111] dark:text-white color-scheme-light dark:color-scheme-dark border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 transition-all font-semibold"
                                  />
                                </div>
                              </div>

                              {/* Row 3: Preset Note & Description */}
                              <div>
                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Tracking Note (Optional)</label>
                                <div className="flex gap-2">
                                  <select
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        setBulkUpdates(prev => {
                                          const copy = [...prev];
                                          copy[index].description = e.target.value;
                                          return copy;
                                        })
                                      }
                                    }}
                                    className="w-1/3 px-2 py-1 bg-white dark:bg-[#111111] dark:text-primary-400 border border-gray-200 dark:border-white/10 rounded-xl text-[10px] font-bold text-primary-600 focus:ring-2 focus:ring-primary-500 transition-all"
                                  >
                                    <option value="">Presets...</option>
                                    {PRESET_NOTES.map(note => (
                                      <option key={note} value={note}>{note}</option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={update.description}
                                    onChange={(e) => {
                                      setBulkUpdates(prev => {
                                        const copy = [...prev];
                                        copy[index].description = e.target.value;
                                        return copy;
                                      })
                                    }}
                                    placeholder="Or type custom note..."
                                    className="flex-1 px-3 py-1.5 bg-white dark:bg-[#111111] dark:text-white border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:ring-2 focus:ring-primary-500 transition-all font-medium"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}

                          {/* Add More Status Button */}
                          <button
                            type="button"
                            onClick={() => {
                              const now = new Date();
                              now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                              setBulkUpdates(prev => [
                                ...prev,
                                {
                                  status: "pending",
                                  location: "",
                                  description: "",
                                  timestamp: now.toISOString().slice(0, 16)
                                }
                              ])
                            }}
                            className="w-full py-2.5 border-2 border-dashed border-gray-200 dark:border-white/10 hover:border-primary-500 text-gray-500 dark:text-gray-400 hover:text-primary-600 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors bg-gray-50 dark:bg-white/5 hover:bg-primary-50/20"
                          >
                            <Plus className="w-4 h-4" />
                            Add More Status
                          </button>
                        </div>

                        {bulkUpdates.some(up => up.status === "delivered") && (
                          <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-500/10 rounded-xl border border-blue-100 dark:border-blue-500/20 flex items-center gap-3">
                            <input
                              type="checkbox"
                              id="bulkNotify"
                              checked={bulkNotify}
                              onChange={(e) => setBulkNotify(e.target.checked)}
                              className="h-5 w-5 text-primary-600 border-gray-300 dark:border-white/10 bg-white dark:bg-transparent rounded focus:ring-primary-500 cursor-pointer"
                            />
                            <label htmlFor="bulkNotify" className="text-xs font-bold text-blue-800 dark:text-blue-400 cursor-pointer">
                              Send Delivered Message (Email) to all customers
                            </label>
                          </div>
                        )}
                      </div>
                    ) : bulkModal.type === 'vendor' ? (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Select Corporate Partner</label>
                          <select
                            value={bulkVendorAssignment.vendorId}
                            onChange={(e) => {
                              const selected = vendors.find(v => v.partnerId === e.target.value);
                              setBulkVendorAssignment({
                                vendorId: selected?.partnerId || "",
                                vendorName: selected?.name || ""
                              });
                            }}
                            className="w-full rounded-xl border-gray-200 dark:border-white/10 bg-white dark:bg-[#111111] dark:text-white focus:ring-primary-500 focus:border-primary-500 text-sm py-3 transition-colors"
                          >
                            <option value="">Choose a corporate partner (Anand Cure, Hancore, etc.)...</option>
                            {vendors.map(v => (
                              <option key={v._id} value={v.partnerId}>{v.name} ({v.partnerId})</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Select Rider</label>
                          <select
                            value={bulkAssignment.riderId}
                            onChange={(e) => setBulkAssignment(prev => ({ ...prev, riderId: e.target.value }))}
                            className="w-full rounded-xl border-gray-200 dark:border-white/10 bg-white dark:bg-[#111111] dark:text-white focus:ring-primary-500 focus:border-primary-500 text-sm py-3 transition-colors"
                          >
                            <option value="">Choose a rider...</option>
                            {riders.map(r => (
                              <option key={r._id} value={r._id}>{r.name} ({r.role})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Assign For</label>
                          <div className="flex gap-2">
                            {["pickup", "delivery", "both"].map(t => (
                              <button
                                key={t}
                                onClick={() => setBulkAssignment(prev => ({ ...prev, assignedFor: t }))}
                                className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border-2 transition-all ${bulkAssignment.assignedFor === t
                                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                  : 'border-gray-100 dark:border-white/10 hover:border-gray-200 dark:hover:border-white/20 text-gray-600 dark:text-gray-400'
                                  }`}
                              >
                                {t.toUpperCase()}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-6 bg-gray-50 dark:bg-white/5 border-t border-gray-100 dark:border-white/10 flex gap-3 transition-colors">
                    <button
                      onClick={() => setBulkModal({ open: false, type: "" })}
                      className="flex-1 px-4 py-3 border border-gray-200 dark:border-white/10 rounded-xl font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={isBulkUpdating}
                      onClick={bulkModal.type === 'status' ? handleBulkStatusUpdate : bulkModal.type === 'vendor' ? handleBulkAssignVendor : handleBulkAssignRider}
                      className={`flex-1 px-4 py-3 rounded-xl font-bold text-white shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 ${bulkModal.type === 'status' ? 'bg-primary-600 hover:bg-primary-700' : bulkModal.type === 'vendor' ? 'bg-pink-600 hover:bg-pink-700' : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                    >
                      {isBulkUpdating ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Confirm
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="px-6 py-4 bg-gray-50 dark:bg-white/5 border-t border-gray-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 transition-colors">
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-500 dark:text-gray-400 font-medium">Show:</span>
                  <select
                    value={limit}
                    onChange={(e) => {
                      setLimit(parseInt(e.target.value))
                      setCurrentPage(1)
                    }}
                    className="border border-gray-300 dark:border-white/10 rounded-lg px-2 py-1 text-sm bg-white dark:bg-[#1A1A1A] font-bold text-gray-700 dark:text-gray-300 transition-colors"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 order-3 sm:order-2 w-full sm:w-auto justify-center">
                  <span className="text-sm font-bold text-gray-900 dark:text-white px-3 py-1 bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10 rounded-lg shadow-sm transition-colors">
                    Page {currentPage} of {totalPages}
                  </span>
                </div>

                <div className="flex items-center gap-2 order-2 sm:order-3">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => prev - 1)}
                    className="px-4 py-2 text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-[#1A1A1A] border border-gray-300 dark:border-white/10 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                  >
                    Previous
                  </button>
                  <button
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => prev + 1)}
                    className="px-4 py-2 text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-[#1A1A1A] border border-gray-300 dark:border-white/10 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {/* PDF Options Modal */}
      {pdfModalOpen && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setPdfModalOpen(false)}>
              <div className="absolute inset-0 bg-gray-500 opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6 transition-colors">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-500/10 sm:mx-0 sm:h-10 sm:w-10">
                    <FileText className="h-6 w-6 text-red-600 dark:text-red-400" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Print Options
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Select which documents you want to include in the generated PDF for <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{pdfBooking?.bookingId}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-4 bg-gray-50 dark:bg-[#111111] p-4 rounded-xl border border-gray-200 dark:border-white/10 transition-colors">
                  <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 dark:hover:border-red-500/50 transition-colors cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={pdfOptions.receipt}
                      onChange={(e) => setPdfOptions({ ...pdfOptions, receipt: e.target.checked })}
                      className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 bg-white dark:bg-transparent rounded focus:ring-red-500 cursor-pointer"
                    />
                    <div className="ml-3">
                      <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700 dark:group-hover:text-red-400">Booking Receipt</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">Official proof of booking and charges</span>
                    </div>
                  </label>

                  <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 dark:hover:border-red-500/50 transition-colors cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={pdfOptions.label}
                      onChange={(e) => setPdfOptions({ ...pdfOptions, label: e.target.checked })}
                      className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 bg-white dark:bg-transparent rounded focus:ring-red-500 cursor-pointer"
                    />
                    <div className="ml-3">
                      <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700 dark:group-hover:text-red-400">Shipping Label (A6)</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">Compact label with QR code for the box</span>
                    </div>
                  </label>

                  <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 dark:hover:border-red-500/50 transition-colors cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={pdfOptions.declaration}
                      onChange={(e) => setPdfOptions({ ...pdfOptions, declaration: e.target.checked })}
                      className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 bg-white dark:bg-transparent rounded focus:ring-red-500 cursor-pointer"
                    />
                    <div className="ml-3">
                      <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700 dark:group-hover:text-red-400">Self-Declaration Form</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">Legal declaration signed by sender</span>
                    </div>
                  </label>

                  {pdfOptions.receipt && (
                    <div className="mt-4 p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10">
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Sender GST Number (Optional)</label>
                      <input
                        type="text"
                        value={receiptGst}
                        onChange={(e) => setReceiptGst(e.target.value)}
                        placeholder="e.g. 29ABCDE1234F1Z5"
                        className="w-full px-3 py-2 bg-gray-50 dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-red-500 font-medium text-sm"
                      />
                      <p className="text-[10px] text-gray-400 mt-1">Leave blank to auto-fetch if an invoice was already generated.</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-white/5 px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3 transition-colors">
                <button
                  type="button"
                  onClick={async () => {
                    if (!pdfOptions.receipt && !pdfOptions.label && !pdfOptions.declaration) {
                      toast.error("Please select at least one document");
                      return;
                    }
                    try {
                      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
                      const response = await axios.get(
                        `${import.meta.env.VITE_API_URL}/api/bookings/${pdfBooking?._id}/receipt?receipt=${pdfOptions.receipt}&label=${pdfOptions.label}&declaration=${pdfOptions.declaration}&gst=${receiptGst}`,
                        {
                          headers: { Authorization: `Bearer ${t}` },
                          responseType: "blob"
                        }
                      );
                      const url = window.URL.createObjectURL(new Blob([response.data]));
                      const link = document.createElement("a");
                      link.href = url;
                      link.setAttribute("download", `Booking_${pdfBooking?.bookingId}.pdf`);
                      document.body.appendChild(link);
                      link.click();
                      link.remove();
                      setPdfModalOpen(false);
                      toast.success("PDF generated successfully");
                    } catch (error) {
                      toast.error("Failed to generate PDF");
                    }
                  }}
                  className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-4 py-2 bg-red-600 text-base font-bold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:ml-3 sm:w-auto sm:text-sm transition-all hover:scale-105"
                >
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPdfModalOpen(false);
                    setReceiptGst("");
                  }}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Campus Modal */}
      {rescheduleModalOpen && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setRescheduleModalOpen(false)}>
              <div className="absolute inset-0 bg-gray-500 opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6 transition-colors">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 dark:bg-orange-500/10 sm:mx-0 sm:h-10 sm:w-10">
                    <Calendar className="h-6 w-6 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Reschedule Campus Parcel
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Update the pickup or delivery schedule for <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{reschedulingBooking?.bookingId}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-5 bg-gray-50 dark:bg-[#111111] p-5 rounded-xl border border-gray-200 dark:border-white/10 transition-colors">
                  {/* Reschedule Type Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Reschedule For:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, type: "pickup" })}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${rescheduleData.type === 'pickup' ? 'bg-orange-600 border-orange-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-orange-300 dark:hover:border-orange-500/50'}`}
                        >
                          Box Pickup
                        </button>
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, type: "delivery" })}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${rescheduleData.type === 'delivery' ? 'bg-orange-600 border-orange-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-orange-300 dark:hover:border-orange-500/50'}`}
                        >
                          Box Delivery
                        </button>
                    </div>
                  </div>

                  {/* Reschedule Source Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Reschedule Initiated By:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, source: "admin" })}
                          className={`p-3 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1.5 ${rescheduleData.source === 'admin' ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-blue-300 dark:hover:border-blue-500/50'}`}
                        >
                          <span className="text-center italic opacity-80 font-normal underline">Option 1</span>
                          <span>Admin/Company</span>
                        </button>
                        <button
                          onClick={() => setRescheduleData({ ...rescheduleData, source: "customer" })}
                          className={`p-3 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1.5 ${rescheduleData.source === 'customer' ? 'bg-green-600 border-green-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-green-300 dark:hover:border-green-500/50'}`}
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
                  <div className="p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 shadow-sm transition-colors">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                      <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Current Schedule Reference</span>
                    </div>
                    <div className="flex justify-between items-end">
                      <div>
                        <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                          {rescheduleData.type === 'pickup' 
                            ? (reschedulingBooking?.pickupDate ? new Date(reschedulingBooking.pickupDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not set')
                            : (reschedulingBooking?.boxDeliveryDate ? new Date(reschedulingBooking.boxDeliveryDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not set')}
                        </p>
                        <p className="text-[10px] text-gray-500 font-medium">
                          Slot: {rescheduleData.type === 'pickup' ? reschedulingBooking?.pickupSlot : (reschedulingBooking?.boxDeliverySlot || 'No slot selected')}
                        </p>
                      </div>
                      <div className="bg-blue-50 dark:bg-blue-500/10 px-2 py-0.5 rounded text-[9px] font-bold text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20 uppercase">
                        Live
                      </div>
                    </div>
                  </div>

                  {/* New Date */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Select New Date:</label>
                    <input
                      type="date"
                      value={rescheduleData.date}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, date: e.target.value })}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white color-scheme-light dark:color-scheme-dark border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 font-medium transition-colors"
                    />
                  </div>

                  {/* Slot Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Select Time Slot:</label>
                    <select
                      value={rescheduleData.slot}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, slot: e.target.value })}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 font-medium transition-colors"
                    >
                      <option value="10:00 AM - 01:00 PM">10:00 AM - 01:00 PM</option>
                      <option value="02:00 PM - 05:00 PM">02:00 PM - 05:00 PM</option>
                      <option value="Anytime">Anytime</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-white/5 px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3 transition-colors">
                <button
                  type="button"
                  disabled={rescheduleLoading || !rescheduleData.date}
                  onClick={async () => {
                    try {
                      setRescheduleLoading(true)
                      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
                      await axios.put(
                        `${import.meta.env.VITE_API_URL}/api/bookings/${reschedulingBooking?._id}/reschedule-campus`,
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
                      fetchBookings()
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
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-colors"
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
              <div className="absolute inset-0 bg-gray-500 opacity-75"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6 transition-colors">
                <div className="sm:flex sm:items-start">
                  <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-500/10 sm:mx-0 sm:h-10 sm:w-10">
                    <XCircle className="h-6 w-6 text-red-600 dark:text-red-400" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                      Cancel Booking
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Cancel booking <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{cancelBooking?.bookingId}</span>?
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-4 bg-gray-50 dark:bg-[#111111] p-4 rounded-xl border border-gray-200 dark:border-white/10 transition-colors">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Initiated By:</label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setCancelSource("admin")}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${cancelSource === 'admin' ? 'bg-red-600 border-red-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-red-300 dark:hover:border-red-500/50'}`}
                        >
                          Admin
                        </button>
                        <button
                          onClick={() => setCancelSource("customer")}
                          className={`p-2.5 rounded-lg border text-sm font-bold transition-all ${cancelSource === 'customer' ? 'bg-red-600 border-red-600 text-white shadow-md' : 'bg-white dark:bg-transparent border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-red-300 dark:hover:border-red-500/50'}`}
                        >
                          Customer
                        </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Reason:</label>
                    <select
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white rounded-lg text-sm transition-colors"
                    >
                      <option value="">Select reason...</option>
                      <option value="Customer requested cancellation">Customer requested cancellation</option>
                      <option value="Incorrect address provided">Incorrect details</option>
                      <option value="Duplicate booking">Duplicate booking</option>
                      <option value="Operational issue">Operational issue</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-white/5 px-6 py-4 sm:flex sm:flex-row-reverse gap-3 transition-colors">
                <button
                  type="button"
                  disabled={cancelling || !cancelReason}
                  onClick={async () => {
                    try {
                      setCancelling(true)
                      const t = localStorage.getItem("adminToken") || localStorage.getItem("token")
                      await axios.put(
                        `${import.meta.env.VITE_API_URL}/api/bookings/${cancelBooking?._id}/cancel`,
                        { reason: cancelReason, initiatedBy: cancelSource },
                        { headers: { Authorization: `Bearer ${t}` } }
                      )
                      toast.success("Booking cancelled successfully")
                      setCancelModalOpen(false)
                      fetchBookings()
                    } catch (error) {
                      toast.error("Failed to cancel booking")
                    } finally {
                      setCancelling(false)
                    }
                  }}
                  className="w-full px-6 py-2.5 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition-all active:scale-95 disabled:opacity-50"
                >
                  {cancelling ? 'Processing...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Docket Modal */}
      {docketModal.open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 border dark:border-white/10">
            <div className="p-6 border-b border-gray-100 dark:border-white/10 flex justify-between items-center bg-gray-50 dark:bg-white/5 transition-colors">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">{docketModal.booking === "bulk" ? "Bulk Assign Courier & Docket" : "Assign Courier & Docket"}</h3>
                <p className="text-[10px] font-bold text-teal-600 dark:text-teal-400 uppercase tracking-widest">{docketModal.booking === "bulk" ? `${selectedIds.length} Bookings Selected` : docketModal.booking?.bookingId}</p>
              </div>
              <button onClick={() => setDocketModal({ open: false, booking: null })} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="p-8 space-y-6 bg-white dark:bg-[#1A1A1A] transition-colors">
              <div>
                <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Courier Partner</label>
                <select
                  value={docketVendor}
                  onChange={async (e) => {
                    const vendor = e.target.value;
                    setDocketVendor(vendor);
                    if (vendor && vendor !== "Other") {
                      try {
                        const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
                        const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/dockets/next/${vendor}`, {
                          headers: { Authorization: `Bearer ${token}` }
                        });
                        if (res.data.docketId) {
                          setDocketId(res.data.docketId);
                          toast.success(`ID fetched for ${vendor}`);
                        }
                      } catch (err) {
                        console.error(err);
                      }
                    }
                  }}
                  className="w-full bg-gray-50 dark:bg-[#111111] border border-gray-200 dark:border-white/10 p-4 rounded-2xl outline-none focus:ring-2 focus:ring-teal-500 font-bold text-gray-900 dark:text-white transition-colors"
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
              </div>

              {docketVendor === "Other" && (
                <div>
                  <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Other Courier Name</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={otherDocketVendor}
                      onChange={(e) => setOtherDocketVendor(e.target.value)}
                      placeholder="Enter courier name"
                      className="w-full bg-gray-50 dark:bg-[#111111] border border-gray-200 dark:border-white/10 p-4 rounded-2xl outline-none focus:ring-2 focus:ring-teal-500 font-bold text-gray-900 dark:text-white transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-xs font-black text-gray-400 uppercase tracking-widest">Courier Tracking ID / Docket</label>
                  {!isTrackingIdEditable && (
                    <button
                      onClick={() => {
                        if (docketModal.booking !== "bulk" && docketModal.booking?.vendorTrackingId) {
                          setUnassignModal({ open: true, id: docketModal.booking._id })
                        } else {
                          setIsTrackingIdEditable(true);
                          setDocketId("");
                        }
                      }}
                      className="text-[10px] font-bold text-teal-600 dark:text-teal-400 hover:text-teal-700 uppercase tracking-wider bg-teal-50 dark:bg-teal-500/10 px-2 py-1 rounded-md transition-colors"
                    >
                      Manual Entry
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={docketId}
                    onChange={(e) => setDocketId(e.target.value)}
                    readOnly={!isTrackingIdEditable}
                    placeholder={isTrackingIdEditable ? "Enter Tracking ID manually..." : "Select a Courier to auto-fetch..."}
                    className={`w-full bg-gray-50 dark:bg-[#111111] border border-gray-200 dark:border-white/10 p-4 rounded-2xl outline-none focus:ring-2 focus:ring-teal-500 font-bold text-gray-900 dark:text-white transition-colors ${!isTrackingIdEditable ? 'opacity-60 cursor-not-allowed' : ''}`}
                  />
                  {isTrackingIdEditable && docketId && (
                    <button 
                      onClick={() => setDocketId("")}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-red-500"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <button
                onClick={async () => {
                  try {
                    setIsAssigningDocket(true);
                    const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
                    if (docketModal.booking === "bulk") {
                      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/bulk/assign-docket`, {
                        bookingIds: selectedIds,
                        vendorName: docketVendor === "Other" ? otherDocketVendor : docketVendor,
                        courierName: docketVendor === "Other" ? otherDocketVendor : docketVendor,
                        vendorTrackingId: docketId
                      }, { headers: { Authorization: `Bearer ${token}` } });
                      toast.success(`Docket assigned to ${selectedIds.length} bookings successfully`);
                      setSelectedIds([]);
                    } else {
                      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/${docketModal.booking._id}`, {
                        vendorName: docketVendor === "Other" ? otherDocketVendor : docketVendor,
                        courierName: docketVendor === "Other" ? otherDocketVendor : docketVendor,
                        vendorTrackingId: docketId
                      }, { headers: { Authorization: `Bearer ${token}` } });
                      toast.success("Docket assigned successfully");
                    }
                    setDocketModal({ open: false, booking: null });
                    fetchBookings();
                  } catch (err) {
                    toast.error("Failed to assign docket");
                  } finally {
                    setIsAssigningDocket(false);
                  }
                }}
                disabled={isAssigningDocket || !docketVendor || !docketId}
                className="w-full bg-teal-600 disabled:bg-gray-200 text-white font-black py-4 rounded-2xl shadow-xl shadow-teal-100 hover:bg-teal-700 transition-all flex items-center justify-center gap-2"
              >
                {isAssigningDocket ? "Saving..." : "Save Assignment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unassign Docket Modal */}
      {unassignModal.open && (
        <div className="fixed inset-0 z-[80] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setUnassignModal({ open: false, id: null })}>
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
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
                  onClick={() => setUnassignModal({ open: false, id: null })}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Update Payment Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-[80] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setPaymentModalOpen(false)}>
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white mb-4">
                  Update Payment Status
                </h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Payment Status</label>
                    <select
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value)}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-green-500 font-medium"
                    >
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                      <option value="partial">Partial Paid</option>
                    </select>
                  </div>

                  {paymentStatus === "partial" && (
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Amount Received</label>
                      <input
                        type="number"
                        value={amountReceived}
                        onChange={(e) => setAmountReceived(e.target.value)}
                        placeholder="Enter amount"
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-green-500 font-medium"
                      />
                    </div>
                  )}

                  {(paymentStatus === "paid" || paymentStatus === "partial") && (
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Payment Proof (Required)</label>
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
                        className="w-full px-2 py-2 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-green-500 text-xs"
                      />
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-[10px] text-gray-400">Max size: 100KB</p>
                        <a href="https://image.pi7.org/reduce-image-size-in-kb" target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-500 hover:underline">
                          Compress here
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                <button
                  type="button"
                  disabled={isUpdatingPayment || ((paymentStatus === "paid" || paymentStatus === "partial") && !paymentProof)}
                  onClick={async () => {
                    try {
                      setIsUpdatingPayment(true);
                      const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
                      
                      const formData = new FormData();
                      formData.append("paymentStatus", paymentStatus);
                      if (paymentStatus === "partial" && amountReceived) {
                        formData.append("amountReceived", amountReceived);
                      }
                      if (paymentProof) {
                        formData.append("paymentProof", paymentProof);
                      }

                      await axios.put(`${import.meta.env.VITE_API_URL}/api/bookings/${paymentBooking._id}/payment-status`, formData, {
                        headers: { 
                          Authorization: `Bearer ${t}`,
                          'Content-Type': 'multipart/form-data'
                        }
                      });
                      
                      toast.success("Payment status updated");
                      setPaymentModalOpen(false);
                      fetchBookings();
                    } catch (err) {
                      toast.error("Failed to update payment status");
                      console.error(err);
                    } finally {
                      setIsUpdatingPayment(false);
                    }
                  }}
                  className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-green-600 text-base font-bold text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 sm:ml-3 sm:w-auto sm:text-sm disabled:opacity-50 transition-all"
                >
                  {isUpdatingPayment ? 'Saving...' : 'Save Payment'}
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Mark as Paid Modal */}
      {bulkPaymentModalOpen && (
        <div className="fixed inset-0 z-[80] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => !isUpdatingBulkPayment && setBulkPaymentModalOpen(false)}>
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full border border-gray-100 dark:border-white/10 animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className="p-6 border-b border-gray-100 dark:border-white/10 flex justify-between items-center bg-gradient-to-r from-emerald-50 to-teal-50/40 dark:from-emerald-950/30 dark:to-teal-950/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-200 dark:shadow-none">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                      Mark as Paid
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                      Update payment status from pending to paid
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => !isUpdatingBulkPayment && setBulkPaymentModalOpen(false)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1.5 rounded-full hover:bg-white/60 dark:hover:bg-white/5 transition-colors"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <form onSubmit={handleBulkMarkAsPaid} className="p-6 space-y-4">
                {/* Stats / Total Amount Banner */}
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Orders to Mark as Paid
                    </span>
                    <div className="text-2xl font-black text-emerald-900 dark:text-emerald-200 mt-0.5">
                      {pendingSelectedBookings.length} {pendingSelectedBookings.length === 1 ? 'Order' : 'Orders'}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Total Amount
                    </span>
                    <div className="text-2xl font-black text-emerald-900 dark:text-emerald-200 mt-0.5">
                      ₹{pendingSelectedBookings.reduce((sum, b) => sum + Number(b.pricing?.totalAmount || b.totalAmount || 0), 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Notice if any already paid orders were selected */}
                {selectedIds.length > pendingSelectedBookings.length && (
                  <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-lg p-2.5">
                    <strong>Note:</strong> {selectedIds.length - pendingSelectedBookings.length} of your {selectedIds.length} selected orders are already marked as Paid and will remain unchanged.
                  </div>
                )}

                {/* Form fields */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-1">
                      Payment Mode / Method
                    </label>
                    <select
                      value={bulkPaymentMode}
                      onChange={(e) => setBulkPaymentMode(e.target.value)}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl shadow-sm focus:ring-2 focus:ring-emerald-500 font-medium text-sm"
                    >
                      <option value="online">Online / UPI (Default)</option>
                      <option value="cash">Cash</option>
                      <option value="bank_transfer">Bank Transfer / NEFT / RTGS</option>
                      <option value="card">Debit / Credit Card</option>
                      <option value="cheque">Cheque</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-1">
                      Payment Reference / Notes (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. UPI Ref / UTR / Batch Receipt No."
                      value={bulkPaymentNotes}
                      onChange={(e) => setBulkPaymentNotes(e.target.value)}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#111111] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-xl shadow-sm focus:ring-2 focus:ring-emerald-500 font-medium text-sm"
                    />
                  </div>
                </div>

                {/* Selected Pending Orders List */}
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1.5">
                    Orders being updated ({pendingSelectedBookings.length})
                  </label>
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-gray-200 dark:border-white/10 divide-y divide-gray-100 dark:divide-white/5 bg-gray-50/50 dark:bg-white/5 custom-scrollbar">
                    {pendingSelectedBookings.map((b) => (
                      <div key={b._id} className="p-2.5 flex items-center justify-between text-xs">
                        <div className="flex flex-col">
                          <span className="font-bold text-gray-900 dark:text-white font-mono">
                            {b.bookingId}
                          </span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[180px]">
                            {b.senderDetails?.name || 'Customer'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400">
                            {b.paymentStatus || 'pending'}
                          </span>
                          <span className="font-bold text-gray-900 dark:text-white">
                            ₹{Number(b.pricing?.totalAmount || b.totalAmount || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="pt-3 border-t border-gray-100 dark:border-white/10 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={isUpdatingBulkPayment}
                    onClick={() => setBulkPaymentModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-gray-300 dark:border-white/10 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingBulkPayment || pendingSelectedBookings.length === 0}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-emerald-200 dark:shadow-none flex items-center gap-2"
                  >
                    {isUpdatingBulkPayment && (
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    )}
                    <span>Confirm & Mark as Paid ({pendingSelectedBookings.length})</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Generate Invoice Modal */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-[80] overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => !isGeneratingInvoice && setInvoiceModalOpen(false)}>
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm"></div>
            </div>

            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100 dark:border-white/10">
              <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white mb-4">
                  Generate GST Invoice
                </h3>
                
                {existingInvoice ? (
                  <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg text-center">
                    <FileText className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                    <p className="text-gray-800 font-bold mb-1">Invoice Already Generated</p>
                    <p className="text-sm text-gray-600 mb-4">Invoice Number: <span className="font-mono bg-white px-2 py-1 rounded border border-gray-200">{existingInvoice.invoiceNumber}</span></p>
                    <p className="text-xs text-gray-500">Company: {existingInvoice.companyName}</p>
                    <p className="text-xs text-gray-500">Sender GST: {existingInvoice.senderGst}</p>
                  </div>
                ) : generatedInvoices && generatedInvoices.length > 0 ? (
                  <div className="p-4 bg-green-50 border border-green-200 rounded-lg text-center max-h-64 overflow-y-auto">
                    <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-2" />
                    <p className="text-green-800 font-bold mb-1">Generated {generatedInvoices.length} Invoice(s)!</p>
                    <div className="mt-4 text-sm text-green-700 flex flex-col gap-2">
                      {generatedInvoices.map((inv, idx) => (
                        <div key={idx} className="flex items-center justify-between bg-white px-3 py-2 rounded border border-green-200">
                          <span>Invoice: <span className="font-mono font-bold">{inv.invoiceNumber}</span></span>
                          <button 
                            onClick={() => handleDownloadInvoicePdf(inv.bookingId, inv.invoiceNumber)}
                            className="text-xs font-bold text-blue-600 hover:text-blue-800 underline"
                          >
                            Download PDF
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">Generating for {invoiceBookings.length} booking(s)</p>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Sender GST Number</label>
                      <input
                        type="text"
                        value={senderGst}
                        onChange={(e) => setSenderGst(e.target.value)}
                        placeholder="Enter Sender GST"
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Select Company / Bank</label>
                      <select
                        value={invoiceCompany}
                        onChange={(e) => setInvoiceCompany(e.target.value)}
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-gray-900 dark:text-white border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500 font-medium"
                      >
                        <option value="SRQ ENGINEERS PARCEL AND HAUL PRIVATE LIMITED">SRQ ENGINEERS PARCEL (UCO Bank)</option>
                        <option value="ENGGPARCEL SERVICES LLP">ENGGPARCEL SERVICES (ICICI Bank)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                {existingInvoice ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDownloadInvoicePdf(existingInvoice.bookingId, existingInvoice.invoiceNumber)}
                      className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-blue-600 text-base font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:ml-3 sm:w-auto sm:text-sm transition-all"
                    >
                      Download PDF
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingInvoice}
                      onClick={handleDeleteInvoice}
                      className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-red-600 text-base font-bold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:ml-3 sm:w-auto sm:text-sm disabled:opacity-50 transition-all"
                    >
                      {isDeletingInvoice ? 'Deleting...' : 'Delete & Reset Invoice'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingInvoice}
                      onClick={() => setInvoiceModalOpen(false)}
                      className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-all"
                    >
                      Cancel
                    </button>
                  </>
                ) : generatedInvoices.length === 0 ? (
                  <>
                    <button
                      type="button"
                      disabled={isGeneratingInvoice || !senderGst}
                      onClick={async () => {
                        try {
                          setIsGeneratingInvoice(true);
                          const t = localStorage.getItem("adminToken") || localStorage.getItem("token");
                          const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/invoices/generate`, {
                            bookingIds: invoiceBookings,
                            senderGst,
                            company: invoiceCompany
                          }, {
                            headers: { Authorization: `Bearer ${t}` }
                          });
                          
                          toast.success(res.data.message);
                          setGeneratedInvoices(res.data.invoices);
                          // Clear selection if it was bulk
                          if (invoiceBookings.length > 1) {
                            setSelectedIds([]);
                          }
                        } catch (err) {
                          toast.error(err.response?.data?.message || "Failed to generate invoices");
                          console.error(err);
                        } finally {
                          setIsGeneratingInvoice(false);
                        }
                      }}
                      className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-blue-600 text-base font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:ml-3 sm:w-auto sm:text-sm disabled:opacity-50 transition-all"
                    >
                      {isGeneratingInvoice ? 'Generating...' : `Generate ${invoiceBookings.length} Invoice(s)`}
                    </button>
                    <button
                      type="button"
                      disabled={isGeneratingInvoice}
                      onClick={() => setInvoiceModalOpen(false)}
                      className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2.5 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm transition-all"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setInvoiceModalOpen(false)}
                    className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-6 py-2.5 bg-gray-600 text-base font-bold text-white hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 sm:ml-3 sm:w-auto sm:text-sm transition-all"
                  >
                    Close
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Bookings
