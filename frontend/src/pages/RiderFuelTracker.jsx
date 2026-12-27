import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuth } from "../contexts/AuthContext";
import { socket } from "../utils/socket";
import {
  Fuel,
  Bike,
  Car,
  Plus,
  CheckCircle,
  XCircle,
  Clock,
  Trash2,
  RefreshCw,
  Calendar,
  Camera,
  Eye,
  X,
  IndianRupee,
  Gauge,
  CheckCheck,
  Edit2,
  ArrowRight,
  Navigation,
  AlertCircle,
} from "lucide-react";

const getCurrentYm = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmtInr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

const RiderFuelTracker = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin =
    user &&
    (!user.role ||
      ["admin", "main_admin", "office_admin"].includes(String(user.role).toLowerCase()));

  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState("month"); // "month" | "custom"
  const [selectedMonth, setSelectedMonth] = useState(getCurrentYm());
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedRiderFilter, setSelectedRiderFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Data states
  const [myData, setMyData] = useState(null);
  const [adminData, setAdminData] = useState({ kpis: {}, riders: [], logs: [] });
  const [selectedIds, setSelectedIds] = useState([]);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  // Entry Form state (shared by rider self-submit and admin on-behalf entry)
  const [entryMode, setEntryMode] = useState("odometer"); // "odometer" (Start->End) | "manual" (Direct e.g. 3 km)
  const [formRiderId, setFormRiderId] = useState("");
  const [formDate, setFormDate] = useState(getTodayStr());
  const [startKm, setStartKm] = useState("");
  const [endKm, setEndKm] = useState("");
  const [manualKm, setManualKm] = useState("");
  const [overrideRate, setOverrideRate] = useState("");
  const [bookingIds, setBookingIds] = useState("");
  const [routeOrNotes, setRouteOrNotes] = useState("");
  const [odometerPhoto, setOdometerPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Inline complete-shift map: { [logId]: endKmString }
  const [completeEndInputs, setCompleteEndInputs] = useState({});
  const [completingId, setCompletingId] = useState(null);

  // Admin inline edit modal for adjusting KM
  const [editingLog, setEditingLog] = useState(null);
  const [editStartKm, setEditStartKm] = useState("");
  const [editEndKm, setEditEndKm] = useState("");
  const [editManualKm, setEditManualKm] = useState("");
  const [editRate, setEditRate] = useState("");

  const authHeaders = () => {
    const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
    return { Authorization: `Bearer ${token}` };
  };

  const queryParams = useMemo(() => {
    if (filterMode === "custom" && startDate && endDate) {
      return { startDate, endDate };
    }
    return { month: selectedMonth };
  }, [filterMode, selectedMonth, startDate, endDate]);

  const fetchData = async () => {
    try {
      setLoading(true);
      if (isAdmin) {
        const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/rider-fuel/admin/summary`, {
          headers: authHeaders(),
          params: {
            ...queryParams,
            riderId: selectedRiderFilter,
            status: statusFilter,
          },
        });
        if (res.data?.success) {
          setAdminData(res.data);
          setSelectedIds([]);
          // Pre-select first rider if none selected
          if (!formRiderId && res.data.riders?.length > 0) {
            const first = res.data.riders[0];
            setFormRiderId(first.riderId);
          }
        }
      } else {
        const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/rider-fuel/my`, {
          headers: authHeaders(),
          params: queryParams,
        });
        if (res.data?.success) {
          setMyData(res.data);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load Rider Fuel Tracker");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [isAdmin, selectedMonth, filterMode, startDate, endDate, selectedRiderFilter, statusFilter]);

  useEffect(() => {
    const onFuelEvent = () => fetchData();
    socket.on("new_rider_fuel_log", onFuelEvent);
    socket.on("rider_fuel_updated", onFuelEvent);
    return () => {
      socket.off("new_rider_fuel_log", onFuelEvent);
      socket.off("rider_fuel_updated", onFuelEvent);
    };
  }, [isAdmin, selectedMonth, selectedRiderFilter, statusFilter]);

  const activeRiderProfile = useMemo(() => {
    if (!isAdmin) return myData?.profile || null;
    return adminData.riders?.find((r) => r.riderId === formRiderId) || null;
  }, [isAdmin, myData, adminData.riders, formRiderId]);

  const effectiveFormRate = useMemo(() => {
    if (isAdmin && overrideRate !== "") return Math.max(0, Number(overrideRate) || 0);
    return Number(activeRiderProfile?.fuelRatePerKm) || 0;
  }, [isAdmin, overrideRate, activeRiderProfile]);

  const liveCalc = useMemo(() => {
    if (entryMode === "manual") {
      const m = Number(manualKm);
      if (manualKm === "" || isNaN(m) || m <= 0) {
        return { mode: "idle", valid: false, distanceKm: 0, fuelAmount: 0 };
      }
      const distanceKm = Math.round(m * 100) / 100;
      const fuelAmount = Math.round(distanceKm * effectiveFormRate * 100) / 100;
      return { mode: "complete", valid: true, distanceKm, fuelAmount };
    }
    const s = Number(startKm);
    const hasStart = startKm !== "" && !isNaN(s) && s >= 0;
    const hasEnd = endKm !== "";
    const e = Number(endKm);
    if (!hasStart) {
      return { mode: "idle", valid: false, distanceKm: 0, fuelAmount: 0 };
    }
    if (!hasEnd) {
      return { mode: "start_only", valid: true, distanceKm: 0, fuelAmount: 0 };
    }
    if (isNaN(e) || e <= s) {
      return { mode: "invalid_end", valid: false, distanceKm: 0, fuelAmount: 0 };
    }
    const distanceKm = Math.round((e - s) * 100) / 100;
    const fuelAmount = Math.round(distanceKm * effectiveFormRate * 100) / 100;
    return { mode: "complete", valid: true, distanceKm, fuelAmount };
  }, [entryMode, manualKm, startKm, endKm, effectiveFormRate]);

  const handleSelectFormRider = (rId) => {
    setFormRiderId(rId);
    setOverrideRate("");
    setStartKm("");
    setEndKm("");
  };

  const handleSubmitLog = async (e) => {
    e.preventDefault();
    if (isAdmin && !formRiderId) {
      return toast.error("Please select a rider / staff");
    }
    if (effectiveFormRate <= 0) {
      return toast.error("Fuel ₹/km rate is not configured. Set it in User Management or enter a Rate (₹/km) above.");
    }

    const fd = new FormData();
    if (isAdmin && formRiderId) fd.append("riderId", formRiderId);
    if (isAdmin && overrideRate !== "") fd.append("ratePerKm", overrideRate);
    fd.append("date", formDate);
    fd.append("entryMode", entryMode);
    fd.append("bookingIds", bookingIds);
    fd.append("routeOrNotes", routeOrNotes);
    if (odometerPhoto) fd.append("odometerPhoto", odometerPhoto);

    let endVal = null;
    let hasEnd = false;

    if (entryMode === "manual") {
      const mVal = Number(manualKm);
      if (manualKm === "" || isNaN(mVal) || mVal <= 0) {
        return toast.error("Please enter a valid KM distance greater than 0 (e.g. 3)");
      }
      fd.append("manualKm", String(mVal));
    } else {
      const s = Number(startKm);
      hasEnd = String(endKm).trim() !== "";
      endVal = hasEnd ? Number(endKm) : null;
      if (startKm === "" || isNaN(s) || s < 0) {
        return toast.error("Please enter a valid Start KM (e.g. 19520)");
      }
      if (hasEnd && (isNaN(endVal) || endVal <= s)) {
        return toast.error("End KM must be greater than Start KM");
      }
      fd.append("startKm", String(s));
      if (hasEnd) fd.append("endKm", String(endVal));
    }

    try {
      setSubmitting(true);
      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/rider-fuel`, fd, {
        headers: { ...authHeaders(), "Content-Type": "multipart/form-data" },
      });
      if (res.data?.success) {
        toast.success(res.data.message);
        if (entryMode === "manual") {
          setManualKm("");
        } else {
          if (hasEnd) setStartKm(String(endVal));
          setEndKm("");
        }
        setBookingIds("");
        setRouteOrNotes("");
        setOdometerPhoto(null);
        setOverrideRate("");
        fetchData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save KM log");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteShift = async (log) => {
    const rawEnd = completeEndInputs[log._id];
    const eVal = Number(rawEnd);
    if (!rawEnd || isNaN(eVal) || eVal <= Number(log.startKm)) {
      return toast.error(`End KM must be greater than Start KM (${log.startKm})`);
    }
    try {
      setCompletingId(log._id);
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/rider-fuel/${log._id}/complete`,
        { endKm: eVal },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message);
        setCompleteEndInputs((p) => {
          const copy = { ...p };
          delete copy[log._id];
          return copy;
        });
        fetchData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to complete KM shift");
    } finally {
      setCompletingId(null);
    }
  };

  const handleReviewLog = async (logId, action) => {
    let rejectionReason = "";
    if (action === "reject") {
      const reason = window.prompt("Enter reason for rejection (optional):", "Incorrect odometer reading");
      if (reason === null) return;
      rejectionReason = reason;
    }
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/rider-fuel/${logId}/review`,
        { action, rejectionReason },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(`Log ${action === "approve" ? "approved" : "rejected"}`);
        fetchData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Action failed");
    }
  };

  const handleSaveEditedLog = async (e) => {
    e.preventDefault();
    if (!editingLog) return;
    const isManual = editingLog.entryMode === "manual" || editingLog.startKm === null;
    try {
      const payload = isManual
        ? {
            action: "approve",
            distanceKm: Number(editManualKm),
            ratePerKm: Number(editRate),
          }
        : {
            action: "approve",
            startKm: Number(editStartKm),
            endKm: Number(editEndKm),
            ratePerKm: Number(editRate),
          };
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/rider-fuel/${editingLog._id}/review`,
        payload,
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success("KM entry updated & approved");
        setEditingLog(null);
        fetchData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update KM entry");
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/rider-fuel/bulk-approve`,
        { ids: selectedIds },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message);
        setSelectedIds([]);
        fetchData();
      }
    } catch {
      toast.error("Failed to bulk approve");
    }
  };

  const handleDeleteLog = async (id) => {
    if (!window.confirm("Delete this KM log entry?")) return;
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/rider-fuel/${id}`, {
        headers: authHeaders(),
      });
      toast.success("KM log deleted");
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete");
    }
  };

  const logsList = isAdmin ? adminData.logs || [] : myData?.logs || [];
  const activeShiftsList = isAdmin ? adminData.activeShifts || [] : myData?.activeShifts || [];
  const pendingLogsInView = logsList.filter((l) => l.status === "pending");
  const visibleSummaryRiders = (adminData.riders || []).filter(
    (r) => r.role === "rider" || r.fuelRatePerKm > 0 || r.logsCount > 0
  );

  const vehicleBadge = (vType, rate) => {
    if (!vType && !rate) {
      return <span className="text-[11px] font-semibold text-amber-600">Rate not set</span>;
    }
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
          vType === "four_wheeler"
            ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800"
            : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800"
        }`}
      >
        {vType === "four_wheeler" ? <Car className="w-3 h-3" /> : <Bike className="w-3 h-3" />}
        {vType === "four_wheeler" ? "4W" : "2W"} · ₹{Number(rate) || 0}/km
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-gradient-to-br from-teal-600 to-emerald-700 rounded-xl text-white shadow-sm">
              <Fuel className="w-6 h-6" />
            </div>
            {isAdmin ? "Rider Fuel & KM Incentive Tracker" : "My Daily KM & Fuel Allowance"}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {isAdmin
              ? "Track daily Start/End odometer readings, verify KM differences, and auto-sync approved fuel payout into Payroll & Salary"
              : "Enter your Start KM and End KM daily — system auto-calculates distance & your per-km fuel incentive for salary day"}
          </p>
        </div>

        {/* Date Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => setFilterMode("month")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                filterMode === "month"
                  ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                  : "text-gray-500"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("custom")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                filterMode === "custom"
                  ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs"
                  : "text-gray-500"
              }`}
            >
              Custom Range
            </button>
          </div>

          {filterMode === "month" ? (
            <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl">
              <Calendar className="w-4 h-4 text-teal-600" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="text-sm font-bold bg-transparent outline-none dark:text-white"
              />
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-2.5 py-1 rounded-xl">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="text-xs font-bold bg-transparent outline-none dark:text-white"
              />
              <span className="text-xs text-gray-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="text-xs font-bold bg-transparent outline-none dark:text-white"
              />
            </div>
          )}

          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {isAdmin ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-gray-100 dark:border-white/10 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-400">Approved Distance</div>
            <div className="text-2xl font-black text-gray-900 dark:text-white mt-1">
              {(adminData.kpis?.totalApprovedKm || 0).toLocaleString("en-IN")} km
            </div>
            <div className="text-xs text-emerald-600 font-semibold mt-1">
              {adminData.kpis?.approvedCount || 0} verified entries
            </div>
          </div>

          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-emerald-200 dark:border-emerald-900/40 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">Approved Fuel Incentive</div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
              {fmtInr(adminData.kpis?.totalApprovedAmount)}
            </div>
            <div className="text-xs text-gray-500 mt-1">Auto-fetched into Release Salary</div>
          </div>

          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-amber-200 dark:border-amber-900/40 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-600">Pending Approval</div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
              {(adminData.kpis?.totalPendingKm || 0).toLocaleString("en-IN")} km
            </div>
            <div className="text-xs text-amber-700 font-semibold mt-1">
              {adminData.kpis?.pendingCount || 0} entries · {fmtInr(adminData.kpis?.totalPendingAmount)}
            </div>
          </div>

          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-gray-100 dark:border-white/10 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-400">Configured Fleet</div>
            <div className="text-2xl font-black text-gray-900 dark:text-white mt-1">
              {adminData.riders?.length || 0} Riders
            </div>
            <button
              type="button"
              onClick={() => navigate("/user-management")}
              className="text-xs text-teal-600 font-bold hover:underline mt-1"
            >
              Manage Vehicle &amp; ₹/km Rates →
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-gradient-to-br from-teal-600 to-emerald-700 text-white p-5 rounded-2xl shadow-md">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-100">Your Vehicle &amp; Rate</div>
            <div className="text-2xl font-black mt-1 flex items-center gap-2">
              {myData?.profile?.vehicleType === "four_wheeler" ? (
                <>
                  <Car className="w-6 h-6" /> Four-Wheeler
                </>
              ) : myData?.profile?.vehicleType === "two_wheeler" ? (
                <>
                  <Bike className="w-6 h-6" /> Two-Wheeler
                </>
              ) : (
                "Not Assigned"
              )}
            </div>
            <div className="text-sm font-bold text-teal-50 mt-1">
              Fuel Allowance: ₹{myData?.profile?.fuelRatePerKm || 0} / km
            </div>
          </div>

          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-emerald-200 dark:border-emerald-900/40 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">Approved This Period</div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
              {fmtInr(myData?.summary?.approvedAmount)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {myData?.summary?.approvedKm || 0} km approved for salary
            </div>
          </div>

          <div className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-amber-200 dark:border-amber-900/40 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-600">Pending Verification</div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
              {fmtInr(myData?.summary?.pendingAmount)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {myData?.summary?.pendingKm || 0} km awaiting Admin approval
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Log KM Form + Admin Rider Summary / Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Enter Daily KM Form */}
        <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl border border-gray-200 dark:border-white/10 p-5 shadow-xs h-fit space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-3">
            <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Gauge className="w-5 h-5 text-teal-600" />
              {isAdmin ? "Log / Add Rider KM" : "Submit Daily KM Reading"}
            </h2>
            {activeRiderProfile && vehicleBadge(activeRiderProfile.vehicleType, effectiveFormRate)}
          </div>

          {effectiveFormRate <= 0 && activeRiderProfile && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                No per-km fuel rate is set for <strong>{activeRiderProfile.name}</strong>.{" "}
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => navigate("/user-management")}
                    className="underline font-bold"
                  >
                    Set it in User Management
                  </button>
                ) : (
                  "Ask your Admin to set your 2W/4W ₹/km rate in User Management."
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitLog} className="space-y-3.5">
            {/* Entry Mode Switcher: Odometer (Start->End) vs Direct Manual KM (e.g. 3km) */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setEntryMode("odometer")}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                  entryMode === "odometer"
                    ? "bg-white dark:bg-gray-700 text-teal-700 dark:text-teal-300 shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Start → End KM
              </button>
              <button
                type="button"
                onClick={() => setEntryMode("manual")}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                  entryMode === "manual"
                    ? "bg-white dark:bg-gray-700 text-teal-700 dark:text-teal-300 shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Manual KM (e.g. 3 km)
              </button>
            </div>

            {isAdmin && (
              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                  Select Rider / Staff *
                </label>
                <select
                  value={formRiderId}
                  onChange={(e) => handleSelectFormRider(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-semibold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                  required
                >
                  <option value="">Select Rider...</option>
                  {(adminData.riders || []).map((r) => (
                    <option key={r.riderId} value={r.riderId}>
                      {r.name} ({r.vehicleType === "four_wheeler" ? "4W" : r.vehicleType === "two_wheeler" ? "2W" : "No Vehicle"} · ₹{r.fuelRatePerKm}/km)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                  Trip Date *
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-semibold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
              {isAdmin ? (
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                    Rate (₹/km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={overrideRate !== "" ? overrideRate : activeRiderProfile?.fuelRatePerKm ?? ""}
                    onChange={(e) => setOverrideRate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                    placeholder="3 or 10"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                    Your Rate
                  </label>
                  <div className="px-3 py-2 bg-gray-100 dark:bg-gray-800 rounded-xl text-sm font-bold text-teal-700 dark:text-teal-300">
                    ₹{effectiveFormRate} / km
                  </div>
                </div>
              )}
            </div>

            {entryMode === "manual" ? (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                    Manual Distance Covered (KM) *
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={manualKm}
                      onChange={(e) => setManualKm(e.target.value)}
                      className="w-full px-3 pr-12 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-extrabold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                      placeholder="e.g. 3 or 5.5"
                      required
                    />
                    <span className="absolute right-3 text-xs font-bold text-gray-400">km</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[2, 3, 5, 8, 10, 15, 20].map((kmPreset) => (
                    <button
                      key={kmPreset}
                      type="button"
                      onClick={() => setManualKm(String(kmPreset))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                        Number(manualKm) === kmPreset
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-teal-50"
                      }`}
                    >
                      {kmPreset} km
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                    Start KM *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={startKm}
                    onChange={(e) => setStartKm(e.target.value)}
                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-extrabold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                    placeholder="e.g. 19520"
                    required
                  />
                  {activeRiderProfile?.lastEndKm !== null && activeRiderProfile?.lastEndKm !== undefined && (
                    <p className="text-[10px] text-gray-400 mt-0.5">Last End KM: {activeRiderProfile.lastEndKm}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                    End KM <span className="text-[10px] font-normal text-gray-400">(Optional at Start)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={endKm}
                    onChange={(e) => setEndKm(e.target.value)}
                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-extrabold dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                    placeholder="e.g. 19900"
                  />
                </div>
              </div>
            )}

            {/* Live Difference & Incentive Box */}
            <div
              className={`rounded-xl p-3.5 border transition-all ${
                liveCalc.mode === "complete"
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                  : liveCalc.mode === "start_only"
                    ? "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800"
                    : liveCalc.mode === "invalid_end"
                      ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800"
                      : "bg-gray-50 dark:bg-gray-800/60 border-gray-200 dark:border-gray-700"
              }`}
            >
              {liveCalc.mode === "start_only" ? (
                <div className="text-xs font-bold text-blue-800 dark:text-blue-200">
                  Start Work Mode: Records <strong>Start KM {startKm}</strong> now. Enter <strong>End KM</strong> when work ends to calculate distance.
                </div>
              ) : liveCalc.mode === "invalid_end" ? (
                <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                  End KM must be greater than Start KM ({startKm}).
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs font-bold text-gray-600 dark:text-gray-300">
                    <span>Auto Distance (End − Start):</span>
                    <span className="text-sm font-black text-gray-900 dark:text-white">
                      {liveCalc.distanceKm} km
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300 mt-1.5 pt-1.5 border-t border-emerald-200/60 dark:border-emerald-800/50">
                    <span>Calculated Fuel Incentive:</span>
                    <span className="text-base font-black">
                      ₹{liveCalc.fuelAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                Route / Bookings Covered (Optional)
              </label>
              <input
                type="text"
                value={routeOrNotes}
                onChange={(e) => setRouteOrNotes(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-medium dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                placeholder="e.g. ISM -> Bank More -> Hirapur (EP05720)"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 uppercase mb-1">
                Odometer Photo Proof (Optional)
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300">
                <Camera className="w-4 h-4 text-teal-600" />
                <span className="truncate">{odometerPhoto ? odometerPhoto.name : "Upload Meter Photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setOdometerPhoto(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting || !liveCalc.valid || effectiveFormRate <= 0}
              className={`w-full py-3 text-white rounded-xl font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50 ${
                liveCalc.mode === "start_only"
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-teal-600 hover:bg-teal-700"
              }`}
            >
              <Plus className="w-4 h-4" />
              {submitting
                ? "Saving..."
                : liveCalc.mode === "start_only"
                  ? `Start Work at ${startKm} km (Add End KM Later)`
                  : isAdmin
                    ? `Log & Auto-Approve${liveCalc.distanceKm ? ` (${liveCalc.distanceKm} km)` : ""}`
                    : `Submit KM for Approval${liveCalc.distanceKm ? ` (${liveCalc.distanceKm} km)` : ""}`}
            </button>
          </form>
        </div>

        {/* Right: Open Shifts + Admin Rider Totals & Logs Table */}
        <div className="lg:col-span-2 space-y-6">
          {/* Open / In-Progress Shifts (Started at Start KM, waiting End KM) */}
          {activeShiftsList.length > 0 && (
            <div className="bg-gradient-to-br from-blue-50 to-indigo-50/70 dark:from-blue-950/30 dark:to-indigo-950/20 rounded-2xl border border-blue-200 dark:border-blue-800/60 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-blue-950 dark:text-blue-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600" />
                  Work In Progress — Enter End KM ({activeShiftsList.length})
                </h2>
                <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                  Type End KM (e.g. 19900) to auto-calculate distance &amp; fuel payout
                </span>
              </div>
              <div className="space-y-2.5">
                {activeShiftsList.map((shift) => {
                  const valStr = completeEndInputs[shift._id] ?? "";
                  const valNum = Number(valStr);
                  const calcDist = valStr !== "" && !isNaN(valNum) && valNum > shift.startKm ? Math.round((valNum - shift.startKm) * 100) / 100 : 0;
                  const calcPay = Math.round(calcDist * (shift.ratePerKm || 0) * 100) / 100;
                  return (
                    <div
                      key={shift._id}
                      className="bg-white dark:bg-[#1A1A1A] p-3.5 rounded-xl border border-blue-200/80 dark:border-blue-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-gray-900 dark:text-white">{shift.riderName}</span>
                          {vehicleBadge(shift.vehicleType, shift.ratePerKm)}
                          <span className="text-[11px] text-gray-500">
                            {new Date(shift.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                          </span>
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-300 mt-1 font-mono">
                          Start KM: <strong className="text-blue-700 dark:text-blue-300">{shift.startKm}</strong>
                          {shift.routeOrNotes && <span className="font-sans text-gray-400 ml-2">&bull; {shift.routeOrNotes}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="number"
                          step="0.1"
                          placeholder={`End > ${shift.startKm}`}
                          value={valStr}
                          onChange={(e) => setCompleteEndInputs((p) => ({ ...p, [shift._id]: e.target.value }))}
                          className="w-32 px-3 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-xl text-xs font-extrabold dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        {calcDist > 0 && (
                          <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {calcDist} km = {fmtInr(calcPay)}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={completingId === shift._id || calcDist <= 0}
                          onClick={() => handleCompleteShift(shift)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap"
                        >
                          {completingId === shift._id ? "Saving..." : isAdmin ? "Complete & Approve" : "Complete & Submit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLog(shift._id)}
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Delete Started Ride"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Admin Rider-by-Rider Summary */}
          {isAdmin && (
            <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl border border-gray-200 dark:border-white/10 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Rider-Wise KM &amp; Fuel Incentive Summary
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/payroll")}
                  className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1"
                >
                  <IndianRupee className="w-3.5 h-3.5" /> Go to Payroll &amp; Salary →
                </button>
              </div>

              {visibleSummaryRiders.length === 0 ? (
                <p className="text-xs text-gray-500 py-4 text-center">
                  No riders configured yet. Set role to Rider and assign Vehicle &amp; ₹/km in User Management, or log KM for any staff member on the left.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visibleSummaryRiders.map((r) => (
                    <div
                      key={r.riderId}
                      onClick={() => setSelectedRiderFilter(selectedRiderFilter === r.riderId ? "all" : r.riderId)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                        selectedRiderFilter === r.riderId
                          ? "border-teal-500 bg-teal-50/50 dark:bg-teal-950/20 ring-1 ring-teal-500/30"
                          : "border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/[0.02]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-gray-900 dark:text-white truncate">{r.name}</div>
                        {vehicleBadge(r.vehicleType, r.fuelRatePerKm)}
                      </div>
                      <div className="flex items-center justify-between mt-2.5 text-xs">
                        <div>
                          <span className="text-gray-500">Approved: </span>
                          <strong className="text-gray-900 dark:text-white">{r.approvedKm} km</strong>
                          <span className="ml-1.5 font-extrabold text-emerald-600">{fmtInr(r.approvedAmount)}</span>
                        </div>
                        {r.pendingKm > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            +{r.pendingKm} km pending
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* KM Logs Table */}
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl border border-gray-200 dark:border-white/10 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-gray-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Navigation className="w-4 h-4 text-teal-600" />
                <h2 className="text-sm font-bold text-gray-900 dark:text-white">
                  Odometer &amp; KM Logs ({logsList.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkApprove}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Approve Selected ({selectedIds.length})
                  </button>
                )}

                {isAdmin && (
                  <>
                    <select
                      value={selectedRiderFilter}
                      onChange={(e) => setSelectedRiderFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-semibold dark:text-white"
                    >
                      <option value="all">All Riders</option>
                      {(adminData.riders || []).map((r) => (
                        <option key={r.riderId} value={r.riderId}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-semibold dark:text-white"
                    >
                      <option value="all">All Status</option>
                      <option value="started">In Progress (Started)</option>
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </>
                )}
              </div>
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-gray-500">Loading KM logs...</div>
            ) : logsList.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-500">
                No KM entries found for this period.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-100 dark:divide-white/10 text-xs">
                  <thead className="bg-gray-50 dark:bg-white/[0.02] text-gray-500 uppercase font-bold text-[10px]">
                    <tr>
                      {isAdmin && (
                        <th className="px-3 py-3 text-left w-8">
                          <input
                            type="checkbox"
                            checked={
                              pendingLogsInView.length > 0 &&
                              pendingLogsInView.every((l) => selectedIds.includes(l._id))
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds(pendingLogsInView.map((l) => l._id));
                              } else {
                                setSelectedIds([]);
                              }
                            }}
                          />
                        </th>
                      )}
                      <th className="px-4 py-3 text-left">Date</th>
                      {isAdmin && <th className="px-4 py-3 text-left">Rider</th>}
                      <th className="px-4 py-3 text-left">Start → End KM</th>
                      <th className="px-4 py-3 text-right">Distance</th>
                      <th className="px-4 py-3 text-right">Fuel Pay</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                    {logsList.map((log) => (
                      <tr key={log._id} className="hover:bg-gray-50/60 dark:hover:bg-white/[0.02]">
                        {isAdmin && (
                          <td className="px-3 py-3">
                            {log.status === "pending" && (
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(log._id)}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedIds((p) => [...p, log._id]);
                                  else setSelectedIds((p) => p.filter((x) => x !== log._id));
                                }}
                              />
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-gray-800 dark:text-gray-200">
                          {new Date(log.date).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                          {log.routeOrNotes && (
                            <div className="text-[10px] text-gray-400 truncate max-w-[160px]" title={log.routeOrNotes}>
                              {log.routeOrNotes}
                            </div>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-bold text-gray-900 dark:text-white">{log.riderName}</div>
                            <div className="mt-0.5">{vehicleBadge(log.vehicleType, log.ratePerKm)}</div>
                          </td>
                        )}
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-gray-700 dark:text-gray-300">
                          {log.entryMode === "manual" || log.startKm === null ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 font-sans text-[10px] font-bold border border-teal-200 dark:border-teal-800">
                              Manual ({log.distanceKm} km)
                            </span>
                          ) : (
                            <>
                              <span>{log.startKm}</span>
                              <ArrowRight className="w-3 h-3 inline mx-1 text-gray-400" />
                              <span>{log.endKm !== null && log.endKm !== undefined ? log.endKm : <em className="text-blue-600 not-italic font-sans">Started...</em>}</span>
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right font-bold text-gray-900 dark:text-white">
                          {log.status === "started" ? "—" : `${log.distanceKm} km`}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right font-extrabold text-emerald-700 dark:text-emerald-400">
                          {log.status === "started" ? "—" : fmtInr(log.fuelAmount)}
                          <div className="text-[10px] font-medium text-gray-400">@ ₹{log.ratePerKm}/km</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {log.status === "approved" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle className="w-3 h-3" /> Approved
                            </span>
                          ) : log.status === "started" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              <Clock className="w-3 h-3" /> Started (End KM Due)
                            </span>
                          ) : log.status === "rejected" ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <XCircle className="w-3 h-3" /> Rejected
                              </span>
                              {log.rejectionReason && (
                                <div className="text-[10px] text-rose-500 mt-0.5">{log.rejectionReason}</div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock className="w-3 h-3" /> Pending
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-1">
                            {log.odometerPhoto && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto(
                                    log.odometerPhoto.startsWith("http")
                                      ? log.odometerPhoto
                                      : `${import.meta.env.VITE_API_URL}${log.odometerPhoto}`
                                  )
                                }
                                className="p-1 text-gray-500 hover:text-blue-600 rounded"
                                title="View Meter Photo"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && log.status !== "approved" && log.status !== "started" && (
                              <button
                                type="button"
                                onClick={() => handleReviewLog(log._id, "approve")}
                                className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                                title="Approve"
                              >
                                <CheckCircle className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && log.status === "pending" && (
                              <button
                                type="button"
                                onClick={() => handleReviewLog(log._id, "reject")}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                title="Reject"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLog(log);
                                  setEditStartKm(log.startKm !== null && log.startKm !== undefined ? String(log.startKm) : "");
                                  setEditEndKm(log.endKm !== null && log.endKm !== undefined ? String(log.endKm) : "");
                                  setEditManualKm(String(log.distanceKm || ""));
                                  setEditRate(String(log.ratePerKm));
                                }}
                                className="p-1 text-gray-500 hover:text-teal-600 rounded"
                                title={log.status === "started" ? "Enter End KM & Approve" : "Edit KM / Rate"}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {(isAdmin || log.status === "pending" || log.status === "started") && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLog(log._id)}
                                className="p-1 text-gray-400 hover:text-rose-600 rounded"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit KM Modal (Admin) */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#1A1A1A] rounded-2xl max-w-md w-full p-5 space-y-4 border border-gray-200 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Adjust KM Log &bull; {editingLog.riderName}
              </h3>
              <button type="button" onClick={() => setEditingLog(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedLog} className="space-y-3">
              {(editingLog.entryMode === "manual" || editingLog.startKm === null) ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Distance (KM)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={editManualKm}
                      onChange={(e) => setEditManualKm(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-bold dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Rate (₹/km)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={editRate}
                      onChange={(e) => setEditRate(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-bold dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Start KM</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editStartKm}
                      onChange={(e) => setEditStartKm(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-bold dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">End KM</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editEndKm}
                      onChange={(e) => setEditEndKm(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-bold dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Rate (₹/km)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={editRate}
                      onChange={(e) => setEditRate(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-bold dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      required
                    />
                  </div>
                </div>
              )}
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {(editingLog.entryMode === "manual" || editingLog.startKm === null) ? (
                  <>
                    Distance: {Math.max(0, Math.round((Number(editManualKm) || 0) * 100) / 100)} km
                    {" · "}
                    New Fuel Pay: {fmtInr(Math.max(0, (Number(editManualKm) || 0) * (Number(editRate) || 0)))}
                  </>
                ) : (
                  <>
                    New Distance: {Math.max(0, Math.round(((Number(editEndKm) || 0) - (Number(editStartKm) || 0)) * 100) / 100)} km
                    {" · "}
                    New Fuel Pay: {fmtInr(Math.max(0, ((Number(editEndKm) || 0) - (Number(editStartKm) || 0)) * (Number(editRate) || 0)))}
                  </>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 text-gray-700"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-bold bg-teal-600 text-white">
                  Save &amp; Approve
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Proof Lightbox */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div className="relative max-w-2xl w-full bg-white rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="absolute top-3 right-3 p-1.5 bg-black/60 text-white rounded-full"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={previewPhoto} alt="Odometer proof" className="w-full max-h-[80vh] object-contain" />
          </div>
        </div>
      )}
    </div>
  );
};

export default RiderFuelTracker;
