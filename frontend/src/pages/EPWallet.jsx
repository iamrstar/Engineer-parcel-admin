import { useState, useEffect, useMemo } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuth } from "../contexts/AuthContext";
import { socket } from "../utils/socket";
import {
  Gift,
  Coins,
  Lock,
  Unlock,
  CheckCircle,
  Clock,
  XCircle,
  Award,
  Users,
  Send,
  RefreshCw,
  IndianRupee,
  ArrowUpRight,
  Eye,
  PlusCircle,
  Sliders,
  Info,
  ShieldCheck,
  ShieldAlert,
  Calculator,
  Minus,
  Plus,
  RotateCcw,
  Calendar,
} from "lucide-react";

const DEFAULT_CONFIG = {
  minEligibleOrderAmount: 300,
  rupeesPerPoint: 50,
  maxOrderPoints: 500,
  walletRedeemThreshold: 1000,
  leadConversionPercent: 40,
  packingDispatchPercent: 35,
  trackingDeliveryPercent: 25,
  bonusReview: 25,
  bonusSla: 300,
  bonusPartner: 500,
  minNetMarginPercent: 10,
  netMarginCapPercent: 15,
};

const getBonusPresets = (cfg) => [
  {
    type: "bonus_review",
    label: "Verified 5★ Google Review",
    defaultPoints: cfg?.bonusReview ?? 25,
    badge: `+${cfg?.bonusReview ?? 25} Pts`,
  },
  {
    type: "bonus_sla",
    label: "Monthly Zero-SLA-Breach",
    defaultPoints: cfg?.bonusSla ?? 300,
    badge: `+${cfg?.bonusSla ?? 300} Pts`,
  },
  {
    type: "bonus_partner",
    label: "New Corporate Partner Onboarding",
    defaultPoints: cfg?.bonusPartner ?? 500,
    badge: `+${cfg?.bonusPartner ?? 500} Pts`,
  },
  {
    type: "bonus_manual",
    label: "Manual Performance Bonus",
    defaultPoints: 100,
    badge: "Custom",
  },
  {
    type: "penalty_deduction",
    label: "Quality / Compliance Deduction",
    defaultPoints: 50,
    badge: "Deduct",
  },
];

const getPresetDates = () => {
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = new Date();
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(today.getDate() - 6);
  return {
    todayStr: fmt(today),
    monthStartStr: fmt(firstOfMonth),
    sevenDaysAgoStr: fmt(sevenDaysAgo),
  };
};

