import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuth } from "../contexts/AuthContext";
import { socket } from "../utils/socket";
import {
  Receipt,
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Users,
  Zap,
  Fuel,
  Gift,
  Building2,
  Package,
  Plus,
  Trash2,
  CheckCircle,
  XCircle,
  Clock,
  Upload,
  RefreshCw,
  Calendar,
  Eye,
  X,
  FileText,
  Layers,
  Wallet,
  Percent,
  Lock,
} from "lucide-react";

const QUICK_CATEGORIES = [
  "Fuel & Conveyance",
  "Travel Allowances",
  "Electricity & Utilities",
  "Incentives",
  "Food & Refreshments",
  "Monthly Rent",
  "Salaries & Staff",
  "Packaging Material",
  "Marketing & Ads",
  "Equipment & Maintenance",
  "Other Expenses",
];

const STAFF_CLAIM_CATEGORIES = [
  "Fuel & Conveyance",
  "Travel Allowances",
  "Food & Refreshments",
  "Packaging Material",
  "Equipment & Maintenance",
  "Other Expenses",
];

const getCurrentYm = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const ExpenseTracker = () => {
  const { user } = useAuth();
  const isAdmin =
    user &&
    (!user.role ||
      ["admin", "main_admin", "office_admin"].includes(String(user.role).toLowerCase()));

  const [loading, setLoading] = useState(true);
  // CEO Authentication Gate for Admin Expense Tracker (persists across session until locked or tab closed)
  const [isCeoUnlocked, setIsCeoUnlocked] = useState(() => {
    return sessionStorage.getItem("ceo_expense_tracker_unlocked") === "true";
  });
  const [ceoPassword, setCeoPassword] = useState("");
  const [activeTab, setActiveTab] = useState(isAdmin ? "overview" : "my-claims");

  const [selectedMonth, setSelectedMonth] = useState(getCurrentYm());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [grossMarginPercent, setGrossMarginPercent] = useState(40);
  const [costMode, setCostMode] = useState("estimated"); // "estimated" (default 40% like SalesReport) | "logged"

  // Admin data states
  const [trackerData, setTrackerData] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [staffClaims, setStaffClaims] = useState([]);
  const [claimsFilter, setClaimsFilter] = useState("all");
  const [dailyFilterCat, setDailyFilterCat] = useState("all");

  // Drill-down Breakup Modal state
  const [breakupModal, setBreakupModal] = useState(null); // { type, title }
  const [expandedPerson, setExpandedPerson] = useState(null);

  // Admin Quick Daily Expense Form
  const [dailyForm, setDailyForm] = useState({
    date: getTodayStr(),
    category: "Fuel & Conveyance",
    title: "",
    amount: "",
    recipientType: "staff",
    staffId: "",
    paidTo: "",
    roomOrUnit: "",
    paymentMode: "UPI",
    paymentStatus: "Paid",
    notes: "",
  });
  const [dailyReceipt, setDailyReceipt] = useState(null);
  const [savingDaily, setSavingDaily] = useState(false);

  // Fixed Recurring Room/Rent Form
  const [fixedForm, setFixedForm] = useState({
    title: "",
    roomOrUnit: "",
    category: "Monthly Rent",
    monthlyAmount: "",
    dueDay: 5,
    landlordOrVendor: "",
    effectiveFromMonth: getCurrentYm(),
    notes: "",
  });
  const [savingFixed, setSavingFixed] = useState(false);

  // Staff Claim Form (available to staff & admin)
  const [myClaims, setMyClaims] = useState([]);
  const [claimForm, setClaimForm] = useState({
    date: getTodayStr(),
    category: "Fuel & Conveyance",
    title: "",
    amount: "",
    paymentMode: "Cash",
    notes: "",
  });
  const [claimReceipt, setClaimReceipt] = useState(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
    return { Authorization: `Bearer ${token}` };
  };

  const fetchAdminTracker = async (ym = selectedMonth, yr = selectedYear) => {
    if (!isAdmin || sessionStorage.getItem("ceo_expense_tracker_unlocked") !== "true") return;
    try {
      const [resTracker, resUsers, resClaims] = await Promise.all([
        axios.get(`${import.meta.env.VITE_API_URL}/api/expenses/tracker/monthly`, {
          headers: authHeaders(),
          params: { month: ym, year: yr },
        }),
        axios.get(`${import.meta.env.VITE_API_URL}/api/users`, {
          headers: authHeaders(),
        }),
        axios.get(`${import.meta.env.VITE_API_URL}/api/expenses/staff-claim/pending`, {
          headers: authHeaders(),
          params: { status: claimsFilter },
        }),
      ]);
      if (resTracker.data?.success) {
        setTrackerData(resTracker.data);
      }
      if (Array.isArray(resUsers.data)) {
        setStaffList(resUsers.data.filter((u) => u.isActive !== false));
      }
      if (resClaims.data?.success) {
        setStaffClaims(resClaims.data.claims || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load Expense Tracker");
    }
  };

  const fetchMyClaims = async () => {
    try {
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/expenses/staff-claim/my`, {
        headers: authHeaders(),
      });
      if (res.data?.success) {
        setMyClaims(res.data.claims || []);
      }
    } catch {
      // ignore if pure superadmin without user doc
    }
  };

  const loadAll = async (ym = selectedMonth, yr = selectedYear) => {
    setLoading(true);
    await Promise.all([fetchAdminTracker(ym, yr), fetchMyClaims()]);
    setLoading(false);
  };

  useEffect(() => {
    loadAll();
    const onClaimEvent = () => loadAll();
    socket.on("new_staff_expense_claim", onClaimEvent);
    socket.on("staff_expense_updated", onClaimEvent);
    return () => {
      socket.off("new_staff_expense_claim", onClaimEvent);
      socket.off("staff_expense_updated", onClaimEvent);
    };
  }, []);

  useEffect(() => {
    if (isAdmin && isCeoUnlocked) {
      fetchAdminTracker(selectedMonth, selectedYear);
    }
  }, [selectedMonth, selectedYear, claimsFilter, isCeoUnlocked]);

  const handleCeoUnlock = (e) => {
    e.preventDefault();
    if (ceoPassword === "only@CEO") {
      sessionStorage.setItem("ceo_expense_tracker_unlocked", "true");
      setIsCeoUnlocked(true);
    } else {
      toast.error("Invalid CEO password");
      setCeoPassword("");
    }
  };

  const handleMonthChange = (ym) => {
    setSelectedMonth(ym);
    if (ym && /^\d{4}-\d{2}$/.test(ym)) {
      setSelectedYear(Number(ym.split("-")[0]));
    }
  };

  const handleAddDailyExpense = async (e) => {
    e.preventDefault();
    if (!dailyForm.title || !dailyForm.amount) {
      toast.error("Please enter title and amount");
      return;
    }
    setSavingDaily(true);
    try {
      const fd = new FormData();
      fd.append("date", dailyForm.date);
      fd.append("category", dailyForm.category);
      fd.append("title", dailyForm.title);
      fd.append("amount", dailyForm.amount);
      fd.append("paymentMode", dailyForm.paymentMode);
      fd.append("paymentStatus", dailyForm.paymentStatus);
      fd.append("recipientType", dailyForm.recipientType);
      if (dailyForm.recipientType === "staff" && dailyForm.staffId) {
        fd.append("staffId", dailyForm.staffId);
        const sObj = staffList.find((u) => String(u._id) === String(dailyForm.staffId));
        if (sObj?.name) fd.append("staffName", sObj.name);
      } else if (dailyForm.recipientType === "admin") {
        fd.append("staffName", `Admin (${user?.name || user?.username || "Admin"})`);
      }
      if (dailyForm.paidTo) fd.append("paidTo", dailyForm.paidTo);
      if (dailyForm.roomOrUnit) fd.append("roomOrUnit", dailyForm.roomOrUnit);
      if (dailyForm.notes) fd.append("notes", dailyForm.notes);
      if (dailyReceipt) fd.append("receipt", dailyReceipt);

      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/expenses`, fd, {
        headers: { ...authHeaders(), "Content-Type": "multipart/form-data" },
      });
      if (res.data?.success) {
        toast.success("Daily expense recorded!");
        setDailyForm((prev) => ({
          ...prev,
          title: "",
          amount: "",
          paidTo: "",
          roomOrUnit: "",
          notes: "",
        }));
        setDailyReceipt(null);
        await fetchAdminTracker(selectedMonth, selectedYear);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to add expense");
    } finally {
      setSavingDaily(false);
    }
  };

  const handleDeleteExpense = async (id) => {
    if (!window.confirm("Delete this expense entry?")) return;
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/expenses/${id}`, {
        headers: authHeaders(),
      });
      toast.success("Expense removed");
      await fetchAdminTracker(selectedMonth, selectedYear);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete expense");
    }
  };

  const handleAddFixedExpense = async (e) => {
    e.preventDefault();
    if (!fixedForm.title || fixedForm.monthlyAmount === "") {
      toast.error("Title and monthly amount are required");
      return;
    }
    setSavingFixed(true);
    try {
      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/expenses/fixed`, fixedForm, {
        headers: authHeaders(),
      });
      if (res.data?.success) {
        toast.success("Fixed monthly cost added!");
        setFixedForm({
          title: "",
          roomOrUnit: "",
          category: "Monthly Rent",
          monthlyAmount: "",
          dueDay: 5,
          landlordOrVendor: "",
          effectiveFromMonth: selectedMonth,
          notes: "",
        });
        await fetchAdminTracker(selectedMonth, selectedYear);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save fixed expense");
    } finally {
      setSavingFixed(false);
    }
  };

  const handleToggleFixed = async (item) => {
    try {
      await axios.put(
        `${import.meta.env.VITE_API_URL}/api/expenses/fixed/${item._id}`,
        { isActive: !item.isActive },
        { headers: authHeaders() }
      );
      toast.success(item.isActive ? "Fixed cost paused" : "Fixed cost activated");
      await fetchAdminTracker(selectedMonth, selectedYear);
    } catch {
      toast.error("Failed to toggle fixed expense");
    }
  };

  const handleDeleteFixed = async (id) => {
    if (!window.confirm("Remove this fixed recurring item?")) return;
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/expenses/fixed/${id}`, {
        headers: authHeaders(),
      });
      toast.success("Fixed cost deleted");
      await fetchAdminTracker(selectedMonth, selectedYear);
    } catch {
      toast.error("Failed to delete fixed cost");
    }
  };

  const handleSubmitStaffClaim = async (e) => {
    e.preventDefault();
    if (!claimForm.title || !claimForm.amount) {
      toast.error("Title and amount are required");
      return;
    }
    if (!claimReceipt) {
      toast.error("Please attach a receipt / bill proof photo or PDF");
      return;
    }
    setSubmittingClaim(true);
    try {
      const fd = new FormData();
      fd.append("date", claimForm.date);
      fd.append("category", claimForm.category);
      fd.append("title", claimForm.title);
      fd.append("amount", claimForm.amount);
      fd.append("paymentMode", claimForm.paymentMode);
      fd.append("notes", claimForm.notes);
      fd.append("receipt", claimReceipt);

      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/expenses/staff-claim`, fd, {
        headers: { ...authHeaders(), "Content-Type": "multipart/form-data" },
      });
      if (res.data?.success) {
        toast.success(res.data.message || "Expense claim submitted!");
        setClaimForm((prev) => ({ ...prev, title: "", amount: "", notes: "" }));
        setClaimReceipt(null);
        await loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to submit claim");
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleReviewClaim = async (claimId, action, reimbursementStatus = "paid") => {
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/expenses/staff-claim/${claimId}/review`,
        { action, reimbursementStatus },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message);
        await fetchAdminTracker(selectedMonth, selectedYear);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to review claim");
    }
  };

  const summary = trackerData?.summary || {};
  const breakups = trackerData?.breakups || {};
  const monthlyTrend = trackerData?.monthlyTrend || [];
  const expensesList = trackerData?.expensesList || [];
  const fixedExpenses = trackerData?.fixedExpenses || [];

  const pendingClaimsCount = useMemo(
    () => staffClaims.filter((c) => c.approvalStatus === "pending").length,
    [staffClaims]
  );

  const fmtInr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
  const fmtDate = (d) =>
    d
      ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
      : "—";

  const rev = Number(summary.totalRevenue || 0);
  const pctOfRev = (val) => (rev > 0 ? `${((Number(val || 0) / rev) * 100).toFixed(1)}%` : "0%");

  const effectiveDirectCosts =
    costMode === "estimated"
      ? Math.max(0, rev - Math.round(rev * (grossMarginPercent / 100)))
      : Math.round(summary.directShipmentCosts || 0);
  const effectiveGrossProfit = rev - effectiveDirectCosts;
  const effectiveGrossMarginPct =
    rev > 0
      ? costMode === "estimated"
        ? grossMarginPercent
        : summary.grossMarginPercent || 0
      : 0;
  const operationalTotal =
    Math.round(summary.totalFixedCosts || 0) + Math.round(summary.totalVariableExpenses || 0);
  const effectiveTotalAllExpenses = effectiveDirectCosts + operationalTotal;
  const effectiveNetProfit = rev - effectiveTotalAllExpenses;
  const effectiveNetMarginPct =
    rev > 0 ? Number(((effectiveNetProfit / rev) * 100).toFixed(2)) : 0;

  const dilutionSegments = useMemo(() => {
    if (!rev || rev <= 0) return [];
    const segs = [
      {
        label: costMode === "estimated" ? `Direct COGS (${Math.max(0, 100 - grossMarginPercent)}%)` : "Direct Shipment",
        val: effectiveDirectCosts,
        color: "bg-slate-600",
      },
      { label: "Salaries", val: summary.salariesTotal || 0, color: "bg-indigo-500" },
      { label: "Room Rent", val: summary.rentTotal || 0, color: "bg-amber-500" },
      { label: "Electricity", val: summary.electricityTotal || 0, color: "bg-yellow-500" },
      { label: "Fuel & Travel", val: summary.fuelAndTravelTotal || 0, color: "bg-orange-500" },
      { label: "Incentives", val: summary.incentivesTotal || 0, color: "bg-purple-500" },
      { label: "Other", val: summary.otherExpensesTotal || 0, color: "bg-rose-400" },
      { label: "Net Profit", val: Math.max(0, effectiveNetProfit), color: "bg-emerald-500" },
    ].filter((s) => s.val > 0);
    const denom = Math.max(rev, segs.reduce((a, b) => a + b.val, 0));
    return segs.map((s) => ({ ...s, widthPct: Math.max(2, Math.round((s.val / denom) * 1000) / 10) }));
  }, [summary, rev, costMode, grossMarginPercent, effectiveDirectCosts, effectiveNetProfit]);

  const filteredDailyList = useMemo(() => {
    if (dailyFilterCat === "all") return expensesList;
    return expensesList.filter((e) => e.category === dailyFilterCat);
  }, [expensesList, dailyFilterCat]);

  // CEO Password Lock Screen (Admin Expense Tracker view only; staff claims remain accessible to staff)
  if (isAdmin && !isCeoUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[65vh] p-4">
        <div className="bg-white dark:bg-[#1A1A1A] p-8 rounded-2xl shadow-xl w-full max-w-md border border-gray-100 dark:border-white/10">
          <div className="flex justify-center mb-6">
            <div className="bg-emerald-100 dark:bg-emerald-950/50 p-4 rounded-2xl">
              <Lock className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
          <h2 className="text-2xl font-black text-center text-gray-900 dark:text-white mb-2">
            Restricted Access
          </h2>
          <p className="text-center text-gray-500 text-sm mb-6">
            Enter the CEO access key to view Revenue Dilution, Salaries, Monthly Rents, Daily Expenses &amp; Net Margin.
          </p>

          <form onSubmit={handleCeoUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-1.5">
                CEO Security Password
              </label>
              <input
                type="password"
                value={ceoPassword}
                onChange={(e) => setCeoPassword(e.target.value)}
                className="w-full px-4 py-3 bg-gray-50 dark:bg-[#111111] border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm font-medium"
                placeholder="Enter password"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-emerald-500/20 transition-all text-sm"
            >
              Unlock Expense Tracker
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-gradient-to-br from-emerald-600 to-teal-700 rounded-xl text-white shadow-sm">
              <Receipt className="w-6 h-6" />
            </div>
            {isAdmin ? "Expense Tracker & Revenue Dilution" : "Company Expense Claims (With Proof)"}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {isAdmin
              ? "Track salaries (User Mgmt), room rents, electricity, incentives, fuel/travel breakups & monthly net margin"
              : "Submit company expenses (fuel, travel, packaging, bills) with receipt proof for Admin approval & reimbursement"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <div className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 px-3 py-1.5 rounded-xl">
                <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">Gross Margin</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={costMode !== "estimated"}
                  value={grossMarginPercent}
                  onChange={(e) => setGrossMarginPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-10 text-center text-xs font-extrabold bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700 rounded px-1 py-0.5 text-emerald-700 dark:text-emerald-300 disabled:opacity-50"
                />
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">%</span>
                <button
                  type="button"
                  onClick={() => setCostMode((m) => (m === "estimated" ? "logged" : "estimated"))}
                  className="ml-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                  title="Switch between SalesReport-style Gross Margin % and Logged Order Costs"
                >
                  {costMode === "estimated" ? "Est. Mode" : "Logged Mode"}
                </button>
              </div>
              <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl">
                <Calendar className="w-4 h-4 text-emerald-600" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="text-sm font-bold bg-transparent outline-none dark:text-white"
                />
              </div>
            </>
          )}
          <button
            onClick={() => loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem("ceo_expense_tracker_unlocked");
                setIsCeoUnlocked(false);
                setCeoPassword("");
              }}
              className="inline-flex items-center gap-1.5 bg-white dark:bg-gray-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-gray-500 hover:text-rose-600 border border-gray-200 dark:border-gray-700 px-3.5 py-2 rounded-xl font-bold text-sm shadow-sm transition-all"
              title="Lock Expense Tracker"
            >
              <Lock className="w-4 h-4" />
              <span>Lock</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      {isAdmin ? (
        <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-800 p-1.5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          {[
            { id: "overview", label: "Monthly Dilution & Daily Entry", icon: Layers },
            { id: "monthly-history", label: `Month-by-Month (${selectedYear})`, icon: Calendar },
            { id: "fixed", label: "Fixed Costs & Room Rents", icon: Building2 },
            {
              id: "claims",
              label: "Staff Expense Claims",
              icon: Upload,
              badge: pendingClaimsCount,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
                  activeTab === tab.id
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {tab.badge > 0 && (
                  <span className="px-2 py-0.5 text-xs rounded-full bg-rose-500 text-white font-bold">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* ===================== ADMIN: OVERVIEW & DAILY EXPENSE ENTRY ===================== */}
      {isAdmin && activeTab === "overview" && (
        <div className="space-y-6">
          {/* Revenue -> Net Margin Dilution Banner */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-lg space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white/10 rounded-xl p-4">
                <div className="text-xs uppercase text-slate-300 font-semibold flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-blue-400" /> Total Revenue ({selectedMonth})
                </div>
                <div className="text-2xl font-extrabold mt-1">{fmtInr(summary.totalRevenue)}</div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {summary.totalOrders || 0} Orders · Collected {fmtInr(summary.cashCollected)}
                </div>
              </div>

              <div className="bg-white/10 rounded-xl p-4">
                <div className="text-xs uppercase text-slate-300 font-semibold flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-rose-400" /> Total Expenses (All)
                </div>
                <div className="text-2xl font-extrabold text-rose-300 mt-1">{fmtInr(effectiveTotalAllExpenses)}</div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {pctOfRev(effectiveTotalAllExpenses)} of revenue diluted
                </div>
              </div>

              <div className="bg-white/10 rounded-xl p-4">
                <div className="text-xs uppercase text-slate-300 font-semibold flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Actual Net Profit
                </div>
                <div
                  className={`text-2xl font-extrabold mt-1 ${
                    effectiveNetProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {fmtInr(effectiveNetProfit)}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  Gross Profit: {fmtInr(effectiveGrossProfit)} ({effectiveGrossMarginPct}%)
                </div>
              </div>

              <div className="bg-white/10 rounded-xl p-4">
                <div className="text-xs uppercase text-slate-300 font-semibold">Net Margin %</div>
                <div
                  className={`text-3xl font-black mt-1 ${
                    effectiveNetMarginPct >= 10
                      ? "text-emerald-400"
                      : effectiveNetMarginPct >= 0
                        ? "text-amber-400"
                        : "text-rose-400"
                  }`}
                >
                  {effectiveNetMarginPct}%
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">After COGS ({effectiveGrossMarginPct}% GP), Salaries, Rent &amp; Daily</div>
              </div>
            </div>

            {/* Visual Dilution Bar */}
            {dilutionSegments.length > 0 && (
              <div>
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5 font-semibold">
                  <span>Where Revenue Goes (Dilution Breakdown)</span>
                  <span>100% = {fmtInr(rev)}</span>
                </div>
                <div className="w-full h-4 bg-black/30 rounded-full overflow-hidden flex">
                  {dilutionSegments.map((seg) => (
                    <div
                      key={seg.label}
                      className={`${seg.color} h-full transition-all`}
                      style={{ width: `${seg.widthPct}%` }}
                      title={`${seg.label}: ${fmtInr(seg.val)} (${pctOfRev(seg.val)})`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-3 mt-2.5 text-[11px] text-slate-200">
                  {dilutionSegments.map((seg) => (
                    <span key={seg.label} className="inline-flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${seg.color}`} />
                      {seg.label}: <strong>{fmtInr(seg.val)}</strong> ({pctOfRev(seg.val)})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Clickable Expense Category Cards (Click for Detailed Breakup!) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Click Any Expense Bucket to Inspect Breakup ({selectedMonth})
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[
                {
                  key: "salaries",
                  title: "Salaries (User Mgmt + Slips)",
                  amount: summary.salariesTotal || 0,
                  sub: `${(breakups.salaries || []).length} staff entries`,
                  icon: Users,
                  accent: "border-indigo-200 hover:border-indigo-400 dark:border-indigo-800/60",
                  iconBg: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300",
                },
                {
                  key: "rent",
                  title: "Room Rent & Fixed Costs",
                  amount: summary.rentTotal || 0,
                  sub: `${(breakups.rent || []).length} rooms / units`,
                  icon: Building2,
                  accent: "border-amber-200 hover:border-amber-400 dark:border-amber-800/60",
                  iconBg: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
                },
                {
                  key: "fuel",
                  title: "Fuel & Travel Allowances",
                  amount: summary.fuelAndTravelTotal || 0,
                  sub: `${(breakups.fuelAndTravel || []).length} staff/admin recipients`,
                  icon: Fuel,
                  accent: "border-orange-200 hover:border-orange-400 dark:border-orange-800/60",
                  iconBg: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
                },
                {
                  key: "incentives",
                  title: "Incentives (Wallet + Payroll)",
                  amount: summary.incentivesTotal || 0,
                  sub: `${(breakups.incentives || []).length} staff payouts`,
                  icon: Gift,
                  accent: "border-purple-200 hover:border-purple-400 dark:border-purple-800/60",
                  iconBg: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
                },
                {
                  key: "electricity",
                  title: "Electricity & Utilities",
                  amount: summary.electricityTotal || 0,
                  sub: `${(breakups.electricity || []).length} bills`,
                  icon: Zap,
                  accent: "border-yellow-200 hover:border-yellow-400 dark:border-yellow-800/60",
                  iconBg: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
                },
                {
                  key: "direct",
                  title: costMode === "estimated" ? `Direct Shipment COGS (${Math.max(0, 100 - grossMarginPercent)}%)` : "Shipment Direct Costs",
                  amount: effectiveDirectCosts,
                  sub: costMode === "estimated" ? `@ ${grossMarginPercent}% Gross Margin · Logged: ${fmtInr(summary.directShipmentCosts)}` : "Courier, Pack, Rider, Labour, Comm",
                  icon: Package,
                  accent: "border-slate-200 hover:border-slate-400 dark:border-slate-700",
                  iconBg: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                },
                {
                  key: "other",
                  title: "Other Operational Expenses",
                  amount: summary.otherExpensesTotal || 0,
                  sub: `${(breakups.other || []).length} entries (Food, Ads, Misc)`,
                  icon: Wallet,
                  accent: "border-rose-200 hover:border-rose-400 dark:border-rose-800/60",
                  iconBg: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => {
                      setExpandedPerson(null);
                      setBreakupModal({ type: card.key, title: card.title });
                    }}
                    className={`text-left bg-white dark:bg-gray-800 rounded-xl border ${card.accent} p-4 shadow-sm hover:shadow-md transition-all group`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className={`p-2 rounded-lg ${card.iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 group-hover:text-emerald-600 flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" /> Breakup ({pctOfRev(card.amount)})
                      </span>
                    </div>
                    <div className="mt-3 text-xl font-extrabold text-gray-900 dark:text-white">
                      {fmtInr(card.amount)}
                    </div>
                    <div className="text-xs font-bold text-gray-700 dark:text-gray-200 mt-0.5">{card.title}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{card.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Easy Daily Expense Quick-Entry Form */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-600" />
                Quick Daily Expense Entry
              </h2>
              <span className="text-xs text-gray-500">Pick category, who received it, amount &amp; save in seconds</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setDailyForm((prev) => ({ ...prev, category: cat }))}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                    dailyForm.category === cat
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-gray-50 dark:bg-gray-900/40 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-emerald-50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddDailyExpense} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={dailyForm.date}
                  onChange={(e) => setDailyForm((prev) => ({ ...prev, date: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Title / What Happened
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Petrol for Dhanbad delivery / Bill"
                  value={dailyForm.title}
                  onChange={(e) => setDailyForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  placeholder="e.g. 500"
                  value={dailyForm.amount}
                  onChange={(e) => setDailyForm((prev) => ({ ...prev, amount: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Who Got It / Recipient
                </label>
                <select
                  value={dailyForm.recipientType}
                  onChange={(e) => setDailyForm((prev) => ({ ...prev, recipientType: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                >
                  <option value="staff">Staff Member (Fuel / Travel / Incentive)</option>
                  <option value="admin">Admin Self / Office</option>
                  <option value="vendor">Vendor / Landlord / Utility</option>
                  <option value="other">Other</option>
                </select>
              </div>

              {dailyForm.recipientType === "staff" ? (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Select Staff Member
                  </label>
                  <select
                    value={dailyForm.staffId}
                    onChange={(e) => setDailyForm((prev) => ({ ...prev, staffId: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  >
                    <option value="">Choose staff...</option>
                    {staffList.map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Paid To / Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. JBVNL / Landlord / Admin"
                    value={dailyForm.paidTo}
                    onChange={(e) => setDailyForm((prev) => ({ ...prev, paidTo: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              )}

              {dailyForm.category === "Monthly Rent" && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Room / Unit Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Room 1 / Packing Godown"
                    value={dailyForm.roomOrUnit}
                    onChange={(e) => setDailyForm((prev) => ({ ...prev, roomOrUnit: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Mode &amp; Status
                </label>
                <div className="flex gap-2">
                  <select
                    value={dailyForm.paymentMode}
                    onChange={(e) => setDailyForm((prev) => ({ ...prev, paymentMode: e.target.value }))}
                    className="flex-1 px-2.5 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  >
                    {["UPI", "Cash", "Bank Transfer", "Card", "Cheque"].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={dailyForm.paymentStatus}
                    onChange={(e) => setDailyForm((prev) => ({ ...prev, paymentStatus: e.target.value }))}
                    className="w-24 px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Receipt Proof (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setDailyReceipt(e.target.files?.[0] || null)}
                  className="w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingDaily}
                  className="w-full px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm disabled:opacity-60"
                >
                  {savingDaily ? "Saving..." : "+ Add Daily Expense"}
                </button>
              </div>
            </form>
          </div>

          {/* Daily Expenses Ledger for Selected Month */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Recorded Daily &amp; Approved Claim Expenses ({selectedMonth})
              </h3>
              <select
                value={dailyFilterCat}
                onChange={(e) => setDailyFilterCat(e.target.value)}
                className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-semibold dark:bg-gray-700 dark:text-white"
              >
                <option value="all">All Categories</option>
                {QUICK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4">Recipient (Staff/Admin)</th>
                    <th className="py-3 px-4">Mode / Source</th>
                    <th className="py-3 px-4">Proof</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                  {filteredDailyList.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-10 text-center text-gray-500">
                        No daily expenses logged for {selectedMonth}.
                      </td>
                    </tr>
                  ) : (
                    filteredDailyList.map((exp) => (
                      <tr key={exp._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td className="py-3 px-4 whitespace-nowrap text-gray-500">{fmtDate(exp.date)}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200">
                            {exp.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                          {exp.title}
                          {exp.roomOrUnit && <span className="block text-[11px] text-amber-600">Room: {exp.roomOrUnit}</span>}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-gray-700 dark:text-gray-300">
                          {exp.staffName || exp.staffId?.name || exp.paidTo || "—"}
                        </td>
                        <td className="py-3 px-4 text-xs text-gray-500">
                          {exp.paymentMode} · {exp.source === "staff_claim" ? "Staff Claim" : "Admin"}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {exp.receiptImage ? (
                            <a
                              href={`${import.meta.env.VITE_API_URL}${exp.receiptImage}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" /> View
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-gray-900 dark:text-white">
                          {fmtInr(exp.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleDeleteExpense(exp._id)}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                            title="Delete Expense"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ADMIN: MONTH-BY-MONTH P&L COMPARISON ===================== */}
      {isAdmin && activeTab === "monthly-history" && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                Month-by-Month Revenue, Expenses &amp; Net Margin ({selectedYear})
              </h2>
              <p className="text-xs text-gray-500">Click any month row to open its full breakup</p>
            </div>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
            >
              {[2025, 2026, 2027].map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                  <th className="py-3 px-4">Month</th>
                  <th className="py-3 px-3 text-right">Orders</th>
                  <th className="py-3 px-3 text-right">Revenue</th>
                  <th className="py-3 px-3 text-right">Direct</th>
                  <th className="py-3 px-3 text-right">Salaries</th>
                  <th className="py-3 px-3 text-right">Room Rent</th>
                  <th className="py-3 px-3 text-right">Fuel &amp; Elec</th>
                  <th className="py-3 px-3 text-right">Incentives</th>
                  <th className="py-3 px-3 text-right">Net Profit</th>
                  <th className="py-3 px-4 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {monthlyTrend.map((row) => {
                  const rowRev = Number(row.revenue || 0);
                  const rowDirect =
                    costMode === "estimated"
                      ? Math.max(0, rowRev - Math.round(rowRev * (grossMarginPercent / 100)))
                      : Math.round(row.directCosts || 0);
                  const rowTotalExp =
                    rowDirect +
                    (row.salaries || 0) +
                    (row.rent || 0) +
                    (row.electricity || 0) +
                    (row.fuelAndTravel || 0) +
                    (row.incentives || 0) +
                    (row.otherExpenses || 0);
                  const rowNetProfit = rowRev - rowTotalExp;
                  const rowNetMargin = rowRev > 0 ? Number(((rowNetProfit / rowRev) * 100).toFixed(2)) : 0;
                  return (
                  <tr
                    key={row.month}
                    onClick={() => {
                      setSelectedMonth(row.month);
                      setActiveTab("overview");
                    }}
                    className={`cursor-pointer hover:bg-emerald-50/50 dark:hover:bg-gray-700/40 ${
                      row.month === selectedMonth ? "bg-emerald-50/70 dark:bg-emerald-950/20" : ""
                    }`}
                  >
                    <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                      {row.label} {selectedYear}
                    </td>
                    <td className="py-3 px-3 text-right text-gray-500">{row.orders}</td>
                    <td className="py-3 px-3 text-right font-semibold">{fmtInr(rowRev)}</td>
                    <td className="py-3 px-3 text-right text-gray-600 dark:text-gray-300">{fmtInr(rowDirect)}</td>
                    <td className="py-3 px-3 text-right text-indigo-600 dark:text-indigo-400">{fmtInr(row.salaries)}</td>
                    <td className="py-3 px-3 text-right text-amber-600 dark:text-amber-400">{fmtInr(row.rent)}</td>
                    <td className="py-3 px-3 text-right text-orange-600 dark:text-orange-400">
                      {fmtInr((row.fuelAndTravel || 0) + (row.electricity || 0))}
                    </td>
                    <td className="py-3 px-3 text-right text-purple-600 dark:text-purple-400">{fmtInr(row.incentives)}</td>
                    <td
                      className={`py-3 px-3 text-right font-bold ${
                        rowNetProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {fmtInr(rowNetProfit)}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs ${
                          rowNetMargin >= 10
                            ? "bg-emerald-100 text-emerald-800"
                            : rowNetMargin >= 0
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {rowNetMargin}%
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== ADMIN: FIXED RECURRING & ROOM RENTS ===================== */}
      {isAdmin && activeTab === "fixed" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Room Rents & Fixed Recurring Manager */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-5">
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-600" />
                Fixed Monthly Room Rents &amp; Recurring Bills
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Configure room-by-room rents or fixed bills once — auto-counted every month in Net Margin.
              </p>
            </div>

            <form onSubmit={handleAddFixedExpense} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Room / Property Unit
                </label>
                <input
                  type="text"
                  placeholder="e.g. Room 1 - Main Hub / Godown"
                  value={fixedForm.roomOrUnit}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, roomOrUnit: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Office Room 1 Rent"
                  value={fixedForm.title}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Monthly Amount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  placeholder="e.g. 12000"
                  value={fixedForm.monthlyAmount}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, monthlyAmount: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Category</label>
                <select
                  value={fixedForm.category}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                >
                  <option value="Monthly Rent">Monthly Rent</option>
                  <option value="Electricity & Utilities">Electricity / Fixed Utility</option>
                  <option value="Other Expenses">Other Fixed Subscription</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Landlord / Vendor
                </label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={fixedForm.landlordOrVendor}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, landlordOrVendor: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Starts From Month
                </label>
                <input
                  type="month"
                  value={fixedForm.effectiveFromMonth}
                  onChange={(e) => setFixedForm((prev) => ({ ...prev, effectiveFromMonth: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingFixed}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold"
                >
                  {savingFixed ? "Adding..." : "+ Save Fixed Monthly Cost"}
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {fixedExpenses.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No fixed rooms/recurring expenses added yet.</p>
              ) : (
                fixedExpenses.map((fx) => (
                  <div
                    key={fx._id}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                      fx.isActive
                        ? "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                        : "border-gray-200 bg-gray-100/60 opacity-60"
                    }`}
                  >
                    <div>
                      <div className="font-bold text-sm text-gray-900 dark:text-white">
                        {fx.roomOrUnit ? `${fx.roomOrUnit} · ` : ""}
                        {fx.title}
                      </div>
                      <div className="text-xs text-gray-500">
                        {fx.category} {fx.landlordOrVendor ? `· ${fx.landlordOrVendor}` : ""}{" "}
                        {fx.effectiveFromMonth ? `· From ${fx.effectiveFromMonth}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-amber-600 dark:text-amber-400">
                        {fmtInr(fx.monthlyAmount)}/mo
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleFixed(fx)}
                        className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                      >
                        {fx.isActive ? "Active" : "Paused"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFixed(fx._id)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Auto-Synced Salaries from User Management */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-600" />
                  Auto-Pulled Staff Salaries ({selectedMonth})
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Automatically synced from Salary Slips &amp; User Management Salary Structure.
                </p>
              </div>
              <Link
                to="/user-management"
                className="text-xs font-bold text-indigo-600 hover:underline"
              >
                Edit in User Mgmt →
              </Link>
            </div>

            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                Total Fixed Salary Commitment ({selectedMonth})
              </span>
              <span className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">
                {fmtInr(summary.salariesTotal)}
              </span>
            </div>

            <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-[420px] overflow-y-auto">
              {(breakups.salaries || []).map((row, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-white">{row.name}</div>
                    <div className="text-xs text-gray-500">
                      {row.designation} · {row.source}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-gray-900 dark:text-white">{fmtInr(row.salaryAmount)}</div>
                    <div className="text-[11px] text-indigo-600">{row.status}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== STAFF EXPENSE CLAIMS (ADMIN REVIEW + STAFF SUBMIT) ===================== */}
      {(activeTab === "claims" || !isAdmin) && (
        <div className="space-y-6">
          {/* Submit Company Expense With Proof */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
              <Upload className="w-5 h-5 text-emerald-600" />
              Submit Company Purpose Expense (Receipt Proof Required)
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Paid out-of-pocket for fuel, travel, packaging, or office bills? Upload your bill photo/PDF so Admin can verify and reimburse it.
            </p>

            <form onSubmit={handleSubmitStaffClaim} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={claimForm.date}
                  onChange={(e) => setClaimForm((prev) => ({ ...prev, date: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Category</label>
                <select
                  value={claimForm.category}
                  onChange={(e) => setClaimForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                >
                  {STAFF_CLAIM_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="e.g. 350"
                  value={claimForm.amount}
                  onChange={(e) => setClaimForm((prev) => ({ ...prev, amount: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Expense Purpose / Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Petrol for Katras pickup"
                  value={claimForm.title}
                  onChange={(e) => setClaimForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Receipt / Bill Proof (Required)
                </label>
                <input
                  type="file"
                  required
                  accept="image/*,.pdf"
                  onChange={(e) => setClaimReceipt(e.target.files?.[0] || null)}
                  className="w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Notes</label>
                <input
                  type="text"
                  placeholder="Optional details..."
                  value={claimForm.notes}
                  onChange={(e) => setClaimForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={submittingClaim}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm disabled:opacity-60"
                >
                  {submittingClaim ? "Uploading Proof..." : "Submit Expense With Proof"}
                </button>
              </div>
            </form>
          </div>

          {/* Admin Approval Queue OR Staff My Claims */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {isAdmin ? "Staff Company Expense Claims (Admin Review)" : "My Submitted Company Expenses"}
              </h3>
              {isAdmin && (
                <div className="flex gap-1.5">
                  {["all", "pending", "approved", "rejected"].map((st) => (
                    <button
                      key={st}
                      onClick={() => setClaimsFilter(st)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border ${
                        claimsFilter === st
                          ? "bg-gray-900 text-white border-gray-900 dark:bg-emerald-600"
                          : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                    <th className="py-3 px-4">Date</th>
                    {isAdmin && <th className="py-3 px-4">Staff</th>}
                    <th className="py-3 px-4">Category &amp; Purpose</th>
                    <th className="py-3 px-4">Proof</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {(isAdmin ? staffClaims : myClaims).length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 7 : 5} className="py-10 text-center text-gray-500">
                        No expense claims found.
                      </td>
                    </tr>
                  ) : (
                    (isAdmin ? staffClaims : myClaims).map((c) => (
                      <tr key={c._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td className="py-3 px-4 whitespace-nowrap text-gray-500">{fmtDate(c.date)}</td>
                        {isAdmin && (
                          <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                            {c.staffName || c.staffId?.name || "Staff"}
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900 dark:text-white">{c.title}</div>
                          <div className="text-xs text-gray-500">{c.category}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {c.receiptImage ? (
                            <a
                              href={`${import.meta.env.VITE_API_URL}${c.receiptImage}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" /> View Receipt
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold">{fmtInr(c.amount)}</td>
                        <td className="py-3 px-4">
                          {c.approvalStatus === "approved" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                              <CheckCircle className="w-3 h-3" /> Approved ({c.reimbursementStatus === "paid" ? "Reimbursed" : "Pending Payout"})
                            </span>
                          ) : c.approvalStatus === "rejected" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                              <XCircle className="w-3 h-3" /> Rejected
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3" /> Pending Approval
                            </span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            {c.approvalStatus === "pending" && (
                              <>
                                <button
                                  onClick={() => handleReviewClaim(c._id, "approve", "paid")}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                                >
                                  Approve &amp; Paid
                                </button>
                                <button
                                  onClick={() => handleReviewClaim(c._id, "approve", "pending")}
                                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                                >
                                  Approve (Unpaid)
                                </button>
                                <button
                                  onClick={() => handleReviewClaim(c._id, "reject")}
                                  className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-lg text-xs font-semibold"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {c.approvalStatus === "approved" && c.reimbursementStatus === "pending" && (
                              <button
                                onClick={() => handleReviewClaim(c._id, "approve", "paid")}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                              >
                                Mark Reimbursed
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================== DRILL-DOWN BREAKUP MODAL ===================== */}
      {breakupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-gray-200 dark:border-gray-700">
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">{breakupModal.title}</h3>
                <p className="text-xs text-gray-500">Detailed Breakup for {selectedMonth}</p>
              </div>
              <button
                onClick={() => setBreakupModal(null)}
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {breakupModal.type === "salaries" && (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-gray-500">
                      <th className="py-2">Staff Member</th>
                      <th className="py-2">Source</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Salary Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {(breakups.salaries || []).map((r, i) => (
                      <tr key={i}>
                        <td className="py-2.5">
                          <div className="font-semibold text-gray-900 dark:text-white">{r.name}</div>
                          <div className="text-xs text-gray-500">{r.designation}</div>
                        </td>
                        <td className="py-2.5 text-xs text-gray-600 dark:text-gray-300">{r.source}</td>
                        <td className="py-2.5 text-xs">{r.status}</td>
                        <td className="py-2.5 text-right font-bold text-indigo-600">{fmtInr(r.salaryAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {breakupModal.type === "rent" && (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-gray-500">
                      <th className="py-2">Room / Unit</th>
                      <th className="py-2">Landlord / Title</th>
                      <th className="py-2">Source</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {(breakups.rent || []).map((r, i) => (
                      <tr key={i}>
                        <td className="py-2.5 font-bold text-gray-900 dark:text-white">{r.roomOrUnit}</td>
                        <td className="py-2.5 text-xs text-gray-600 dark:text-gray-300">
                          {r.title} · {r.landlordOrVendor}
                        </td>
                        <td className="py-2.5 text-xs">{r.source}</td>
                        <td className="py-2.5 text-right font-bold text-amber-600">{fmtInr(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {(breakupModal.type === "fuel" || breakupModal.type === "incentives") && (
                <div className="space-y-3">
                  {((breakupModal.type === "fuel" ? breakups.fuelAndTravel : breakups.incentives) || []).length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-6">No entries recorded for {selectedMonth}.</p>
                  ) : (
                    ((breakupModal.type === "fuel" ? breakups.fuelAndTravel : breakups.incentives) || []).map((person) => {
                      const isExp = expandedPerson === person.personName;
                      return (
                        <div key={person.personName} className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setExpandedPerson(isExp ? null : person.personName)}
                            className="w-full p-3.5 bg-gray-50 dark:bg-gray-900/40 flex items-center justify-between text-left"
                          >
                            <div>
                              <span className="font-bold text-gray-900 dark:text-white">{person.personName}</span>
                              <span className="ml-2 text-xs px-2 py-0.5 rounded bg-white dark:bg-gray-800 border text-gray-500 capitalize">
                                {person.recipientType} · {person.count} entries
                              </span>
                            </div>
                            <span className="font-extrabold text-orange-600">{fmtInr(person.totalAmount)}</span>
                          </button>
                          {isExp && (
                            <div className="p-3 divide-y divide-gray-100 dark:divide-gray-700 text-xs">
                              {person.items.map((it, idx) => (
                                <div key={idx} className="py-2 flex items-center justify-between gap-2">
                                  <div>
                                    <span className="text-gray-400 mr-2">{fmtDate(it.date)}</span>
                                    <span className="font-semibold text-gray-800 dark:text-gray-200">{it.title}</span>
                                    <span className="ml-2 text-gray-400">({it.source})</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {it.receiptImage && (
                                      <a
                                        href={`${import.meta.env.VITE_API_URL}${it.receiptImage}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-blue-600 underline"
                                      >
                                        Proof
                                      </a>
                                    )}
                                    <span className="font-bold">{fmtInr(it.amount)}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  {breakupModal.type === "fuel" && (summary.directShipmentBreakdown?.riderCost || 0) > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 text-xs text-slate-600 dark:text-slate-300">
                      Note: Per-shipment rider payouts logged directly on bookings total{" "}
                      <strong>{fmtInr(summary.directShipmentBreakdown.riderCost)}</strong> (counted inside Shipment Direct Costs).
                    </div>
                  )}
                </div>
              )}

              {(breakupModal.type === "electricity" || breakupModal.type === "other") && (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-gray-500">
                      <th className="py-2">Date</th>
                      <th className="py-2">Title</th>
                      <th className="py-2">Paid To / Category</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {((breakupModal.type === "electricity" ? breakups.electricity : breakups.other) || []).map((item, i) => (
                      <tr key={i}>
                        <td className="py-2.5 text-gray-500">{fmtDate(item.date)}</td>
                        <td className="py-2.5 font-semibold text-gray-900 dark:text-white">{item.title}</td>
                        <td className="py-2.5 text-xs text-gray-500">{item.paidTo || item.category}</td>
                        <td className="py-2.5 text-right font-bold">{fmtInr(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {breakupModal.type === "direct" && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {costMode === "estimated"
                        ? `Currently using Estimated Gross Margin of ${grossMarginPercent}% (Implied Direct COGS = ${Math.max(0, 100 - grossMarginPercent)}%: ${fmtInr(effectiveDirectCosts)})`
                        : `Currently using Actual Logged Booking Costs: ${fmtInr(summary.directShipmentCosts)}`}
                    </span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Actual Logged Booking Costs: {fmtInr(summary.directShipmentCosts)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                    {[
                      ["Courier Freight", summary.directShipmentBreakdown?.courierCost],
                      ["Packaging Material", summary.directShipmentBreakdown?.packagingCost],
                      ["Rider Payouts", summary.directShipmentBreakdown?.riderCost],
                      ["Labour / Shifting", summary.directShipmentBreakdown?.labourCost],
                      ["Commissions", summary.directShipmentBreakdown?.commissionAmount],
                      ["Other Direct", summary.directShipmentBreakdown?.otherCost],
                    ].map(([lbl, val]) => (
                      <div key={lbl} className="p-3 rounded-xl border border-gray-200 dark:border-gray-700">
                        <div className="text-xs text-gray-500">{lbl}</div>
                        <div className="text-lg font-bold text-gray-900 dark:text-white">{fmtInr(val)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpenseTracker;