const EPWallet = () => {
  const { user } = useAuth();
  const isAdmin =
    user &&
    (!user.role ||
      ["admin", "main_admin", "office_admin"].includes(
        String(user.role).toLowerCase()
      ));

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const { todayStr, monthStartStr, sevenDaysAgoStr } = useMemo(() => getPresetDates(), []);
  const urlTab = searchParams.get("tab");
  const urlUserId = searchParams.get("userId");
  const urlSubTab = searchParams.get("subTab");
  const urlFilter = searchParams.get("filter");
  const urlRange = searchParams.get("range");
  const urlStartDate = searchParams.get("startDate");
  const urlEndDate = searchParams.get("endDate");

  const initialStart = urlRange === "all" ? "" : (urlStartDate !== null ? urlStartDate : monthStartStr);
  const initialEnd = urlRange === "all" ? "" : (urlEndDate !== null ? urlEndDate : todayStr);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTabState] = useState(urlTab || (isAdmin ? "redemptions" : "my-wallet"));
  const [mySubTab, setMySubTabState] = useState(urlSubTab || "orders");
  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate] = useState(initialEnd);

  // My Wallet / Inspected Staff Wallet state
  const [wallet, setWallet] = useState(null);
  const [inspectedUser, setInspectedUser] = useState(
    urlUserId ? { userId: urlUserId, name: "Staff Member", role: "" } : null
  );

  // Admin states
  const [redemptions, setRedemptions] = useState([]);
  const [redemptionFilter, setRedemptionFilter] = useState("all");
  const [teamWallets, setTeamWallets] = useState([]);
  const [partnerChecks, setPartnerChecks] = useState([]);
  const [togglingMouId, setTogglingMouId] = useState(null);
  const [ordersFilter, setOrdersFilterState] = useState(urlFilter || "all");

  const syncSearchParams = (patch = {}) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v === null || v === undefined || v === "") {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });
    setSearchParams(next, { replace: true });
  };

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    syncSearchParams({ tab });
  };

  const setMySubTab = (sub) => {
    setMySubTabState(sub);
    syncSearchParams({ subTab: sub });
  };

  const setOrdersFilter = (flt) => {
    setOrdersFilterState(flt);
    syncSearchParams({ filter: flt });
  };

  // Staff Redeem Modal
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [redeemPoints, setRedeemPoints] = useState(1000);
  const [redeemMethod, setRedeemMethod] = useState("UPI");
  const [payoutDetails, setPayoutDetails] = useState("");
  const [staffNote, setStaffNote] = useState("");
  const [submittingRedeem, setSubmittingRedeem] = useState(false);

  // Admin Process Redemption Modal
  const [processingItem, setProcessingItem] = useState(null);
  const [processForm, setProcessForm] = useState({
    status: "paid",
    paymentMethod: "UPI",
    paymentReference: "",
    adminNote: "",
  });
  const [savingProcess, setSavingProcess] = useState(false);

  // Bonus / Deduction Form
  const [bonusForm, setBonusForm] = useState({
    userId: "",
    type: "bonus_review",
    points: 25,
    title: "Verified 5★ Google Review Bonus",
    bookingId: "",
    partnerId: "",
    notes: "",
  });
  const [savingBonus, setSavingBonus] = useState(false);

  // Rules & Point Controls state
  const [walletConfig, setWalletConfig] = useState(DEFAULT_CONFIG);
  const [configForm, setConfigForm] = useState(DEFAULT_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  // Information tab interactive estimator
  const [simAmount, setSimAmount] = useState(1500);
  const [simSplitLeadHandled, setSimSplitLeadHandled] = useState(false);

  // Admin-only Margin Guardrail simulator
  const [adminSimTotal, setAdminSimTotal] = useState(2000);
  const [adminSimExpenses, setAdminSimExpenses] = useState(1750);
  const [adminSimExcludeGst, setAdminSimExcludeGst] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
    return { Authorization: `Bearer ${token}` };
  };

  const fetchWalletConfig = async () => {
    try {
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/config`, {
        headers: authHeaders(),
      });
      if (res.data?.success && res.data.config) {
        const merged = { ...DEFAULT_CONFIG, ...res.data.config };
        setWalletConfig(merged);
        setConfigForm(merged);
      }
    } catch {
      // fallback to DEFAULT_CONFIG
    }
  };

  const fetchMyWallet = async (targetUserId = null, rangeOverride = null) => {
    try {
      const s = rangeOverride ? rangeOverride.startDate : startDate;
      const e = rangeOverride ? rangeOverride.endDate : endDate;
      const params = {};
      if (targetUserId) params.userId = targetUserId;
      if (s) params.startDate = s;
      if (e) params.endDate = e;

      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/my`, {
        headers: authHeaders(),
        params,
      });
      if (res.data?.success) {
        setWallet(res.data.wallet);
      }
    } catch (err) {
      if (!isAdmin) {
        toast.error(err.response?.data?.message || "Failed to load EP Points wallet");
      }
    }
  };

  const fetchAdminData = async (rangeOverride = null) => {
    if (!isAdmin) return;
    try {
      const s = rangeOverride ? rangeOverride.startDate : startDate;
      const e = rangeOverride ? rangeOverride.endDate : endDate;
      const dateParams = {};
      if (s) dateParams.startDate = s;
      if (e) dateParams.endDate = e;

      const [resRed, resSummary, resPartners] = await Promise.all([
        axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/redemptions`, {
          headers: authHeaders(),
          params: { status: redemptionFilter, ...dateParams },
        }),
        axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/summary`, {
          headers: authHeaders(),
          params: dateParams,
        }),
        axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/partner-bonus-check`, {
          headers: authHeaders(),
        }),
      ]);
      if (resRed.data?.success) {
        setRedemptions(resRed.data.redemptions || []);
      }
      if (resSummary.data?.success) {
        const list = resSummary.data.wallets || [];
        setTeamWallets(list);
        if (urlUserId) {
          const matched = list.find((w) => String(w.userId) === String(urlUserId));
          if (matched) setInspectedUser(matched);
        }
        if (!bonusForm.userId && list.length > 0) {
          setBonusForm((prev) => ({ ...prev, userId: list[0].userId }));
        }
      }
      if (resPartners.data?.success) {
        setPartnerChecks(resPartners.data.partners || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to fetch wallet administration data");
    }
  };

  const handleTogglePartnerMou = async (partnerMongoId, nextSigned) => {
    setTogglingMouId(partnerMongoId);
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/incentives/wallet/partners/${partnerMongoId}/mou`,
        { mouSigned: nextSigned },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message);
        await fetchAdminData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update MOU status");
    } finally {
      setTogglingMouId(null);
    }
  };

  const loadAll = async (rangeOverride = null) => {
    setLoading(true);
    await Promise.all([
      fetchWalletConfig(),
      inspectedUser
        ? fetchMyWallet(inspectedUser.userId, rangeOverride)
        : fetchMyWallet(null, rangeOverride),
      fetchAdminData(rangeOverride),
    ]);
    setLoading(false);
  };

  const applyDateRange = async (nextStart, nextEnd, isAllTime = false) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    syncSearchParams({
      range: isAllTime ? "all" : null,
      startDate: isAllTime ? null : (nextStart || null),
      endDate: isAllTime ? null : (nextEnd || null),
    });
    await loadAll({ startDate: nextStart, endDate: nextEnd });
  };

  const applyPresetRange = (preset) => {
    const { todayStr: tStr, monthStartStr: mStr, sevenDaysAgoStr: s7Str } = getPresetDates();

    if (preset === "all") {
      applyDateRange("", "", true);
    } else if (preset === "today") {
      applyDateRange(tStr, tStr, false);
    } else if (preset === "7d") {
      applyDateRange(s7Str, tStr, false);
    } else if (preset === "month") {
      applyDateRange(mStr, tStr, false);
    }
  };

  useEffect(() => {
    loadAll();
    const handleRefresh = () => {
      loadAll();
    };
    socket.on("wallet_redemption_request", handleRefresh);
    socket.on("wallet_redemption_updated", handleRefresh);
    socket.on("wallet_config_updated", handleRefresh);
    return () => {
      socket.off("wallet_redemption_request", handleRefresh);
      socket.off("wallet_redemption_updated", handleRefresh);
      socket.off("wallet_config_updated", handleRefresh);
    };
  }, []);

  useEffect(() => {
    if (isAdmin) {
      fetchAdminData();
    }
  }, [redemptionFilter]);

  const handleRequestRedeem = async (e) => {
    e.preventDefault();
    if (!wallet) return;
    const pts = Number(redeemPoints);
    if (Number.isNaN(pts) || pts < (wallet.threshold || 1000)) {
      toast.error(`Minimum ${wallet.threshold || 1000} EP Points required to redeem`);
      return;
    }
    if (pts > wallet.availableToRedeem) {
      toast.error(`Maximum available unlocked points: ${wallet.availableToRedeem}`);
      return;
    }

    setSubmittingRedeem(true);
    try {
      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/incentives/wallet/redeem`,
        {
          points: pts,
          paymentMethod: redeemMethod,
          payoutDetails: redeemMethod === "Salary Add-on" ? "Include in next salary payout" : payoutDetails,
          staffNote,
        },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message || "Redemption request submitted!");
        setShowRedeemModal(false);
        setRedeemMethod("UPI");
        setPayoutDetails("");
        setStaffNote("");
        await fetchMyWallet();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to submit redemption request");
    } finally {
      setSubmittingRedeem(false);
    }
  };

  const handleOpenProcessModal = (item, defaultStatus = "paid") => {
    setProcessingItem(item);
    setProcessForm({
      status: defaultStatus,
      paymentMethod: item.paymentMethod || "UPI",
      paymentReference: item.paymentReference || "",
      adminNote: item.adminNote || "",
    });
  };

  const handleSaveProcess = async (e) => {
    e.preventDefault();
    if (!processingItem) return;
    setSavingProcess(true);
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/incentives/wallet/redemptions/${processingItem._id}`,
        processForm,
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message || "Redemption updated");
        setProcessingItem(null);
        await fetchAdminData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update redemption");
    } finally {
      setSavingProcess(false);
    }
  };

  const handleSelectBonusPreset = (preset) => {
    setBonusForm((prev) => ({
      ...prev,
      type: preset.type,
      points: preset.defaultPoints,
      title: preset.label,
    }));
  };

  const handleAwardBonus = async (e) => {
    e.preventDefault();
    if (!bonusForm.userId) {
      toast.error("Please select a staff member");
      return;
    }
    setSavingBonus(true);
    try {
      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/incentives/wallet/bonus`,
        bonusForm,
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message || "Wallet bonus recorded!");
        setBonusForm((prev) => ({
          ...prev,
          bookingId: "",
          partnerId: "",
          notes: "",
        }));
        await loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to record bonus/deduction");
    } finally {
      setSavingBonus(false);
    }
  };

  const handleInspectStaff = async (staffRow) => {
    setInspectedUser(staffRow);
    setActiveTabState("my-wallet");
    syncSearchParams({ tab: "my-wallet", userId: staffRow.userId, subTab: mySubTab });
    await fetchMyWallet(staffRow.userId);
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    const splitSum =
      Number(configForm.leadConversionPercent || 0) +
      Number(configForm.packingDispatchPercent || 0) +
      Number(configForm.trackingDeliveryPercent || 0);
    if (Math.abs(splitSum - 100) > 0.01) {
      toast.error(`Role split percentages must equal 100% (currently ${splitSum}%)`);
      return;
    }
    if (Number(configForm.rupeesPerPoint) < 5) {
      toast.error("Rupees per 1 EP Point must be at least ₹5");
      return;
    }

    setSavingConfig(true);
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/incentives/wallet/config`,
        configForm,
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        toast.success(res.data.message || "EP Points rules updated!");
        await loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save EP Points rules");
    } finally {
      setSavingConfig(false);
    }
  };

  const bonusPresets = useMemo(() => getBonusPresets(walletConfig), [walletConfig]);

  const computeOrderPreview = (amount, cfg) => {
    const num = Number(amount) || 0;
    const minAmt = Number(cfg.minEligibleOrderAmount ?? 300);
    const rpp = Math.max(5, Number(cfg.rupeesPerPoint ?? 50));
    const maxPts = Number(cfg.maxOrderPoints ?? 500);
    if (num < minAmt) return 0;
    return Math.min(maxPts, Math.round(num / rpp));
  };

  const pendingRedemptionCount = useMemo(
    () => redemptions.filter((r) => r.status === "pending" || r.status === "approved").length,
    [redemptions]
  );

  const threshold = wallet?.threshold || 1000;
  const availablePts = wallet?.availableToRedeem || 0;
  const progressPct = Math.min(100, Math.round((availablePts / threshold) * 100));

  const formatDate = (d) =>
    d
      ? new Date(d).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "-";

  const renderLockBadge = (lockState, lockReason) => {
    if (lockState === "unlocked") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700">
          <Unlock className="w-3 h-3" /> Unlocked
        </span>
      );
    }
    if (lockState === "forfeited" || lockState === "ineligible") {
      return (
        <span
          title={lockReason}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700"
        >
          <XCircle className="w-3 h-3" /> {lockReason || (lockState === "forfeited" ? "Forfeited" : "Ineligible")}
        </span>
      );
    }
    return (
      <span
        title={lockReason}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700"
      >
        <Lock className="w-3 h-3" /> {lockReason || "Pending"}
      </span>
    );
  };

  const renderRedemptionBadge = (status) => {
    switch (status) {
      case "paid":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
            <CheckCircle className="w-3 h-3" /> Paid
          </span>
        );
      case "approved":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
            <CheckCircle className="w-3 h-3" /> Approved
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
            <XCircle className="w-3 h-3" /> Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            <Clock className="w-3 h-3" /> Pending Alert
          </span>
        );
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl text-white shadow-sm">
              <Gift className="w-6 h-6" />
            </div>
            EP Points Wallet &amp; Redemptions
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            1 EP Point = ₹1.00 · 1 Pt per ₹{walletConfig.rupeesPerPoint} ({(100 / walletConfig.rupeesPerPoint).toFixed(2).replace(/\.00$/, "")}%) · Unlock after delivery &amp; payment · Redeem from{" "}
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {Number(walletConfig.walletRedeemThreshold || 1000).toLocaleString()} EP Pts
            </span>
            <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
              ✓ All incentives paid till 30 Nov 2026 · Showing from 1 Dec 2026
            </span>
          </p>
        </div>

        <button
          onClick={() => loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh Wallet
        </button>
      </div>

      {/* Top Tabs (Admin & Staff) */}
      {isAdmin ? (
        <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-800 p-1.5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <button
            onClick={() => setActiveTab("redemptions")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "redemptions"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Send className="w-4 h-4" />
            Redemption Requests
            {pendingRedemptionCount > 0 && (
              <span className="px-2 py-0.5 text-xs rounded-full bg-rose-500 text-white font-bold">
                {pendingRedemptionCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("wallets")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "wallets"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Users className="w-4 h-4" />
            Team Wallets
          </button>

          <button
            onClick={() => setActiveTab("bonus")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "bonus"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Award className="w-4 h-4" />
            Award Bonus / Penalty
          </button>

          <button
            onClick={() => setActiveTab("settings")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "settings"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Sliders className="w-4 h-4" />
            Adjust Points &amp; Rules
          </button>

          <button
            onClick={() => setActiveTab("info")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "info"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Info className="w-4 h-4" />
            Information &amp; Eligibility
          </button>

          {inspectedUser && (
            <button
              onClick={() => setActiveTab("my-wallet")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
                activeTab === "my-wallet"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-gray-700"
              }`}
            >
              <Eye className="w-4 h-4" />
              Viewing: {inspectedUser.name}
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-800 p-1.5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm w-fit">
          <button
            onClick={() => setActiveTab("my-wallet")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "my-wallet"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Coins className="w-4 h-4" />
            My Wallet
          </button>
          <button
            onClick={() => setActiveTab("info")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              activeTab === "info"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            }`}
          >
            <Info className="w-4 h-4" />
            How It Works &amp; Eligibility
          </button>
        </div>
      )}

      {/* Custom Date Range Filter Bar (for Wallet, Team Wallets & Redemptions) */}
      {(activeTab === "my-wallet" || activeTab === "wallets" || activeTab === "redemptions") && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mr-1">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              Date Range:
            </span>
            {[
              { id: "month", label: "This Month", active: startDate === monthStartStr && endDate === todayStr },
              { id: "today", label: "Today", active: startDate === todayStr && endDate === todayStr },
              { id: "7d", label: "Last 7 Days", active: startDate === sevenDaysAgoStr && endDate === todayStr },
              { id: "all", label: "All Time", active: !startDate && !endDate },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => applyPresetRange(chip.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  chip.active
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-gray-50 dark:bg-gray-900/50 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-emerald-50 dark:hover:bg-gray-700"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-gray-500">From</span>
              <input
                type="date"
                min="2026-12-01"
                value={startDate}
                onChange={(e) => {
                  const nextS = e.target.value;
                  applyDateRange(nextS, endDate);
                }}
                className="px-2.5 py-1 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-medium dark:bg-gray-700 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-gray-500">To</span>
              <input
                type="date"
                min="2026-12-01"
                value={endDate}
                onChange={(e) => {
                  const nextE = e.target.value;
                  applyDateRange(startDate, nextE);
                }}
                className="px-2.5 py-1 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-medium dark:bg-gray-700 dark:text-white"
              />
            </div>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              All paid till 30 Nov · Showing from 1 Dec 2026
            </span>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => applyDateRange("", "", true)}
                className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===================== ADMIN: REDEMPTIONS TAB ===================== */}
      {isAdmin && activeTab === "redemptions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {["all", "pending", "approved", "paid", "rejected"].map((st) => (
                <button
                  key={st}
                  onClick={() => setRedemptionFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                    redemptionFilter === st
                      ? "bg-gray-900 text-white border-gray-900 dark:bg-emerald-600 dark:border-emerald-600"
                      : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Admins receive real-time alerts whenever a staff member hits 1,000 EP Pts and requests payout.
            </p>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            {redemptions.length === 0 ? (
              <div className="p-10 text-center text-gray-500 dark:text-gray-400">
                No redemption requests found for this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4">Points / Payout</th>
                      <th className="py-3 px-4">Staff Note / UPI</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payout Info</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                    {redemptions.map((r) => (
                      <tr key={r._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td className="py-3 px-4 whitespace-nowrap text-gray-500 dark:text-gray-400">
                          {formatDate(r.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900 dark:text-white">{r.userName}</div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {r.userRole} {r.userPhone ? `· ${r.userPhone}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-base">
                            {r.pointsRequested} Pts
                          </span>
                          <div className="text-xs text-gray-500">₹{r.rupeeValue || r.pointsRequested}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300 max-w-xs space-y-1">
                          {r.paymentMethod && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                r.paymentMethod === "Salary Add-on" || r.paymentMethod === "Payroll"
                                  ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                                  : r.paymentMethod === "Bank Transfer"
                                  ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                              }`}
                            >
                              {r.paymentMethod}
                            </span>
                          )}
                          {r.payoutDetails && (
                            <div className="font-medium text-gray-800 dark:text-gray-200">{r.payoutDetails}</div>
                          )}
                          {r.staffNote ? (
                            <div className="text-gray-500 dark:text-gray-400">{r.staffNote}</div>
                          ) : (
                            !r.paymentMethod && !r.payoutDetails && <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">{renderRedemptionBadge(r.status)}</td>
                        <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300">
                          {r.paymentMethod ? (
                            <div>
                              <span className="font-semibold">{r.paymentMethod}</span>
                              {r.paymentReference ? ` · ${r.paymentReference}` : ""}
                              {r.adminNote && <div className="text-gray-400 italic">{r.adminNote}</div>}
                            </div>
                          ) : (
                            <span className="text-gray-400">Awaiting payout</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          {r.status !== "paid" && r.status !== "rejected" && (
                            <>
                              <button
                                onClick={() => handleOpenProcessModal(r, "paid")}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm"
                              >
                                Mark Paid
                              </button>
                              <button
                                onClick={() => handleOpenProcessModal(r, "rejected")}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 rounded-lg text-xs font-semibold"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {r.status === "paid" && (
                            <button
                              onClick={() => handleOpenProcessModal(r, "paid")}
                              className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-medium"
                            >
                              Edit Ref
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== ADMIN: TEAM WALLETS TAB ===================== */}
      {isAdmin && activeTab === "wallets" && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">Team EP Points Balances</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Staff reaching 1,000 Available Pts are highlighted as ready for payout.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Available Balance</th>
                  <th className="py-3 px-4">Pending Unlock</th>
                  <th className="py-3 px-4">Bonuses / Net</th>
                  <th className="py-3 px-4">Requested / Paid</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                {teamWallets.map((w) => (
                  <tr key={w.userId} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-gray-900 dark:text-white">{w.name}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 capitalize">
                        {w.role} · {w.unlockedOrderCount} unlocked / {w.pendingOrderCount} pending orders
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-bold text-base ${
                            w.canRedeem
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-gray-900 dark:text-white"
                          }`}
                        >
                          {w.availableToRedeem} Pts
                        </span>
                        {w.canRedeem && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            Redeem Ready
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-amber-600 dark:text-amber-400 font-semibold">
                      {w.pendingPoints} Pts
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          w.bonusPoints >= 0
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {w.bonusPoints >= 0 ? `+${w.bonusPoints}` : w.bonusPoints} Pts
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300">
                      <div>Requested: {w.requestedPoints} Pts</div>
                      <div>Paid Out: {w.redeemedPoints} Pts</div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => handleInspectStaff(w)}
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                      <button
                        onClick={() => {
                          setBonusForm((prev) => ({ ...prev, userId: w.userId }));
                          setActiveTab("bonus");
                        }}
                        className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> Bonus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== ADMIN: AWARD BONUS / PENALTY TAB ===================== */}
      {isAdmin && activeTab === "bonus" && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-6 max-w-3xl">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
            Award Flat Milestone Bonus or Compliance Deduction
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-5">
            Separate from per-order linear points: reward Google 5★ Reviews (+25), Monthly Zero-SLA-Breach (+300),
            or New Corporate Partner Onboarding (+500), or log a quality deduction.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
            {bonusPresets.map((preset) => (
              <button
                type="button"
                key={preset.type}
                onClick={() => handleSelectBonusPreset(preset)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  bonusForm.type === preset.type
                    ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-900/20 ring-1 ring-emerald-500"
                    : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-900 dark:text-white">{preset.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      preset.type === "penalty_deduction"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {preset.badge}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <form onSubmit={handleAwardBonus} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Staff Member
                </label>
                <select
                  value={bonusForm.userId}
                  onChange={(e) => setBonusForm((prev) => ({ ...prev, userId: e.target.value }))}
                  required
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                >
                  <option value="">Select staff member...</option>
                  {teamWallets.map((w) => (
                    <option key={w.userId} value={w.userId}>
                      {w.name} ({w.role} · Bal: {w.availableToRedeem} pts)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  EP Points ({bonusForm.type === "penalty_deduction" ? "Will be deducted" : "Will be credited"})
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={bonusForm.points}
                  onChange={(e) => setBonusForm((prev) => ({ ...prev, points: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Entry Title
              </label>
              <input
                type="text"
                required
                value={bonusForm.title}
                onChange={(e) => setBonusForm((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Related Booking ID (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. EP05720"
                  value={bonusForm.bookingId}
                  onChange={(e) => setBonusForm((prev) => ({ ...prev, bookingId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  {bonusForm.type === "bonus_partner"
                    ? "Corporate Partner (Required · MOU + 3 Delivered & Paid Orders)"
                    : "Related Partner ID (Optional)"}
                </label>
                {bonusForm.type === "bonus_partner" && partnerChecks.length > 0 ? (
                  <select
                    value={bonusForm.partnerId}
                    onChange={(e) => setBonusForm((prev) => ({ ...prev, partnerId: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  >
                    <option value="">Select Corporate Partner...</option>
                    {partnerChecks.map((pc) => (
                      <option key={pc.partner._id} value={pc.partner.partnerId}>
                        {pc.partner.name} ({pc.partner.partnerId}) ·{" "}
                        {pc.eligible
                          ? "✅ Eligible"
                          : `❌ ${pc.missingReasons.join(", ")}`}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="e.g. PAT0012"
                    value={bonusForm.partnerId}
                    onChange={(e) => setBonusForm((prev) => ({ ...prev, partnerId: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                )}
              </div>
            </div>

            {bonusForm.type === "bonus_partner" && (() => {
              const selectedCheck = partnerChecks.find(
                (p) =>
                  String(p.partner.partnerId).toLowerCase() === String(bonusForm.partnerId || "").toLowerCase() ||
                  String(p.partner._id) === String(bonusForm.partnerId || "")
              );
              if (!bonusForm.partnerId) {
                return (
                  <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200">
                    Select a Corporate Partner to verify <strong>MOU Signed</strong> and{" "}
                    <strong>≥ 3 Delivered &amp; Paid Orders</strong> before awarding +{walletConfig.bonusPartner} EP Pts.
                  </div>
                );
              }
              if (!selectedCheck) return null;
              return (
                <div
                  className={`p-4 rounded-xl border text-xs space-y-2 ${
                    selectedCheck.eligible && !selectedCheck.alreadyAwarded
                      ? "border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200"
                      : "border-rose-200 bg-rose-50/70 dark:bg-rose-950/20 text-rose-900 dark:text-rose-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm">
                      {selectedCheck.partner.name} ({selectedCheck.partner.partnerId})
                    </span>
                    <button
                      type="button"
                      disabled={togglingMouId === selectedCheck.partner._id}
                      onClick={() => handleTogglePartnerMou(selectedCheck.partner._id, !selectedCheck.mouOk)}
                      className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                        selectedCheck.mouOk
                          ? "bg-white dark:bg-gray-800 border-emerald-300 text-emerald-700"
                          : "bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {togglingMouId === selectedCheck.partner._id
                        ? "Updating..."
                        : selectedCheck.mouOk
                          ? "MOU Signed ✅ (Click to unmark)"
                          : "Mark MOU Signed"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-3 font-semibold">
                    <span>
                      1. MOU Status: {selectedCheck.mouOk ? "✅ Signed" : "❌ Not Signed"}
                    </span>
                    <span>
                      2. Delivered &amp; Paid Orders:{" "}
                      {selectedCheck.ordersOk
                        ? `✅ ${selectedCheck.deliveredAndPaidOrders}/${selectedCheck.requiredDeliveredPaidOrders}`
                        : `❌ ${selectedCheck.deliveredAndPaidOrders}/${selectedCheck.requiredDeliveredPaidOrders} (Delivered total: ${selectedCheck.deliveredOrders})`}
                    </span>
                    {selectedCheck.alreadyAwarded && (
                      <span className="text-rose-700 font-bold">
                        ⚠️ Bonus already awarded to {selectedCheck.priorBonus?.userName}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Verification Note / Reason
              </label>
              <textarea
                rows={2}
                placeholder="Screenshot verified / monthly SLA sheet / partner contract..."
                value={bonusForm.notes}
                onChange={(e) => setBonusForm((prev) => ({ ...prev, notes: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingBonus}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm disabled:opacity-60"
            >
              {savingBonus
                ? "Recording..."
                : bonusForm.type === "penalty_deduction"
                  ? "Record Deduction"
                  : "Credit Bonus Points"}
            </button>
          </form>
        </div>
      )}

      {/* ===================== ADMIN: ADJUST POINTS & RULES TAB ===================== */}
      {isAdmin && activeTab === "settings" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-emerald-600" />
                  Increase / Decrease EP Points Rate &amp; Rules
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Adjust order point payout rate, minimum/maximum limits, role splits, milestone bonuses, and hidden margin caps.
                  {walletConfig.updatedByName && walletConfig.updatedAt && (
                    <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      · Last updated by {walletConfig.updatedByName} on {formatDate(walletConfig.updatedAt)}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigForm(DEFAULT_CONFIG)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
            </div>

            {/* Live Order Points Preview Strip */}
            <div className="mb-6 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Live Rate Preview (Before Save)
                </span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  1 EP Pt per ₹{configForm.rupeesPerPoint || 50} ={" "}
                  {(100 / Math.max(5, Number(configForm.rupeesPerPoint) || 50)).toFixed(2)}% of order
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[1000, 1500, 2000, 5000].map((amt) => (
                  <div
                    key={amt}
                    className="bg-white dark:bg-gray-900/70 rounded-lg px-3 py-2 border border-emerald-100 dark:border-emerald-900/60"
                  >
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">Order ₹{amt.toLocaleString("en-IN")}</div>
                    <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                      {computeOrderPreview(amt, configForm)} Pts{" "}
                      <span className="text-xs font-medium text-gray-500">
                        (₹{computeOrderPreview(amt, configForm)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-6">
              {/* Quick Rate Presets + Stepper */}
              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                      Order Point Rate (₹ needed to earn 1 EP Point)
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Lower ₹/pt = MORE points earned per order · Higher ₹/pt = FEWER points earned per order
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Lower (1% · ₹100/pt)", val: 100 },
                      { label: "Standard (2% · ₹50/pt)", val: 50 },
                      { label: "Boost (2.5% · ₹40/pt)", val: 40 },
                      { label: "High (4% · ₹25/pt)", val: 25 },
                    ].map((p) => (
                      <button
                        type="button"
                        key={p.val}
                        onClick={() => setConfigForm((prev) => ({ ...prev, rupeesPerPoint: p.val }))}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                          Number(configForm.rupeesPerPoint) === p.val
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:bg-gray-100"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 max-w-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setConfigForm((prev) => ({
                        ...prev,
                        rupeesPerPoint: Math.max(5, Number(prev.rupeesPerPoint || 50) - 5),
                      }))
                    }
                    className="p-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-100 text-gray-700 dark:text-gray-200"
                    title="Decrease ₹/pt (Increase points earned)"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="flex-1 relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500">₹</span>
                    <input
                      type="number"
                      min={5}
                      required
                      value={configForm.rupeesPerPoint}
                      onChange={(e) => setConfigForm((prev) => ({ ...prev, rupeesPerPoint: Number(e.target.value) }))}
                      className="w-full pl-7 pr-12 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">/ 1 pt</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setConfigForm((prev) => ({
                        ...prev,
                        rupeesPerPoint: Number(prev.rupeesPerPoint || 50) + 5,
                      }))
                    }
                    className="p-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-100 text-gray-700 dark:text-gray-200"
                    title="Increase ₹/pt (Decrease points earned)"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Order Caps & Redemption */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Min Eligible Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={configForm.minEligibleOrderAmount}
                    onChange={(e) =>
                      setConfigForm((prev) => ({ ...prev, minEligibleOrderAmount: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Max EP Points Cap / Order
                  </label>
                  <input
                    type="number"
                    min={10}
                    required
                    value={configForm.maxOrderPoints}
                    onChange={(e) => setConfigForm((prev) => ({ ...prev, maxOrderPoints: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Min Wallet Redeem Threshold (Pts)
                  </label>
                  <input
                    type="number"
                    min={50}
                    required
                    value={configForm.walletRedeemThreshold}
                    onChange={(e) =>
                      setConfigForm((prev) => ({ ...prev, walletRedeemThreshold: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              </div>

              {/* Role Distribution Split */}
              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Role Share Distribution (Must sum to 100%)
                  </h3>
                  {(() => {
                    const sum =
                      Number(configForm.leadConversionPercent || 0) +
                      Number(configForm.packingDispatchPercent || 0) +
                      Number(configForm.trackingDeliveryPercent || 0);
                    return (
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          Math.abs(sum - 100) <= 0.01
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        Total: {sum}%
                      </span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                      Lead &amp; Conversion % (50/50 if split)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={configForm.leadConversionPercent}
                      onChange={(e) =>
                        setConfigForm((prev) => ({ ...prev, leadConversionPercent: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                      Packing &amp; Dispatch %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={configForm.packingDispatchPercent}
                      onChange={(e) =>
                        setConfigForm((prev) => ({ ...prev, packingDispatchPercent: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                      Tracking &amp; Delivery %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={configForm.trackingDeliveryPercent}
                      onChange={(e) =>
                        setConfigForm((prev) => ({ ...prev, trackingDeliveryPercent: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Milestone Flat Bonus Defaults */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    5★ Google Review Bonus (Pts)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={configForm.bonusReview}
                    onChange={(e) => setConfigForm((prev) => ({ ...prev, bonusReview: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Monthly Zero-SLA Bonus (Pts)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={configForm.bonusSla}
                    onChange={(e) => setConfigForm((prev) => ({ ...prev, bonusSla: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    New Corporate Partner Bonus (Pts)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={configForm.bonusPartner}
                    onChange={(e) => setConfigForm((prev) => ({ ...prev, bonusPartner: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              </div>

              {/* Hidden Margin Guardrail (Admin Only) */}
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-600" />
                    Confidential Net Margin Guardrail (Hidden from Staff)
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-amber-900 dark:text-amber-300 mb-1">
                      Min Net Margin % Required (Below = 0 Pts)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      required
                      value={configForm.minNetMarginPercent}
                      onChange={(e) =>
                        setConfigForm((prev) => ({ ...prev, minNetMarginPercent: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-amber-300 dark:border-amber-700 rounded-lg text-sm bg-white dark:bg-gray-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-amber-900 dark:text-amber-300 mb-1">
                      Max Profit Share Cap (% of Net Profit)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={80}
                      required
                      value={configForm.netMarginCapPercent}
                      onChange={(e) =>
                        setConfigForm((prev) => ({ ...prev, netMarginCapPercent: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-amber-300 dark:border-amber-700 rounded-lg text-sm bg-white dark:bg-gray-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm disabled:opacity-60"
                >
                  {savingConfig ? "Saving..." : "Save Point Rules"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== INFORMATION & ELIGIBILITY TAB ===================== */}
      {activeTab === "info" && (
        <div className="space-y-6">
          {/* Top How-It-Works Summary */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-lg">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider font-bold text-emerald-400">
                  <Info className="w-4 h-4" /> EP Points Guide
                </span>
                <h2 className="text-xl sm:text-2xl font-bold mt-1">
                  How EP Points Work &amp; When You Earn Them
                </h2>
                <p className="text-sm text-slate-300 mt-1 max-w-2xl">
                  1 EP Point equals <span className="font-bold text-white">₹1.00</span>. All incentives up to <span className="font-bold text-amber-300">30 Nov 2026 have been paid</span>; EP Wallet shows orders from{" "}
                  <span className="font-bold text-emerald-400">1 Dec 2026 onwards</span>. Points unlock after Delivery, Payment &amp; Admin Verification and redeem at{" "}
                  <span className="font-bold text-emerald-400">
                    {Number(walletConfig.walletRedeemThreshold || 1000).toLocaleString()} Unlocked EP Pts
                  </span>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
              <div className="bg-white/10 rounded-xl p-3.5">
                <div className="text-[11px] uppercase text-slate-300 font-semibold">Earning Rate</div>
                <div className="text-lg font-extrabold text-emerald-400 mt-0.5">
                  1 Pt / ₹{walletConfig.rupeesPerPoint}
                </div>
                <div className="text-[11px] text-slate-300">
                  {(100 / Math.max(5, Number(walletConfig.rupeesPerPoint) || 50)).toFixed(2).replace(/\.00$/, "")}% smooth scale
                </div>
              </div>
              <div className="bg-white/10 rounded-xl p-3.5">
                <div className="text-[11px] uppercase text-slate-300 font-semibold">Order Limits</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  ₹{walletConfig.minEligibleOrderAmount}+
                </div>
                <div className="text-[11px] text-slate-300">
                  Max {walletConfig.maxOrderPoints} pts / order
                </div>
              </div>
              <div className="bg-white/10 rounded-xl p-3.5">
                <div className="text-[11px] uppercase text-slate-300 font-semibold">Role Split</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  {walletConfig.leadConversionPercent}% / {walletConfig.packingDispatchPercent}% / {walletConfig.trackingDeliveryPercent}%
                </div>
                <div className="text-[11px] text-slate-300">Lead · Dispatch · Tracking</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3.5">
                <div className="text-[11px] uppercase text-slate-300 font-semibold">Wallet Redeem</div>
                <div className="text-lg font-extrabold text-emerald-400 mt-0.5">
                  {Number(walletConfig.walletRedeemThreshold || 1000).toLocaleString()} Pts
                </div>
                <div className="text-[11px] text-slate-300">Instant Alert to Admin</div>
              </div>
            </div>
          </div>

          {/* Interactive Order Points Estimator */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Calculator className="w-5 h-5 text-emerald-600" />
                Live Points Estimator
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simSplitLeadHandled}
                  onChange={(e) => setSimSplitLeadHandled(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                Lead &amp; Handled by are two different staff (50/50 split)
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs font-semibold text-gray-500 uppercase">
                  Enter Order Value (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={simAmount}
                  onChange={(e) => setSimAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-xl text-base font-bold dark:bg-gray-700 dark:text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[250, 500, 1000, 1500, 2000, 5000].map((amt) => (
                    <button
                      type="button"
                      key={amt}
                      onClick={() => setSimAmount(amt)}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-emerald-50 text-xs font-semibold text-gray-700 dark:text-gray-200"
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const totalPts = computeOrderPreview(simAmount, walletConfig);
                const leadTotal = Math.round(totalPts * (walletConfig.leadConversionPercent / 100));
                const dispatchPts = Math.round(totalPts * (walletConfig.packingDispatchPercent / 100));
                const trackingPts = Math.max(0, totalPts - leadTotal - dispatchPts);
                return (
                  <div className="md:col-span-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Total Pool</div>
                      <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300">{totalPts} Pts</div>
                      <div className="text-[11px] text-emerald-600">₹{totalPts}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
                      <div className="text-[11px] font-semibold text-gray-500">
                        {simSplitLeadHandled ? "Lead / Handled (50/50)" : `Lead & Handled (${walletConfig.leadConversionPercent}%)`}
                      </div>
                      <div className="text-lg font-bold text-gray-900 dark:text-white">
                        {simSplitLeadHandled ? `${Math.round(leadTotal / 2)} + ${Math.round(leadTotal / 2)}` : leadTotal} Pts
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
                      <div className="text-[11px] font-semibold text-gray-500">Dispatch ({walletConfig.packingDispatchPercent}%)</div>
                      <div className="text-lg font-bold text-gray-900 dark:text-white">{dispatchPts} Pts</div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
                      <div className="text-[11px] font-semibold text-gray-500">Tracking ({walletConfig.trackingDeliveryPercent}%)</div>
                      <div className="text-lg font-bold text-gray-900 dark:text-white">{trackingPts} Pts</div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Step-by-Step Order Incentive Lifecycle (Visible to Everyone) */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
            <div className="mb-4">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Unlock className="w-5 h-5 text-emerald-600" />
                How an Order Becomes Eligible &amp; Unlocks Points into Your Wallet
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Every eligible order moves through these 4 mandatory stages before EP Points unlock for redemption:
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 relative">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold mb-2">
                  1
                </span>
                <h4 className="text-sm font-bold text-gray-900 dark:text-white">Booked &amp; Role Assigned</h4>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  Eligible order (≥ ₹{walletConfig.minEligibleOrderAmount}, non-Partner) has your name in{" "}
                  <strong>Lead by, Handled by, Dispatch by,</strong> or <strong>Tracking by</strong>. Points appear as{" "}
                  <span className="font-semibold text-amber-600">Pending Unlock</span>.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 relative">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold mb-2">
                  2
                </span>
                <h4 className="text-sm font-bold text-gray-900 dark:text-white">Order Delivered</h4>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  Shipment is successfully delivered to the receiver and order status reaches{" "}
                  <span className="font-semibold text-blue-600 dark:text-blue-400">Delivered</span> (Cancelled / RTO / Returned orders drop to 0 pts).
                </p>
              </div>

              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 relative">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-bold mb-2">
                  3
                </span>
                <h4 className="text-sm font-bold text-gray-900 dark:text-white">Paid Successfully</h4>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  Customer payment is collected in full and the booking payment status is marked{" "}
                  <span className="font-semibold text-teal-600 dark:text-teal-400">Paid</span> (unpaid or partial orders stay locked).
                </p>
              </div>

              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 relative">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold mb-2">
                  4
                </span>
                <h4 className="text-sm font-bold text-emerald-800 dark:text-emerald-300">Admin Verified → Unlocked</h4>
                <p className="text-xs text-emerald-900/80 dark:text-emerald-200/90 mt-1">
                  Once Admin completes order verification, points automatically <strong>Unlock</strong> into{" "}
                  <strong>Available to Redeem</strong>! Hit{" "}
                  <strong>{Number(walletConfig.walletRedeemThreshold || 1000).toLocaleString()} pts</strong> to request payout.
                </p>
              </div>
            </div>
          </div>

          {/* When Eligible vs When Not Eligible */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Eligible */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 p-6 shadow-sm">
              <h3 className="text-base font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2 mb-4">
                <ShieldCheck className="w-5 h-5" />
                When You ARE Eligible ✅
              </h3>
              <ul className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
                <li className="flex items-start gap-2.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Direct / CRM / Manual Orders ≥ ₹{walletConfig.minEligibleOrderAmount}</strong> where your name is assigned in{" "}
                    <em>Lead by, Handled by, Dispatch by, or Tracking by</em>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Abandoned Website Quote Leads</strong> followed up and converted with a linked Lead ID or Sales/Handling agent.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Unlock Condition:</strong> Points show as <em>Pending</em> right after booking and{" "}
                    <strong>unlock for redemption</strong> as soon as the shipment is <strong>Delivered</strong>, payment is{" "}
                    <strong>Paid</strong>, and order verification is completed.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Separate Milestone Bonuses:</strong> Verified 5★ Google Review (<strong>+{walletConfig.bonusReview} pts</strong>),
                    Monthly Zero-SLA-Breach (<strong>+{walletConfig.bonusSla} pts</strong>), and New Corporate Partner Onboarding (
                    <strong>+{walletConfig.bonusPartner} pts</strong> — eligible once <strong>MOU is signed</strong> AND at least{" "}
                    <strong>3 orders</strong> from that partner are <strong>Delivered &amp; Paid</strong>).
                  </span>
                </li>
              </ul>
            </div>

            {/* Not Eligible */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-rose-200 dark:border-rose-800/60 p-6 shadow-sm">
              <h3 className="text-base font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2 mb-4">
                <ShieldAlert className="w-5 h-5" />
                When You Are NOT Eligible ❌ (0 Pts / Forfeited)
              </h3>
              <ul className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
                <li className="flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Partner / Corporate Vendor Orders:</strong> Orders booked under a Partner Account, Vendor ID, or Partner API earn{" "}
                    <strong>0 EP Points</strong> (even if internal staff roles are filled).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Direct Self-Checkout Website Orders:</strong> Website bookings placed directly by the customer without a linked Lead or Sales/Handling agent.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Cancelled, RTO, or Returned Shipments</strong> and bookings below <strong>₹{walletConfig.minEligibleOrderAmount}</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>
                    <strong>Packing / Weight Penalty &amp; Same-Day Split Orders:</strong> If packing/weight dispute penalty is flagged on a booking,{" "}
                    <strong>Dispatch ({walletConfig.packingDispatchPercent}%)</strong> points are forfeited. Split orders for the same sender + receiver on the same day share the{" "}
                    <strong>{walletConfig.maxOrderPoints} pt</strong> cap.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Admin-only Confidential Margin Calculation & Ineligibility Guide */}
          {isAdmin && (() => {
            const totalAmt = Math.max(0, Number(adminSimTotal) || 0);
            const expAmt = Math.max(0, Number(adminSimExpenses) || 0);
            const taxDeduction = adminSimExcludeGst ? Math.round(totalAmt - totalAmt / 1.18) : 0;
            const effectiveRev = Math.max(0, totalAmt - taxDeduction);
            const rawPts = computeOrderPreview(totalAmt, walletConfig);
            const netProfit = Math.round((effectiveRev - expAmt) * 100) / 100;
            const marginPct = effectiveRev > 0 ? Math.round((netProfit / effectiveRev) * 1000) / 10 : 0;
            const minMargin = Number(walletConfig.minNetMarginPercent ?? 10);
            const capPct = Number(walletConfig.netMarginCapPercent ?? 15);
            const maxByMargin = Math.floor(Math.max(0, netProfit) * (capPct / 100));

            let outcomeLabel = "Ineligible (Below Min Order)";
            let outcomeTone = "rose";
            let finalPts = 0;

            if (totalAmt >= Number(walletConfig.minEligibleOrderAmount ?? 300)) {
              if (expAmt <= 0) {
                outcomeLabel = "Pending Cost Log (Expenses must be > ₹0)";
                outcomeTone = "amber";
                finalPts = rawPts;
              } else if (netProfit <= 0 || marginPct < minMargin) {
                outcomeLabel = `Not Eligible (Margin ${marginPct}% < ${minMargin}% → 0 Pts)`;
                outcomeTone = "rose";
                finalPts = 0;
              } else if (maxByMargin < rawPts) {
                outcomeLabel = `Capped by ${capPct}% Net Profit Guardrail (${maxByMargin} pts vs raw ${rawPts} pts)`;
                outcomeTone = "amber";
                finalPts = maxByMargin;
              } else {
                outcomeLabel = `Eligible Full Points (${marginPct}% healthy margin)`;
                outcomeTone = "emerald";
                finalPts = rawPts;
              }
            }

            const sampleBase = 2000;
            const sampleRaw = computeOrderPreview(sampleBase, walletConfig);
            const ex1Profit = sampleBase - 1850;
            const ex1Margin = ((ex1Profit / sampleBase) * 100).toFixed(1);
            const ex2Profit = sampleBase - 1750;
            const ex2Margin = ((ex2Profit / sampleBase) * 100).toFixed(1);
            const ex2Cap = Math.floor(ex2Profit * (capPct / 100));
            const ex3Profit = sampleBase - 1200;
            const ex3Margin = ((ex3Profit / sampleBase) * 100).toFixed(1);

            return (
              <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      <Lock className="w-3.5 h-3.5" /> Admin-Only Confidential Calculation (Hidden from Staff)
                    </span>
                    <h3 className="text-lg font-bold text-amber-950 dark:text-amber-100 mt-1">
                      How Margin Guardrail &amp; Ineligibility (&lt;{minMargin}% Margin) Are Calculated
                    </h3>
                  </div>
                </div>

                {/* Exact Step-by-Step Formula */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-amber-950 dark:text-amber-100">
                  <div className="bg-white/80 dark:bg-gray-900/60 border border-amber-200/80 dark:border-amber-800/50 rounded-xl p-4 space-y-2">
                    <div className="font-bold text-sm text-amber-900 dark:text-amber-200">Calculation Formula</div>
                    <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                      <li>
                        <strong>Raw Points:</strong> <code>min({walletConfig.maxOrderPoints}, round(Amount ÷ ₹{walletConfig.rupeesPerPoint}))</code>
                      </li>
                      <li>
                        <strong>Effective Revenue:</strong> <code>TotalAmount − Tax</code>{" "}
                        <span className="text-amber-700 dark:text-amber-300">(strips 18% GST when <em>Without GST</em> mode is set)</span>
                      </li>
                      <li>
                        <strong>Net Profit:</strong> <code>Effective Revenue − Shipment Total Expenses</code>
                      </li>
                      <li>
                        <strong>Net Margin %:</strong> <code>(Net Profit ÷ Effective Revenue) × 100</code>
                      </li>
                      <li className="text-rose-700 dark:text-rose-300 font-semibold">
                        <strong>Ineligible Rule:</strong> If <code>Net Profit ≤ 0</code> OR <code>Net Margin % &lt; {minMargin}%</code> →{" "}
                        <strong>0 EP Points</strong> (automatically marked Ineligible).
                      </li>
                      <li>
                        <strong>Profit Share Cap:</strong> When margin ≥ <strong>{minMargin}%</strong>, order pool is capped at{" "}
                        <code>floor(Net Profit × {capPct}%)</code> (company keeps ≥ <strong>{100 - capPct}%</strong> profit).
                      </li>
                    </ol>
                  </div>

                  {/* Worked Examples Table */}
                  <div className="bg-white/80 dark:bg-gray-900/60 border border-amber-200/80 dark:border-amber-800/50 rounded-xl p-4 overflow-x-auto">
                    <div className="font-bold text-sm text-amber-900 dark:text-amber-200 mb-2">
                      Examples on a ₹2,000 Order (Raw Pool = {sampleRaw} Pts)
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                          <th className="py-1.5 pr-2">Cost Logged</th>
                          <th className="py-1.5 pr-2">Net Profit / Margin</th>
                          <th className="py-1.5">Final EP Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100 dark:divide-amber-900/40">
                        <tr>
                          <td className="py-2 pr-2 font-medium">₹1,850</td>
                          <td className="py-2 pr-2">₹{ex1Profit} ({ex1Margin}%)</td>
                          <td className="py-2 font-bold text-rose-600">
                            0 Pts ❌ (&lt;{minMargin}% margin)
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-2 font-medium">₹1,750</td>
                          <td className="py-2 pr-2">₹{ex2Profit} ({ex2Margin}%)</td>
                          <td className="py-2 font-bold text-amber-700 dark:text-amber-300">
                            {Math.min(sampleRaw, ex2Cap)} Pts ⚠️ (capped at {capPct}% of ₹{ex2Profit})
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-2 font-medium">₹1,200</td>
                          <td className="py-2 pr-2">₹{ex3Profit} ({ex3Margin}%)</td>
                          <td className="py-2 font-bold text-emerald-600">
                            {Math.min(sampleRaw, Math.floor(ex3Profit * (capPct / 100)))} Pts ✅ (Full points)
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Interactive Admin Margin Check Simulator */}
                <div className="bg-white/90 dark:bg-gray-900/70 border border-amber-200 dark:border-amber-800/60 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase">
                      Test Margin Guardrail on Any Order
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adminSimExcludeGst}
                        onChange={(e) => setAdminSimExcludeGst(e.target.checked)}
                        className="rounded text-amber-600"
                      />
                      Without GST Mode (strip 18% GST from revenue)
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                        Order Total (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={adminSimTotal}
                        onChange={(e) => setAdminSimTotal(e.target.value)}
                        className="w-full px-3 py-1.5 border border-amber-300 dark:border-amber-700 rounded-lg text-sm font-bold dark:bg-gray-800 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                        Shipment Expenses (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={adminSimExpenses}
                        onChange={(e) => setAdminSimExpenses(e.target.value)}
                        className="w-full px-3 py-1.5 border border-amber-300 dark:border-amber-700 rounded-lg text-sm font-bold dark:bg-gray-800 dark:text-white"
                      />
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-gray-800 border border-amber-200 dark:border-amber-700 text-xs">
                      <div className="text-gray-500 dark:text-gray-400">Net Profit / Margin</div>
                      <div className="font-bold text-gray-900 dark:text-white">
                        ₹{netProfit.toLocaleString("en-IN")} ({marginPct}%)
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-lg border text-xs ${
                        outcomeTone === "rose"
                          ? "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
                          : outcomeTone === "amber"
                            ? "bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-200"
                            : "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
                      }`}
                    >
                      <div className="font-extrabold text-sm">{finalPts} EP Pts</div>
                      <div className="text-[11px]">{outcomeLabel}</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ===================== STAFF WALLET / INSPECTED WALLET VIEW ===================== */}
      {activeTab === "my-wallet" && wallet && (
        <div className="space-y-6">
          {/* Inspected User Banner (for Admin) */}
          {isAdmin && inspectedUser && (
            <div className="flex items-center justify-between bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700 px-4 py-3 rounded-xl">
              <div className="text-sm font-medium text-indigo-900 dark:text-indigo-200">
                Inspecting Wallet Ledger for <span className="font-bold">{inspectedUser.name}</span> ({inspectedUser.role})
              </div>
              <button
                onClick={() => {
                  setInspectedUser(null);
                  setActiveTabState("wallets");
                  syncSearchParams({ tab: "wallets", userId: null });
                }}
                className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
              >
                Back to Team Wallets
              </button>
            </div>
          )}

          {/* Wallet Hero Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Available Balance + 1000-pt Progress */}
            <div className="md:col-span-2 bg-gradient-to-br from-emerald-600 to-teal-700 rounded-2xl p-6 text-white shadow-lg flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider font-semibold text-emerald-100">
                    <Coins className="w-4 h-4" /> Available to Redeem
                  </span>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-4xl font-extrabold">{availablePts}</span>
                    <span className="text-base font-semibold text-emerald-100">EP Points</span>
                    <span className="text-sm text-emerald-200">(₹{availablePts})</span>
                  </div>
                  {wallet.periodFiltered && (
                    <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-black/20 text-xs font-semibold text-emerald-50">
                      <span>
                        Period Unlocked ({startDate || "Start"} → {endDate || "Today"}):{" "}
                        <strong>{wallet.totalUnlockedPoints} Pts</strong>
                      </span>
                      <span>·</span>
                      <span>Orders: {wallet.unlockedOrderCount} unlocked</span>
                    </div>
                  )}
                </div>

                {!isAdmin && (
                  <button
                    onClick={() => {
                      setRedeemPoints(Math.max(threshold, availablePts));
                      setShowRedeemModal(true);
                    }}
                    disabled={!wallet.canRedeem}
                    className={`px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-md ${
                      wallet.canRedeem
                        ? "bg-white text-emerald-700 hover:bg-emerald-50 active:scale-95"
                        : "bg-white/20 text-white/70 cursor-not-allowed"
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    {wallet.canRedeem
                      ? "Redeem Now"
                      : `Need ${Math.max(0, threshold - availablePts)} more pts`}
                  </button>
                )}
              </div>

              {/* Milestone Bar */}
              <div className="mt-6">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-100 mb-1.5">
                  <span>Progress to {threshold.toLocaleString()} EP Pt Redemption Milestone</span>
                  <span>{progressPct}%</span>
                </div>
                <div className="w-full h-2.5 bg-black/25 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-white rounded-full transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Pending + Redeemed Summary */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase text-gray-400">Pending Unlock</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                    {wallet.orderPendingPoints}
                  </span>
                  <span className="text-xs text-gray-500">EP Pts ({wallet.pendingOrderCount} orders)</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Unlocks after Delivery + Payment + Verification
                </p>
              </div>

              <div className="pt-3 border-t border-gray-100 dark:border-gray-700 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-gray-400 block">Requested</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 text-sm">
                    {wallet.requestedPendingPoints} Pts
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block">Total Paid Out</span>
                  <span className="font-bold text-gray-900 dark:text-white text-sm">
                    ₹{wallet.redeemedPaidPoints}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Sub-Tabs for Ledger */}
          <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-700 pb-2">
            {[
              { id: "orders", label: `Order Points (${wallet.orderItems?.length || 0})` },
              { id: "bonuses", label: `Bonuses & Deductions (${wallet.transactions?.length || 0})` },
              { id: "redemptions", label: `Redemption History (${wallet.redemptions?.length || 0})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setMySubTab(tab.id)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  mySubTab === tab.id
                    ? "bg-gray-900 text-white dark:bg-emerald-600"
                    : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Ledger Tables */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            {mySubTab === "orders" && (
              <div>
                <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: "all", label: `All (${wallet.orderItems.length})` },
                      { id: "unlocked", label: `Unlocked (${wallet.orderItems.filter((i) => i.lockState === "unlocked").length})` },
                      { id: "pending", label: `Pending (${wallet.orderItems.filter((i) => i.lockState === "pending").length})` },
                      {
                        id: "zero",
                        label: `0 Pts / Reasons (${wallet.orderItems.filter((i) => i.points <= 0 || i.lockState === "ineligible" || i.lockState === "forfeited").length})`,
                      },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOrdersFilter(f.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                          ordersFilter === f.id
                            ? "bg-gray-900 text-white border-gray-900 dark:bg-emerald-600 dark:border-emerald-600"
                            : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-gray-500 dark:text-gray-400">
                    Every assigned order shows its exact reason if 0 Pts or Pending.
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Booking ID</th>
                        <th className="py-3 px-4">Your Role(s)</th>
                        <th className="py-3 px-4">Order Value</th>
                        <th className="py-3 px-4">EP Points</th>
                        <th className="py-3 px-4">Status / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                      {(() => {
                        const filtered = wallet.orderItems.filter((item) => {
                          if (ordersFilter === "unlocked") return item.lockState === "unlocked";
                          if (ordersFilter === "pending") return item.lockState === "pending";
                          if (ordersFilter === "zero") {
                            return item.points <= 0 || item.lockState === "ineligible" || item.lockState === "forfeited";
                          }
                          return true;
                        });
                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan="6" className="py-10 text-center text-gray-500">
                                No orders matching this filter.
                              </td>
                            </tr>
                          );
                        }
                        return filtered.map((item, idx) => (
                          <tr key={`${item.bookingId}-${idx}`} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                            <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(item.date)}</td>
                            <td className="py-3 px-4 font-semibold">
                              {item.bookingId ? (
                                <Link
                                  to={`/bookings/${item.bookingObjectId || item.bookingId}`}
                                  state={{ from: `${location.pathname}${location.search}` }}
                                  className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                                  title="Open Booking Details"
                                >
                                  {item.bookingId}
                                  <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                                </Link>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300">{item.roles}</td>
                            <td className="py-3 px-4">₹{(item.orderValue || 0).toLocaleString("en-IN")}</td>
                            <td
                              className={`py-3 px-4 font-bold ${
                                item.points > 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-gray-400 dark:text-gray-500"
                              }`}
                            >
                              {item.points} Pts
                            </td>
                            <td className="py-3 px-4">{renderLockBadge(item.lockState, item.lockReason)}</td>
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {mySubTab === "bonuses" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Title</th>
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Notes</th>
                      <th className="py-3 px-4 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                    {wallet.transactions.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="py-10 text-center text-gray-500">
                          No flat bonuses or deductions yet.
                        </td>
                      </tr>
                    ) : (
                      wallet.transactions.map((tx) => (
                        <tr key={tx._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                          <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(tx.createdAt)}</td>
                          <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">{tx.title}</td>
                          <td className="py-3 px-4 text-xs text-gray-500">
                            {tx.bookingId ? (
                              <Link
                                to={`/bookings/${tx.bookingId}`}
                                state={{ from: `${location.pathname}${location.search}` }}
                                className="text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-1"
                                title="Open Booking Details"
                              >
                                {tx.bookingId}
                                <ArrowUpRight className="w-3 h-3 opacity-70" />
                              </Link>
                            ) : (
                              tx.partnerId || "—"
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300">{tx.notes || "—"}</td>
                          <td
                            className={`py-3 px-4 text-right font-bold ${
                              tx.points >= 0 ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {tx.points >= 0 ? `+${tx.points}` : tx.points} Pts
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {mySubTab === "redemptions" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 font-semibold">
                      <th className="py-3 px-4">Requested Date</th>
                      <th className="py-3 px-4">Points (₹)</th>
                      <th className="py-3 px-4">Method &amp; Note</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payout Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                    {wallet.redemptions.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="py-10 text-center text-gray-500">
                          No redemption requests submitted yet.
                        </td>
                      </tr>
                    ) : (
                      wallet.redemptions.map((r) => (
                        <tr key={r._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                          <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(r.createdAt)}</td>
                          <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                            {r.pointsRequested} Pts (₹{r.rupeeValue || r.pointsRequested})
                          </td>
                          <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300 space-y-1">
                            {r.paymentMethod && (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  r.paymentMethod === "Salary Add-on" || r.paymentMethod === "Payroll"
                                    ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                                    : r.paymentMethod === "Bank Transfer"
                                    ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                                }`}
                              >
                                {r.paymentMethod}
                              </span>
                            )}
                            {r.payoutDetails && <div className="font-medium">{r.payoutDetails}</div>}
                            {r.staffNote && <div className="text-gray-500">{r.staffNote}</div>}
                            {!r.paymentMethod && !r.payoutDetails && !r.staffNote && "—"}
                          </td>
                          <td className="py-3 px-4">{renderRedemptionBadge(r.status)}</td>
                          <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-300">
                            {r.paymentMethod ? `${r.paymentMethod}${r.paymentReference ? ` · ${r.paymentReference}` : ""}` : "Pending"}
                            {r.adminNote && <div className="text-gray-400 italic">{r.adminNote}</div>}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== STAFF REDEEM MODAL ===================== */}
      {showRedeemModal && wallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-emerald-600" />
              Request EP Points Redemption
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Available Unlocked Balance: <span className="font-bold text-emerald-600">{wallet.availableToRedeem} Pts</span>{" "}
              (Minimum {threshold} Pts)
            </p>

            <form onSubmit={handleRequestRedeem} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Points to Redeem (1 Pt = ₹1)
                </label>
                <input
                  type="number"
                  min={threshold}
                  max={wallet.availableToRedeem}
                  required
                  value={redeemPoints}
                  onChange={(e) => setRedeemPoints(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-bold dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                  Redemption Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: "UPI", label: "UPI", sub: "Instant transfer" },
                    { value: "Bank Transfer", label: "Bank Transfer", sub: "NEFT / IMPS" },
                    { value: "Salary Add-on", label: "Salary Add-on", sub: "In monthly pay" },
                  ].map((opt) => {
                    const active = redeemMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setRedeemMethod(opt.value);
                          setPayoutDetails("");
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 ring-2 ring-emerald-500/20"
                            : "border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                        }`}
                      >
                        <div className={`text-xs font-bold ${active ? "text-emerald-700 dark:text-emerald-300" : "text-gray-800 dark:text-gray-200"}`}>
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">{opt.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {redeemMethod === "UPI" && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Your UPI ID / GPay / PhonePe Number
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 9876543210@ybl or name@okicici"
                    value={payoutDetails}
                    onChange={(e) => setPayoutDetails(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              )}

              {redeemMethod === "Bank Transfer" && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Bank Account / IFSC Details (Optional if already on HR profile)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Use saved HR bank A/C or A/C No + IFSC"
                    value={payoutDetails}
                    onChange={(e) => setPayoutDetails(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                  />
                </div>
              )}

              {redeemMethod === "Salary Add-on" && (
                <div className="rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 px-3 py-2.5 text-xs text-violet-800 dark:text-violet-300">
                  <strong>Salary Add-on:</strong> When Admin makes your monthly salary slip, this redemption will be automatically fetched into your salary payout and marked Paid.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Additional Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Any message for Admin..."
                  value={staffNote}
                  onChange={(e) => setStaffNote(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRedeemModal(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRedeem}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg shadow-sm disabled:opacity-60"
                >
                  {submittingRedeem ? "Submitting..." : "Send Alert to Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== ADMIN PROCESS REDEMPTION MODAL ===================== */}
      {processingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">
              Process Redemption — {processingItem.userName}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Amount: <span className="font-bold text-emerald-600">{processingItem.pointsRequested} EP Pts (₹{processingItem.rupeeValue || processingItem.pointsRequested})</span>
            </p>

            <form onSubmit={handleSaveProcess} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Status
                </label>
                <select
                  value={processForm.status}
                  onChange={(e) => setProcessForm((prev) => ({ ...prev, status: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                >
                  <option value="approved">Approved (Ready to Pay)</option>
                  <option value="paid">Paid (Settled)</option>
                  <option value="rejected">Rejected (Return Points to Wallet)</option>
                </select>
              </div>

              {processForm.status !== "rejected" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                      Payment Method
                    </label>
                    <select
                      value={processForm.paymentMethod}
                      onChange={(e) => setProcessForm((prev) => ({ ...prev, paymentMethod: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Salary Add-on">Salary Add-on (Auto-fetch in Payroll)</option>
                      <option value="Payroll">Payroll / Monthly Salary</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                      Transaction / UTR Reference
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. UTR423890123 / Jan Salary"
                      value={processForm.paymentReference}
                      onChange={(e) => setProcessForm((prev) => ({ ...prev, paymentReference: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Admin Note
                </label>
                <input
                  type="text"
                  placeholder="Optional note for staff..."
                  value={processForm.adminNote}
                  onChange={(e) => setProcessForm((prev) => ({ ...prev, adminNote: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-700 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProcessingItem(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProcess}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg shadow-sm disabled:opacity-60"
                >
                  {savingProcess ? "Saving..." : "Confirm Update"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default EPWallet;
