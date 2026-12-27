import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'react-hot-toast';
import { 
  Users, 
  Plus, 
  Calendar, 
  Clock, 
  User as UserIcon, 
  Phone, 
  Mail, 
  Tag, 
  Flame, 
  Sun, 
  Snowflake, 
  RotateCw, 
  X, 
  CheckCircle2, 
  XCircle, 
  Search,
  Sparkles,
  ShieldCheck,
  FileText,
  UserCheck,
  ArrowRightLeft,
  MessageSquare,
  Send,
  Trash2,
  ChevronDown,
  ChevronUp,
  Building,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  AlertTriangle,
  Bell,
  ExternalLink,
  MapPin,
  Inbox,
  Archive,
  Filter,
  Package,
  MoreVertical,
  Table,
  LayoutGrid,
  Eye
} from 'lucide-react';
import { socket } from '../utils/socket';
import LeadFollowUpDrawer from '../components/LeadFollowUpDrawer';

export default function Leads() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pendingLeads, setPendingLeads] = useState([]);
  const [myLeads, setMyLeads] = useState([]);
  const [allLeads, setAllLeads] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [report, setReport] = useState({
    totalOnlineLeads: 0,
    totalAdminLeads: 0,
    totalLeads: 0,
    convertedLeads: 0,
    notConvertedLeads: 0,
    acceptedLeads: 0
  });
  const [followUpCounts, setFollowUpCounts] = useState({
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    totalScheduled: 0
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isAdminState, setIsAdminState] = useState(false);
  const [activeTab, setActiveTab] = useState('all'); // default to 'all' so admins & staff can see who accepted which lead
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'Accepted', 'Contacted', 'Follow-up Scheduled', 'Quotation Sent', 'Converted', 'Not Converted'
  const [followUpFilter, setFollowUpFilter] = useState('all'); // 'all', 'overdue', 'due_today', 'upcoming'
  const [channelFilter, setChannelFilter] = useState('all'); // 'all', 'WhatsApp Message', 'WhatsApp Call', 'Phone Call', etc.
  const [staffFilter, setStaffFilter] = useState('all'); // 'all' or staff name
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all', 'Website', 'Admin Leads'
  const [searchTerm, setSearchTerm] = useState('');
  // View mode scope: 'fresh_20_21' (20 & 21 Nov - DEFAULT), 'pending_pool', 'due_today_overdue', 'active_pipeline', 'converted', 'old_leads' (pre-20 Nov), 'all_time'
  const [viewScope, setViewScope] = useState('fresh_20_21');

  // Display Mode: 'table' (Investrow CRM style - DEFAULT) vs 'cards' (Card Deck)
  const [displayMode, setDisplayMode] = useState('table');
  // Selected lead for the Three-Dots Action Modal (Screenshot 3)
  const [threeDotLead, setThreeDotLead] = useState(null);
  // Additional filter states
  const [temperatureFilter, setTemperatureFilter] = useState('all'); // 'all', 'Hot', 'Warm', 'Cold', 'Untagged'
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusPill, setStatusPill] = useState('all'); // 'all', 'fresh', 'new', 'in_followup', 'contacted', 'scheduled', 'quotation', 'converted', 'lost', 'old_leads'

  // Selected lead for WhatsApp-style Follow-up Slide-over Drawer
  const [selectedLeadForDrawer, setSelectedLeadForDrawer] = useState(null);

  // Check if current user is admin
  const isAdmin = useMemo(() => {
    if (isAdminState) return true;
    if (!user) return false;
    const role = (user.role || '').toLowerCase();
    return !user.role || role === 'admin' || role === 'office_admin' || role === 'main_admin';
  }, [user, isAdminState]);

  // Add Lead Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newLead, setNewLead] = useState({
    name: '',
    phone: '',
    email: '',
    company: '',
    channel: 'Website',
    pickupCity: '',
    deliveryCity: '',
    estimatedWeight: '',
    estimatedValue: '',
    source: 'Website',
    status: 'Accepted',
    temperature: 'Warm',
    leadGeneratedBy: '',
    assignedTo: '', // Staff ID or '' for unassigned
    notes: '',
    nextFollowUpDate: '',
    nextFollowUpNote: ''
  });

  // Reassign Modal State (Admin only)
  const [reassignModal, setReassignModal] = useState({
    open: false,
    lead: null,
    selectedStaffId: ''
  });
  const [isReassigning, setIsReassigning] = useState(false);

  // Remarks & Chat Log State
  const [expandedRemarks, setExpandedRemarks] = useState({});
  const [remarkInputs, setRemarkInputs] = useState({});
  const [submittingRemark, setSubmittingRemark] = useState({});

  const getAuthHeaders = () => {
    const token = localStorage.getItem("adminToken") || localStorage.getItem("token");
    return { headers: { Authorization: `Bearer ${token}` } };
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'N/A';
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const formatTimeOnly = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  // Helper to identify exactly which website inquiry page/feature the lead originated from
  const getLeadOriginInfo = (lead) => {
    if (!lead) return { page: 'Website Direct', badge: '🌐 Website Direct', category: 'general', color: 'bg-blue-50 text-blue-700 border-blue-200', product: 'Domestic Courier', detailsText: '' };
    const d = lead.details || {};

    // 1. Quote Home (House Shifting / Vehicle Relocation)
    if (d.moveSize || d.items) {
      const isBike = d.moveSize?.toLowerCase().includes('bike');
      const isCar = d.moveSize?.toLowerCase().includes('car');
      return {
        page: 'Quote Home',
        badge: isBike ? '🏍️ Quote Home (Bike)' : isCar ? '🚗 Quote Home (Car)' : '🏠 Quote Home (Shifting)',
        category: 'quote_home',
        color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        product: d.moveSize || 'House Shifting',
        detailsText: d.distance ? `Distance: ${d.distance}` : (d.items ? `${Object.values(d.items).reduce((a, b) => a + Number(b || 0), 0)} items` : '')
      };
    }

    // 2. Price Estimator (Volumetric Weight Calculator)
    if (d.dimensions || d.chargeableWeight || (d.unit && d.weight)) {
      const wt = d.chargeableWeight || d.weight;
      const dims = d.dimensions && d.dimensions !== 'xx' ? `[${d.dimensions}]` : '';
      return {
        page: 'Price Estimator',
        badge: '📐 Price Estimator',
        category: 'price_estimator',
        color: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        product: `Price Estimator ${wt ? `(${wt} kg)` : ''}`,
        detailsText: `${d.weight || ''} ${d.unit || 'kg'} ${dims} ${d.chargeableWeight ? `→ Chargeable: ${d.chargeableWeight} kg` : ''}`.trim()
      };
    }

    // 3. Instant Quote (Route Rate Calculator)
    if (d.fromCity || d.toCity) {
      const from = d.fromCity?.trim() || 'Any';
      const to = d.toCity?.trim() || 'Any';
      const wt = d.weight ? `(${d.weight})` : '';
      return {
        page: 'Instant Quote',
        badge: '⚡ Instant Quote',
        category: 'instant_quote',
        color: 'bg-amber-50 text-amber-800 border-amber-200',
        product: `${from} → ${to}`,
        detailsText: `${from} → ${to} ${wt}`.trim(),
        fromCity: from,
        toCity: to,
        weight: d.weight
      };
    }

    // 4. Promo Discount Popup (10% Off Claim)
    if (d.message && d.message.toLowerCase().includes('10% off')) {
      return {
        page: 'Promo Claim',
        badge: '🎁 Promo Offer',
        category: 'promo_claim',
        color: 'bg-purple-50 text-purple-800 border-purple-200',
        product: '10% First Shipment Offer',
        detailsText: d.message
      };
    }

    // 5. Explicit route entered in pickupCity / deliveryCity
    if (lead.pickupCity || lead.deliveryCity) {
      const from = lead.pickupCity?.trim() || 'Any';
      const to = lead.deliveryCity?.trim() || 'Any';
      const wt = lead.estimatedWeight ? `(${lead.estimatedWeight} kg)` : '';
      const isAdminDesk = lead.source === 'Admin Leads' || lead.source === 'Admin Desk';
      return {
        page: isAdminDesk ? 'Admin Desk' : 'Instant Route',
        badge: isAdminDesk ? '🏢 Admin Desk' : '⚡ Instant Quote',
        category: isAdminDesk ? 'admin_desk' : 'instant_quote',
        color: isAdminDesk ? 'bg-purple-50 text-purple-800 border-purple-200' : 'bg-amber-50 text-amber-800 border-amber-200',
        product: `${from} → ${to}`,
        detailsText: `${from} → ${to} ${wt}`.trim(),
        fromCity: from,
        toCity: to,
        weight: lead.estimatedWeight
      };
    }

    // 6. Generic Website Direct Inquiry
    const isAdminDesk = lead.source === 'Admin Leads' || lead.source === 'Admin Desk';
    return {
      page: isAdminDesk ? 'Admin Desk' : 'Website Direct',
      badge: isAdminDesk ? '🏢 Admin Desk' : '🌐 Website Direct',
      category: isAdminDesk ? 'admin_desk' : 'general',
      color: isAdminDesk ? 'bg-purple-50 text-purple-800 border-purple-200' : 'bg-blue-50 text-blue-700 border-blue-200',
      product: 'Domestic Courier',
      detailsText: lead.notes || 'Direct Callback Inquiry'
    };
  };

  const fetchLeads = async (showRefreshIndicator = false) => {
    if (showRefreshIndicator) setIsRefreshing(true);
    try {
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/leads`, getAuthHeaders());
      if (res.data.success) {
        setPendingLeads(res.data.pendingLeads || []);
        setMyLeads(res.data.myLeads || []);
        setAllLeads(res.data.allLeads || []);
        if (res.data.followUpCounts) {
          setFollowUpCounts(res.data.followUpCounts);
        }
        const incomingStaff = res.data.staffList || res.data.staff;
        if (incomingStaff && incomingStaff.length > 0) {
          setStaffList(incomingStaff);
        }
        if (res.data.isAdmin !== undefined) {
          setIsAdminState(res.data.isAdmin);
        }
      }
    } catch (err) {
      console.error('Error fetching leads:', err);
      toast.error('Failed to fetch leads');
    } finally {
      setLoading(false);
      if (showRefreshIndicator) setIsRefreshing(false);
    }
  };

  const fetchStaffList = async () => {
    try {
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/leads/staff-list`, getAuthHeaders());
      const list = res.data.staff || res.data.staffList;
      if (list && list.length > 0) {
        setStaffList(list);
        return;
      }
    } catch (err) {
      console.warn('Could not fetch from /api/leads/staff-list, trying fallback:', err);
    }

    try {
      const res2 = await axios.get(`${import.meta.env.VITE_API_URL}/api/users`, getAuthHeaders());
      if (Array.isArray(res2.data) && res2.data.length > 0) {
        setStaffList(res2.data.filter(u => u.isActive));
      }
    } catch (err2) {
      console.error('Error fetching staff list fallback:', err2);
    }
  };

  const fetchReport = async () => {
    try {
      const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/leads/report`, getAuthHeaders());
      if (res.data.success) {
        setReport(res.data);
      }
    } catch (err) {
      console.error('Error fetching lead report:', err);
    }
  };

  useEffect(() => {
    fetchLeads();
    fetchReport();
    fetchStaffList();

    // Socket real-time updates
    const handleNewLead = () => {
      fetchLeads();
      fetchReport();
    };

    const handleLeadAccepted = () => {
      fetchLeads();
      fetchReport();
    };

    const handleRemarkAdded = ({ leadId, remark }) => {
      const appendRemark = (list) =>
        list.map((l) => {
          if (l._id === leadId) {
            const existing = l.remarks || [];
            if (!existing.some((r) => r._id === remark._id)) {
              return { ...l, remarks: [...existing, remark] };
            }
          }
          return l;
        });
      setPendingLeads(appendRemark);
      setMyLeads(appendRemark);
      setAllLeads(appendRemark);
    };

    const handleRemarkDeleted = ({ leadId, remarkId }) => {
      const removeRemark = (list) =>
        list.map((l) => {
          if (l._id === leadId) {
            return {
              ...l,
              remarks: (l.remarks || []).filter((r) => r._id !== remarkId)
            };
          }
          return l;
        });
      setPendingLeads(removeRemark);
      setMyLeads(removeRemark);
      setAllLeads(removeRemark);
    };

    const handleFollowUpLogged = ({ leadId, remark, lastFollowUp, nextFollowUpDate, status }) => {
      const updateLead = (list) =>
        list.map((l) => {
          if (l._id === leadId) {
            const existing = l.remarks || [];
            const updatedRemarks = existing.some((r) => r._id === remark._id)
              ? existing
              : [...existing, remark];
            return {
              ...l,
              remarks: updatedRemarks,
              lastFollowUpDate: lastFollowUp?.date || new Date(),
              lastFollowUpBy: lastFollowUp?.by || l.lastFollowUpBy,
              lastFollowUpSummary: lastFollowUp?.summary || l.lastFollowUpSummary,
              lastFollowUpChannel: lastFollowUp?.channel || l.lastFollowUpChannel,
              nextFollowUpDate: nextFollowUpDate !== undefined ? nextFollowUpDate : l.nextFollowUpDate,
              status: status || l.status
            };
          }
          return l;
        });

      setPendingLeads(updateLead);
      setMyLeads(updateLead);
      setAllLeads(updateLead);
      setSelectedLeadForDrawer((prev) => {
        if (prev && prev._id === leadId) {
          const existing = prev.remarks || [];
          const updatedRemarks = existing.some((r) => r._id === remark._id)
            ? existing
            : [...existing, remark];
          return {
            ...prev,
            remarks: updatedRemarks,
            lastFollowUpDate: lastFollowUp?.date || new Date(),
            lastFollowUpBy: lastFollowUp?.by || prev.lastFollowUpBy,
            lastFollowUpSummary: lastFollowUp?.summary || prev.lastFollowUpSummary,
            lastFollowUpChannel: lastFollowUp?.channel || prev.lastFollowUpChannel,
            nextFollowUpDate: nextFollowUpDate !== undefined ? nextFollowUpDate : prev.nextFollowUpDate,
            status: status || prev.status
          };
        }
        return prev;
      });
      fetchReport();
    };

    socket.on('new_lead', handleNewLead);
    socket.on('lead_accepted', handleLeadAccepted);
    socket.on('lead_remark_added', handleRemarkAdded);
    socket.on('lead_remark_deleted', handleRemarkDeleted);
    socket.on('lead_follow_up_logged', handleFollowUpLogged);

    return () => {
      socket.off('new_lead', handleNewLead);
      socket.off('lead_accepted', handleLeadAccepted);
      socket.off('lead_remark_added', handleRemarkAdded);
      socket.off('lead_remark_deleted', handleRemarkDeleted);
      socket.off('lead_follow_up_logged', handleFollowUpLogged);
    };
  }, []);

  const handleAccept = async (id) => {
    try {
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/leads/${id}/accept`, {}, getAuthHeaders());
      if (res.data.success) {
        toast.success('Lead accepted successfully!');
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error accepting lead:', err);
      toast.error(err.response?.data?.message || 'Failed to accept lead');
    }
  };

  const handleDecline = async (id) => {
    try {
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/leads/${id}/decline`, {}, getAuthHeaders());
      if (res.data.success) {
        toast.success('Lead declined');
        fetchLeads();
      }
    } catch (err) {
      console.error('Error declining lead:', err);
      toast.error(err.response?.data?.message || 'Failed to decline lead');
    }
  };

  const handleUpdateStatus = async (id, status) => {
    try {
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/leads/${id}/status`, { status }, getAuthHeaders());
      if (res.data.success) {
        toast.success('Status updated');
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error updating status:', err);
      toast.error(err.response?.data?.message || 'Failed to update status');
    }
  };

  const handleUpdateTemperature = async (id, temperature) => {
    try {
      const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/leads/${id}/status`, { temperature }, getAuthHeaders());
      if (res.data.success) {
        toast.success('Temperature updated');
        fetchLeads();
      }
    } catch (err) {
      console.error('Error updating temperature:', err);
      toast.error(err.response?.data?.message || 'Failed to update temperature');
    }
  };

  // Remarks Management
  const toggleRemarks = (leadId) => {
    setExpandedRemarks((prev) => ({
      ...prev,
      [leadId]: !prev[leadId]
    }));
  };

  const handleAddRemark = async (leadId, e) => {
    if (e) e.preventDefault();
    const text = (remarkInputs[leadId] || "").trim();
    if (!text) return;

    try {
      setSubmittingRemark((prev) => ({ ...prev, [leadId]: true }));
      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/leads/${leadId}/remarks`,
        { text },
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success("Remark added!");
        setRemarkInputs((prev) => ({ ...prev, [leadId]: "" }));
        const updateLeadList = (list) =>
          list.map((l) => (l._id === leadId ? { ...l, remarks: res.data.remarks } : l));
        setPendingLeads(updateLeadList);
        setMyLeads(updateLeadList);
        setAllLeads(updateLeadList);
      }
    } catch (err) {
      console.error("Error adding remark:", err);
      toast.error(err.response?.data?.message || "Failed to add remark");
    } finally {
      setSubmittingRemark((prev) => ({ ...prev, [leadId]: false }));
    }
  };

  const handleDeleteRemark = async (leadId, remarkId) => {
    if (!window.confirm("Are you sure you want to delete this remark?")) return;
    try {
      const res = await axios.delete(
        `${import.meta.env.VITE_API_URL}/api/leads/${leadId}/remarks/${remarkId}`,
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success("Remark deleted");
        const updateLeadList = (list) =>
          list.map((l) => (l._id === leadId ? { ...l, remarks: res.data.remarks } : l));
        setPendingLeads(updateLeadList);
        setMyLeads(updateLeadList);
        setAllLeads(updateLeadList);
      }
    } catch (err) {
      console.error("Error deleting remark:", err);
      toast.error(err.response?.data?.message || "Failed to delete remark");
    }
  };

  // Reusable Remarks Chat Section Component
  const renderRemarksSection = (lead, accentColor = 'emerald') => {
    const isExpanded = !!expandedRemarks[lead._id];
    const remarksCount = (lead.remarks || []).length;
    const isSubmitting = !!submittingRemark[lead._id];
    const inputValue = remarkInputs[lead._id] || "";

    return (
      <div className="mt-2.5 pt-2.5 border-t border-gray-100">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => toggleRemarks(lead._id)}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-700 hover:text-emerald-700 transition-colors cursor-pointer select-none"
          >
            <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
            <span>Remarks & Follow-ups</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                remarksCount > 0
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-gray-100 text-gray-500"
              }`}
            >
              {remarksCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => toggleRemarks(lead._id)}
            className="text-xs text-gray-400 hover:text-gray-600 p-1 flex items-center gap-0.5 cursor-pointer"
          >
            <span className="text-[11px] font-medium">{isExpanded ? "Hide" : "View"}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {isExpanded && (
          <div className="mt-2.5 bg-gray-50/90 rounded-xl p-3 border border-gray-200/80 flex flex-col gap-2.5 animate-in fade-in duration-150">
            {/* Chat scroll feed */}
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {remarksCount > 0 ? (
                lead.remarks.map((r, idx) => {
                  const isMe =
                    user &&
                    (r.authorId === user._id ||
                      r.authorName === (user.name || user.username));
                  return (
                    <div
                      key={r._id || idx}
                      className={`flex flex-col gap-1 p-2.5 rounded-xl text-xs ${
                        isMe
                          ? "bg-emerald-50/80 border border-emerald-200/80 ml-3"
                          : "bg-white border border-gray-200 mr-3"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              isMe
                                ? "bg-emerald-600 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            {(r.authorName || "S").charAt(0).toUpperCase()}
                          </div>
                          <span className="font-bold text-gray-900 text-[11px]">
                            {r.authorName || "Staff Member"}
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-gray-100 text-gray-600 uppercase font-semibold">
                            {r.authorRole || "staff"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
                          <Clock className="w-2.5 h-2.5" />
                          <span>{formatDateTime(r.createdAt)}</span>
                          {(isAdmin || isMe) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRemark(lead._id, r._id)}
                              className="text-gray-400 hover:text-red-500 p-0.5 rounded transition-colors ml-1 cursor-pointer"
                              title="Delete remark"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-gray-800 text-xs mt-0.5 whitespace-pre-wrap leading-relaxed">
                        {r.text}
                      </p>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-4 text-xs text-gray-400 bg-white rounded-lg border border-dashed border-gray-200">
                  No remarks yet. Add the first conversation or follow-up note below!
                </div>
              )}
            </div>

            {/* Input box */}
            <form
              onSubmit={(e) => handleAddRemark(lead._id, e)}
              className="flex items-center gap-1.5 pt-2 border-t border-gray-200/70"
            >
              <input
                type="text"
                placeholder="Type follow-up remark (e.g. called customer, requested callback at 4 PM)..."
                value={inputValue}
                onChange={(e) =>
                  setRemarkInputs((prev) => ({ ...prev, [lead._id]: e.target.value }))
                }
                className="flex-1 bg-white text-xs text-gray-800 px-3 py-2 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={isSubmitting || !inputValue.trim()}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-xs active:scale-95"
              >
                {isSubmitting ? (
                  <RotateCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    );
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    if (!newLead.name.trim() || !newLead.phone.trim()) {
      toast.error('Please enter customer name and phone number');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: newLead.name.trim(),
        phone: newLead.phone.trim(),
        email: newLead.email ? newLead.email.trim() : '',
        company: newLead.company ? newLead.company.trim() : '',
        channel: newLead.channel || 'WhatsApp Message',
        pickupCity: newLead.pickupCity ? newLead.pickupCity.trim() : '',
        deliveryCity: newLead.deliveryCity ? newLead.deliveryCity.trim() : '',
        estimatedWeight: newLead.estimatedWeight ? newLead.estimatedWeight.trim() : '',
        estimatedValue: Number(newLead.estimatedValue) || 0,
        source: newLead.source || 'Admin Leads',
        status: newLead.status || (newLead.assignedTo || !isAdmin ? 'Accepted' : 'New'),
        temperature: newLead.temperature || 'Warm',
        notes: newLead.notes || ''
      };

      if (isAdmin && newLead.assignedTo) {
        payload.assignedTo = newLead.assignedTo;
      }
      if (isAdmin && newLead.leadGeneratedBy) {
        payload.leadGeneratedBy = newLead.leadGeneratedBy;
      }

      if (newLead.nextFollowUpDate) {
        payload.nextFollowUpDate = new Date(newLead.nextFollowUpDate).toISOString();
        payload.nextFollowUpNote = newLead.nextFollowUpNote ? newLead.nextFollowUpNote.trim() : '';
      }

      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/leads`,
        payload,
        getAuthHeaders()
      );

      if (res.data.success) {
        const successMessage = !isAdmin 
          ? 'Lead created and auto-assigned to you!' 
          : 'Lead created successfully!';
        toast.success(successMessage);
        setIsAddModalOpen(false);
        setNewLead({
          name: '',
          phone: '',
          email: '',
          company: '',
          channel: 'WhatsApp Message',
          pickupCity: '',
          deliveryCity: '',
          estimatedWeight: '',
          estimatedValue: '',
          source: newLead.source || 'Admin Leads',
          status: 'Accepted',
          temperature: 'Warm',
          leadGeneratedBy: '',
          assignedTo: '',
          notes: '',
          nextFollowUpDate: '',
          nextFollowUpNote: ''
        });
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error creating lead:', err);
      toast.error(err.response?.data?.message || 'Failed to create lead');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReassignModal = (lead) => {
    const currentId = lead.assignedTo?._id || lead.assignedTo || '';
    setReassignModal({
      open: true,
      lead,
      selectedStaffId: currentId
    });
  };

  const handleReassignSubmit = async (e) => {
    e.preventDefault();
    if (!reassignModal.selectedStaffId) {
      toast.error('Please select a staff member to reassign this lead');
      return;
    }

    setIsReassigning(true);
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${reassignModal.lead._id}/assign`,
        { userId: reassignModal.selectedStaffId },
        getAuthHeaders()
      );

      if (res.data.success) {
        toast.success(res.data.message || 'Lead reassigned successfully');
        setReassignModal({ open: false, lead: null, selectedStaffId: '' });
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error reassigning lead:', err);
      toast.error(err.response?.data?.message || 'Failed to reassign lead');
    } finally {
      setIsReassigning(false);
    }
  };

  // Take Initiative on a lead (any staff or admin can claim/take over)
  const handleTakeInitiative = async (lead) => {
    if (!lead) return;
    const prevName = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || 'Team Pool';
    if (!window.confirm(`Take initiative on this lead from ${prevName}? You will become the primary handler responsible for following up with this customer.`)) {
      return;
    }

    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/take-initiative`,
        {},
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(res.data.message || 'You have taken initiative on this lead!');
        if (selectedLeadForDrawer && selectedLeadForDrawer._id === lead._id) {
          setSelectedLeadForDrawer(res.data.lead);
        }
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error taking initiative:', err);
      toast.error(err.response?.data?.message || 'Failed to take initiative on lead');
    }
  };

  // Dynamic Rolling Window: Today & Yesterday in Indian Standard Time (IST)
  const getRollingDates = () => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    return {
      todayMs: startOfToday.getTime(),
      yesterdayMs: startOfYesterday.getTime(),
      todayLabel: startOfToday.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      yesterdayLabel: startOfYesterday.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    };
  };

  const rolling = getRollingDates();

  // A lead is an Old Lead if admin explicitly marked isOldLead === true OR createdAt was before yesterday
  const isLeadOld = (lead) => {
    if (!lead) return true;
    if (lead.isOldLead === true) return true;
    const createdAt = lead.createdAt || lead;
    if (!createdAt) return true;
    const t = new Date(createdAt).getTime();
    if (isNaN(t)) return true;
    return t < rolling.yesterdayMs;
  };

  const isFreshLead = (lead) => !isLeadOld(lead);

  const getLeadDateBadge = (leadOrCreatedAt) => {
    const lead = typeof leadOrCreatedAt === 'object' && leadOrCreatedAt !== null ? leadOrCreatedAt : null;
    const createdAt = lead ? lead.createdAt : leadOrCreatedAt;

    if (lead && lead.isOldLead) {
      return { label: '⚪ Old Lead', isOld: true, badgeClass: 'bg-slate-100 text-slate-700 border-slate-300 font-bold' };
    }

    if (!createdAt) return { label: 'Old Lead', isOld: true, badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' };
    const t = new Date(createdAt).getTime();
    if (isNaN(t)) return { label: 'Old Lead', isOld: true, badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' };

    if (t >= rolling.todayMs) {
      return { label: `🟢 Today (${rolling.todayLabel})`, isOld: false, badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-extrabold shadow-2xs' };
    } else if (t >= rolling.yesterdayMs) {
      return { label: `🟡 Yesterday (${rolling.yesterdayLabel})`, isOld: false, badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-extrabold shadow-2xs' };
    } else {
      const d = new Date(createdAt);
      const dateFormatted = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      return { label: `⚪ Old Lead (${dateFormatted})`, isOld: true, badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' };
    }
  };

  // Admin Option: Toggle lead between Old Lead (Archive) and Fresh Lead
  const handleToggleOldLead = async (lead, targetOld) => {
    if (!lead) return;
    if (!isAdmin) {
      toast.error('Only administrators can move leads between Fresh and Old Leads');
      return;
    }

    const actionText = targetOld 
      ? 'mark this lead as an Old Lead (move into Old Archive)' 
      : `restore this lead to the Fresh (${rolling.yesterdayLabel} & ${rolling.todayLabel}) active pipeline`;

    if (!window.confirm(`Are you sure you want to ${actionText}?`)) {
      return;
    }

    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/toggle-old`,
        { isOldLead: targetOld },
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(res.data.message || (targetOld ? 'Lead marked as Old Lead' : 'Lead restored as Fresh'));
        if (selectedLeadForDrawer && selectedLeadForDrawer._id === lead._id) {
          setSelectedLeadForDrawer(res.data.lead);
        }
        fetchLeads();
        fetchReport();
      }
    } catch (err) {
      console.error('Error toggling old lead status:', err);
      toast.error(err.response?.data?.message || 'Failed to update old lead status');
    }
  };

  // Comprehensive Counts across ALL leads in system
  const metrics = useMemo(() => {
    const allCombined = [...pendingLeads, ...allLeads];
    const totalAll = allCombined.length;
    const freshCombined = allCombined.filter(l => isFreshLead(l));
    const oldCombined = allCombined.filter(l => isLeadOld(l));

    const pendingFresh = pendingLeads.filter(l => isFreshLead(l));
    const pendingOld = pendingLeads.filter(l => isLeadOld(l));

    // Fresh active pipeline leads (20 & 21 Nov)
    const activeTotalAllTime = allLeads.filter(l => l.status !== 'Converted' && l.status !== 'Not Converted').length;
    const activeFresh = allLeads.filter(l => isFreshLead(l) && l.status !== 'Converted' && l.status !== 'Not Converted').length;

    const convertedTotalAllTime = allLeads.filter(l => l.status === 'Converted').length;
    const convertedFresh = allLeads.filter(l => isFreshLead(l) && l.status === 'Converted').length;
    const lostTotal = allLeads.filter(l => l.status === 'Not Converted').length;

    // Fresh follow-up timing
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let freshDueToday = 0;
    let freshOverdue = 0;
    let freshUpcoming = 0;

    allLeads.filter(l => isFreshLead(l) && l.status !== 'Converted' && l.status !== 'Not Converted').forEach(l => {
      if (l.nextFollowUpDate) {
        const d = new Date(l.nextFollowUpDate);
        if (d < startOfToday) freshOverdue++;
        else if (d <= endOfToday) freshDueToday++;
        else freshUpcoming++;
      }
    });

    return {
      totalAll,
      freshTotal: freshCombined.length,
      oldTotal: oldCombined.length,
      pendingTotal: pendingFresh.length,
      pendingFresh: pendingFresh.length,
      pendingOld: pendingOld.length,
      activeTotal: activeFresh, // Pipeline is strictly 0 when there are no fresh leads!
      activeFresh,
      activeTotalAllTime,
      dueTodayTotal: freshDueToday,
      overdueTotal: freshOverdue,
      upcomingTotal: freshUpcoming,
      convertedTotal: convertedFresh,
      convertedTotalAllTime,
      lostTotal
    };
  }, [pendingLeads, allLeads, followUpCounts]);

  // Filter pending leads based on viewScope and search/channel filters
  // REQUIREMENT: OLD LEADS MUST NEVER BE SHOWN IN PENDING!
  const filteredPendingLeads = useMemo(() => {
    // If viewing Old Leads or specific pipeline views, hide pending inquiries box completely
    if (viewScope === 'old_leads' || viewScope === 'due_today_overdue' || viewScope === 'active_pipeline' || viewScope === 'converted') {
      return [];
    }

    // NEVER show old leads in pending! Only fresh leads (20 & 21 Nov) that are not archived as old leads.
    let list = pendingLeads.filter(l => !isLeadOld(l));

    // Search term
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(l => 
        l.name?.toLowerCase().includes(term) || 
        l.phone?.includes(term) ||
        l.email?.toLowerCase().includes(term) ||
        l.company?.toLowerCase().includes(term) ||
        l.pickupCity?.toLowerCase().includes(term) ||
        l.deliveryCity?.toLowerCase().includes(term) ||
        l.source?.toLowerCase().includes(term)
      );
    }

    // Channel / Service feature filter
    if (channelFilter !== 'all') {
      if (channelFilter === 'instant_quote') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'instant_quote');
      } else if (channelFilter === 'price_estimator') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'price_estimator');
      } else if (channelFilter === 'quote_home') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'quote_home');
      } else if (channelFilter === 'promo_claim') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'promo_claim');
      } else {
        list = list.filter(l => (l.channel || 'Website') === channelFilter || l.source === channelFilter);
      }
    }

    return list;
  }, [pendingLeads, viewScope, searchTerm, channelFilter]);

  // Group accepted leads by staff member for quick filtering & transparency
  const staffBreakdown = useMemo(() => {
    const counts = {};
    const targetList = (viewScope === 'fresh_20_21' || viewScope === 'active_pipeline' || viewScope === 'due_today_overdue' || viewScope === 'converted')
      ? allLeads.filter(l => isFreshLead(l))
      : (viewScope === 'old_leads' ? allLeads.filter(l => isLeadOld(l)) : allLeads);

    targetList.forEach(l => {
      const name = l.acceptedByName || l.assignedTo?.name || l.assignedTo?.username || 'Staff Member';
      counts[name] = (counts[name] || 0) + 1;
    });
    return {
      totalCount: targetList.length,
      list: Object.entries(counts).map(([name, count]) => ({ name, count }))
    };
  }, [allLeads, viewScope]);

  // Filter active/team leads based on viewScope, filters, and search
  const displayedActiveLeads = useMemo(() => {
    // For Old Leads archive or All Time view, include any old unaccepted leads so they are archived properly
    const oldPending = pendingLeads.filter(l => isLeadOld(l));
    let list = activeTab === 'my' 
      ? myLeads 
      : (viewScope === 'old_leads' || viewScope === 'all_time' ? [...allLeads, ...oldPending] : allLeads);

    // View scope filter: IN PIPELINE AND ACTIVE QUEUES, SEND OLD LEADS TO OLD LEADS ARCHIVE!
    if (viewScope === 'fresh_20_21') {
      list = list.filter(l => isFreshLead(l));
    } else if (viewScope === 'old_leads') {
      list = list.filter(l => isLeadOld(l));
    } else if (viewScope === 'pending_pool') {
      return []; // Only pending inquiries shown
    } else if (viewScope === 'due_today_overdue') {
      const now = new Date();
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      // Strictly fresh leads for active today/overdue queues
      list = list.filter(l => isFreshLead(l) && l.nextFollowUpDate && new Date(l.nextFollowUpDate) <= endOfToday && l.status !== 'Converted' && l.status !== 'Not Converted');
    } else if (viewScope === 'active_pipeline') {
      // In pipeline, send old leads to old leads archive: show strictly fresh leads in follow-up
      list = list.filter(l => isFreshLead(l) && l.status !== 'Converted' && l.status !== 'Not Converted');
    } else if (viewScope === 'converted') {
      list = list.filter(l => isFreshLead(l) && l.status === 'Converted');
    }

    // Follow-up timing filter (Overdue, Due Today, Upcoming)
    if (followUpFilter !== 'all') {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      list = list.filter(l => {
        if (!l.nextFollowUpDate) return false;
        const d = new Date(l.nextFollowUpDate);
        if (followUpFilter === 'overdue') return d < startOfToday && l.status !== 'Converted' && l.status !== 'Not Converted';
        if (followUpFilter === 'due_today') return d >= startOfToday && d <= endOfToday && l.status !== 'Converted' && l.status !== 'Not Converted';
        if (followUpFilter === 'upcoming') return d > endOfToday && l.status !== 'Converted' && l.status !== 'Not Converted';
        return true;
      });
    }

    // Status filter
    if (statusFilter !== 'all') {
      list = list.filter(l => l.status === statusFilter);
    }

    // Channel / Service feature filter
    if (channelFilter !== 'all') {
      if (channelFilter === 'instant_quote') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'instant_quote');
      } else if (channelFilter === 'price_estimator') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'price_estimator');
      } else if (channelFilter === 'quote_home') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'quote_home');
      } else if (channelFilter === 'promo_claim') {
        list = list.filter(l => getLeadOriginInfo(l).category === 'promo_claim');
      } else {
        list = list.filter(l => (l.channel || 'Website') === channelFilter || l.source === channelFilter);
      }
    }

    // Source filter
    if (sourceFilter !== 'all') {
      if (sourceFilter === 'Website') {
        list = list.filter(l => l.source !== 'Admin Leads');
      } else {
        list = list.filter(l => l.source === sourceFilter);
      }
    }

    // Staff filter
    if (staffFilter !== 'all') {
      list = list.filter(l => {
        const name = l.acceptedByName || l.assignedTo?.name || l.assignedTo?.username;
        return name === staffFilter;
      });
    }

    // Search term
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(l => 
        l.name?.toLowerCase().includes(term) || 
        l.phone?.includes(term) ||
        l.email?.toLowerCase().includes(term) ||
        l.company?.toLowerCase().includes(term) ||
        l.pickupCity?.toLowerCase().includes(term) ||
        l.deliveryCity?.toLowerCase().includes(term) ||
        l.acceptedByName?.toLowerCase().includes(term) ||
        l.assignedTo?.name?.toLowerCase().includes(term) ||
        l.assignedTo?.username?.toLowerCase().includes(term) ||
        l.source?.toLowerCase().includes(term) ||
        l.status?.toLowerCase().includes(term) ||
        l.lastFollowUpSummary?.toLowerCase().includes(term)
      );
    }

    return list;
  }, [viewScope, activeTab, allLeads, myLeads, followUpFilter, statusFilter, channelFilter, sourceFilter, staffFilter, searchTerm]);

  // Unified Leads list for Investrow-style Table View
  const tableLeads = useMemo(() => {
    // Combine pending and active leads according to active tab ('my' vs 'all')
    const baseList = activeTab === 'my' 
      ? myLeads 
      : [...pendingLeads, ...allLeads];

    // Deduplicate by _id
    const seen = new Set();
    let list = [];
    for (const lead of baseList) {
      if (!lead || !lead._id) continue;
      const idStr = lead._id.toString();
      if (!seen.has(idStr)) {
        seen.add(idStr);
        list.push(lead);
      }
    }

    // Status Pill Filter (Screenshot 1 top horizontal pills)
    if (statusPill === 'fresh') {
      list = list.filter(l => isFreshLead(l));
    } else if (statusPill === 'new') {
      list = list.filter(l => l.status === 'New' && !isLeadOld(l));
    } else if (statusPill === 'in_followup') {
      list = list.filter(l => l.status === 'Accepted' && !isLeadOld(l));
    } else if (statusPill === 'contacted') {
      list = list.filter(l => l.status === 'Contacted');
    } else if (statusPill === 'scheduled') {
      list = list.filter(l => l.status === 'Follow-up Scheduled');
    } else if (statusPill === 'quotation') {
      list = list.filter(l => l.status === 'Quotation Sent');
    } else if (statusPill === 'converted') {
      list = list.filter(l => l.status === 'Converted');
    } else if (statusPill === 'lost') {
      list = list.filter(l => l.status === 'Not Converted');
    } else if (statusPill === 'old_leads') {
      list = list.filter(l => isLeadOld(l));
    } else if (statusPill === 'all') {
      // By default if viewScope is set:
      if (viewScope === 'fresh_20_21') {
        list = list.filter(l => isFreshLead(l));
      } else if (viewScope === 'pending_pool') {
        list = list.filter(l => l.status === 'New' && !isLeadOld(l));
      } else if (viewScope === 'active_pipeline') {
        list = list.filter(l => isFreshLead(l) && l.status !== 'Converted' && l.status !== 'Not Converted');
      } else if (viewScope === 'due_today_overdue') {
        const now = new Date();
        const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        list = list.filter(l => isFreshLead(l) && l.nextFollowUpDate && new Date(l.nextFollowUpDate) <= endOfToday && l.status !== 'Converted' && l.status !== 'Not Converted');
      } else if (viewScope === 'converted') {
        list = list.filter(l => l.status === 'Converted');
      } else if (viewScope === 'old_leads') {
        list = list.filter(l => isLeadOld(l));
      }
    }

    // Status dropdown filter
    if (statusFilter !== 'all') {
      list = list.filter(l => l.status === statusFilter);
    }

    // Channel dropdown filter
    if (channelFilter !== 'all') {
      list = list.filter(l => (l.channel || 'WhatsApp Message') === channelFilter);
    }

    // Source dropdown filter
    if (sourceFilter !== 'all') {
      if (sourceFilter === 'Website') {
        list = list.filter(l => l.source !== 'Admin Leads');
      } else {
        list = list.filter(l => l.source === sourceFilter);
      }
    }

    // Temperature / Priority dropdown filter
    if (temperatureFilter !== 'all') {
      if (temperatureFilter === 'Untagged') {
        list = list.filter(l => !l.temperature || l.temperature === 'None');
      } else {
        list = list.filter(l => l.temperature === temperatureFilter);
      }
    }

    // Staff dropdown filter
    if (staffFilter !== 'all') {
      if (staffFilter === 'unassigned') {
        list = list.filter(l => !l.assignedTo && !l.acceptedByName);
      } else {
        list = list.filter(l => {
          const name = l.acceptedByName || l.assignedTo?.name || l.assignedTo?.username;
          return name === staffFilter;
        });
      }
    }

    // Date range filter
    if (dateFrom) {
      const fromTime = new Date(dateFrom).setHours(0, 0, 0, 0);
      list = list.filter(l => {
        const t = new Date(l.createdAt).getTime();
        return !isNaN(t) && t >= fromTime;
      });
    }
    if (dateTo) {
      const toTime = new Date(dateTo).setHours(23, 59, 59, 999);
      list = list.filter(l => {
        const t = new Date(l.createdAt).getTime();
        return !isNaN(t) && t <= toTime;
      });
    }

    // Search term
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(l => 
        l.name?.toLowerCase().includes(term) || 
        l.phone?.includes(term) ||
        l.email?.toLowerCase().includes(term) ||
        l.company?.toLowerCase().includes(term) ||
        l.pickupCity?.toLowerCase().includes(term) ||
        l.deliveryCity?.toLowerCase().includes(term) ||
        l.acceptedByName?.toLowerCase().includes(term) ||
        l.assignedTo?.name?.toLowerCase().includes(term) ||
        l.assignedTo?.username?.toLowerCase().includes(term) ||
        l.source?.toLowerCase().includes(term) ||
        l.status?.toLowerCase().includes(term) ||
        l.convertedToBookingId?.toLowerCase().includes(term) ||
        (l._id && l._id.slice(-4).toLowerCase().includes(term))
      );
    }

    // Sort: newest first
    return list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [allLeads, pendingLeads, myLeads, activeTab, statusPill, viewScope, statusFilter, channelFilter, sourceFilter, temperatureFilter, staffFilter, dateFrom, dateTo, searchTerm]);

  const getSourceBadge = (source) => {
    if (!isAdmin && source === 'Admin Leads') return null;
    const isSourceAdmin = source === 'Admin Leads';
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
        isSourceAdmin 
          ? 'bg-purple-100 text-purple-800 border border-purple-200' 
          : 'bg-blue-50 text-blue-700 border border-blue-200'
      }`}>
        <Tag className="w-2.5 h-2.5" />
        {source || 'Website'}
      </span>
    );
  };

  return (
    <div className="space-y-4">

        {/* TOP HEADER: Operations Deck Title & Active Work Window */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 bg-gradient-to-tr from-indigo-600 to-indigo-700 text-white rounded-xl flex items-center justify-center font-black shadow-sm shadow-indigo-200 shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    Lead Management
                  </h1>
                  <span className="px-2 py-0.5 bg-emerald-100 border border-emerald-300 text-emerald-900 rounded-full text-[10px] font-black flex items-center gap-1 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Today & Yesterday ({rolling.yesterdayLabel} & {rolling.todayLabel})
                  </span>
                </div>
                <p className="text-slate-500 text-xs mt-0.5 font-medium">
                  {isAdmin 
                    ? 'Track inquiries, assign follow-ups, claim initiative, and close deals in real-time.' 
                    : 'Manage customer inquiries, view discussion logs, and claim leads to follow up.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* View Switcher: Table View vs Card View */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setDisplayMode('table')}
                className={`px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  displayMode === 'table'
                    ? 'bg-white text-indigo-700 shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Investrow CRM Table View"
              >
                <Table className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Table View</span>
              </button>

              <button
                type="button"
                onClick={() => setDisplayMode('cards')}
                className={`px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  displayMode === 'cards'
                    ? 'bg-white text-indigo-700 shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Card Deck View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cards View</span>
              </button>
            </div>

            <button
              onClick={() => fetchLeads(true)}
              disabled={isRefreshing}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all shadow-2xs flex items-center gap-1.5 text-xs font-bold cursor-pointer"
              title="Refresh Leads"
            >
              <RotateCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-black shadow-sm shadow-orange-200 transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>+ Add Lead</span>
            </button>
          </div>
        </div>

        {/* SUB-TABS: All Leads, Website Leads LIVE, My Leads (Screenshot 1) */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
          <button
            onClick={() => { setActiveTab('all'); setSourceFilter('all'); }}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'all' && sourceFilter !== 'Website'
                ? 'bg-indigo-50 text-indigo-800 border-b-2 border-indigo-600 font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>All Leads</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 text-slate-800 font-black">
              {metrics.totalAll}
            </span>
          </button>

          <button
            onClick={() => { setActiveTab('all'); setSourceFilter(sourceFilter === 'Website' ? 'all' : 'Website'); }}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              sourceFilter === 'Website'
                ? 'bg-amber-50 text-amber-900 border-b-2 border-amber-500 font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            <span>Website Leads</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-900 font-black">
              LIVE
            </span>
          </button>

          <button
            onClick={() => { setActiveTab('my'); setSourceFilter('all'); }}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'my'
                ? 'bg-emerald-50 text-emerald-800 border-b-2 border-emerald-600 font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>My Assigned Leads</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-black">
              {myLeads.length}
            </span>
          </button>
        </div>

        {/* OVERDUE FOLLOW-UP ALERT BANNER */}
        {metrics.overdueTotal > 0 && (
          <div 
            onClick={() => {
              setViewScope('due_today_overdue');
              setFollowUpFilter('overdue');
            }}
            className="p-3 bg-gradient-to-r from-rose-500 via-rose-600 to-red-700 text-white rounded-xl shadow-md flex items-center justify-between gap-3 cursor-pointer hover:shadow-lg transition-all"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white/20 backdrop-blur-md flex items-center justify-center font-black animate-bounce shrink-0">
                <AlertTriangle className="w-4 h-4 text-white" />
              </div>
              <div>
                <h4 className="font-black text-xs sm:text-sm">
                  Action Required: {metrics.overdueTotal} Overdue Follow-up Call{metrics.overdueTotal > 1 ? 's' : ''}!
                </h4>
                <p className="text-[11px] text-rose-100 font-medium">
                  Customer follow-ups scheduled before today need immediate action.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 bg-white text-rose-700 rounded-lg font-black text-xs shrink-0 shadow-2xs">
              Review ({metrics.overdueTotal}) &rarr;
            </span>
          </div>
        )}

        {/* COMPREHENSIVE KPI DASHBOARD METRICS: COMPACT DECK */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {/* 1. Fresh Leads (Today & Yesterday) */}
          <div 
            onClick={() => { setViewScope('fresh_20_21'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              viewScope === 'fresh_20_21'
                ? 'bg-gradient-to-br from-indigo-600 to-indigo-700 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-500/30'
                : 'bg-white hover:border-indigo-300 border-slate-200 shadow-2xs'
            }`}
            title={`Leads created Today (${rolling.todayLabel}) or Yesterday (${rolling.yesterdayLabel})`}
          >
            <div className="flex items-center justify-center gap-1">
              <Sparkles className={`w-3 h-3 ${viewScope === 'fresh_20_21' ? 'text-white' : 'text-indigo-600'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'fresh_20_21' ? 'text-indigo-100' : 'text-slate-500'}`}>
                Fresh Leads
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'fresh_20_21' ? 'text-white' : 'text-indigo-700'}`}>
              {metrics.freshTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'fresh_20_21' ? 'text-indigo-200' : 'text-slate-400'}`}>
              {rolling.yesterdayLabel} & {rolling.todayLabel}
            </span>
          </div>

          {/* 2. Pending Inquiries */}
          <div 
            onClick={() => { setViewScope('pending_pool'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] relative ${
              viewScope === 'pending_pool'
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-500/30'
                : 'bg-white hover:border-blue-300 border-slate-200 shadow-2xs'
            }`}
            title="New unassigned inquiries waiting to be accepted"
          >
            {metrics.pendingTotal > 0 && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping" />
            )}
            <div className="flex items-center justify-center gap-1">
              <Inbox className={`w-3 h-3 ${viewScope === 'pending_pool' ? 'text-white' : 'text-blue-600'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'pending_pool' ? 'text-blue-100' : 'text-slate-500'}`}>
                Pending
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'pending_pool' ? 'text-white' : 'text-blue-700'}`}>
              {metrics.pendingTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'pending_pool' ? 'text-blue-200' : 'text-blue-600/80'}`}>
              Ready to claim
            </span>
          </div>

          {/* 3. In Follow-Up */}
          <div 
            onClick={() => { setViewScope('active_pipeline'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              viewScope === 'active_pipeline'
                ? 'bg-purple-600 text-white border-purple-600 shadow-sm ring-2 ring-purple-500/30'
                : 'bg-white hover:border-purple-300 border-slate-200 shadow-2xs'
            }`}
            title="Leads in progress with staff"
          >
            <div className="flex items-center justify-center gap-1">
              <Users className={`w-3 h-3 ${viewScope === 'active_pipeline' ? 'text-white' : 'text-purple-600'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'active_pipeline' ? 'text-purple-100' : 'text-slate-500'}`}>
                In Pipeline
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'active_pipeline' ? 'text-white' : 'text-purple-700'}`}>
              {metrics.activeTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'active_pipeline' ? 'text-purple-200' : 'text-purple-600/80'}`}>
              Team working
            </span>
          </div>

          {/* 4. Overdue Calls */}
          <div 
            onClick={() => { setViewScope('due_today_overdue'); setFollowUpFilter('overdue'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              followUpFilter === 'overdue' || (viewScope === 'due_today_overdue' && metrics.overdueTotal > 0)
                ? 'bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-500/30'
                : 'bg-white hover:border-rose-300 border-slate-200 shadow-2xs'
            }`}
            title="Overdue follow-up calls"
          >
            <div className="flex items-center justify-center gap-1">
              <AlertTriangle className={`w-3 h-3 ${followUpFilter === 'overdue' ? 'text-white' : 'text-rose-500'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${followUpFilter === 'overdue' ? 'text-rose-100' : 'text-slate-500'}`}>
                Overdue
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${followUpFilter === 'overdue' ? 'text-white' : 'text-rose-600'}`}>
              {metrics.overdueTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${followUpFilter === 'overdue' ? 'text-rose-200' : 'text-rose-600/80'}`}>
              Call now
            </span>
          </div>

          {/* 5. Due Today */}
          <div 
            onClick={() => { setViewScope('due_today_overdue'); setFollowUpFilter('due_today'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              followUpFilter === 'due_today'
                ? 'bg-amber-500 text-white border-amber-500 shadow-sm ring-2 ring-amber-500/30'
                : 'bg-white hover:border-amber-300 border-slate-200 shadow-2xs'
            }`}
            title="Follow-ups scheduled for today"
          >
            <div className="flex items-center justify-center gap-1">
              <Clock className={`w-3 h-3 ${followUpFilter === 'due_today' ? 'text-white' : 'text-amber-500'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${followUpFilter === 'due_today' ? 'text-amber-100' : 'text-slate-500'}`}>
                Due Today
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${followUpFilter === 'due_today' ? 'text-white' : 'text-amber-600'}`}>
              {metrics.dueTodayTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${followUpFilter === 'due_today' ? 'text-amber-200' : 'text-amber-600/80'}`}>
              Callbacks
            </span>
          </div>

          {/* 6. Converted (Won) */}
          <div 
            onClick={() => { setViewScope('converted'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              viewScope === 'converted'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/30'
                : 'bg-white hover:border-emerald-300 border-slate-200 shadow-2xs'
            }`}
            title="Deals Won & Converted"
          >
            <div className="flex items-center justify-center gap-1">
              <CheckCircle2 className={`w-3 h-3 ${viewScope === 'converted' ? 'text-white' : 'text-emerald-500'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'converted' ? 'text-emerald-100' : 'text-slate-500'}`}>
                Converted
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'converted' ? 'text-white' : 'text-emerald-600'}`}>
              {metrics.convertedTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'converted' ? 'text-emerald-200' : 'text-emerald-600/80'}`}>
              Won deals
            </span>
          </div>

          {/* 7. Old Leads Archive */}
          <div 
            onClick={() => { setViewScope('old_leads'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              viewScope === 'old_leads'
                ? 'bg-slate-700 text-white border-slate-700 shadow-sm ring-2 ring-slate-500/30'
                : 'bg-white hover:border-slate-400 border-slate-200 shadow-2xs'
            }`}
            title={`Leads created before yesterday (${rolling.yesterdayLabel})`}
          >
            <div className="flex items-center justify-center gap-1">
              <Archive className={`w-3 h-3 ${viewScope === 'old_leads' ? 'text-white' : 'text-slate-500'}`} />
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'old_leads' ? 'text-slate-200' : 'text-slate-500'}`}>
                Old Leads
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'old_leads' ? 'text-white' : 'text-slate-700'}`}>
              {metrics.oldTotal}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'old_leads' ? 'text-slate-300' : 'text-slate-400'}`}>
              Before {rolling.yesterdayLabel}
            </span>
          </div>

          {/* 8. Total Records */}
          <div 
            onClick={() => { setViewScope('all_time'); setFollowUpFilter('all'); }}
            className={`cursor-pointer p-2.5 rounded-xl border transition-all text-center flex flex-col justify-between min-h-[82px] ${
              viewScope === 'all_time'
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-slate-700/30'
                : 'bg-white hover:border-slate-400 border-slate-200 shadow-2xs'
            }`}
            title="All records in database"
          >
            <div className="flex items-center justify-center gap-1">
              <span className={`text-[9px] font-black uppercase tracking-wider truncate ${viewScope === 'all_time' ? 'text-slate-300' : 'text-slate-500'}`}>
                Total Leads
              </span>
            </div>
            <p className={`text-xl font-black my-0.5 ${viewScope === 'all_time' ? 'text-white' : 'text-slate-900'}`}>
              {metrics.totalAll}
            </p>
            <span className={`text-[9px] font-bold truncate ${viewScope === 'all_time' ? 'text-slate-400' : 'text-slate-500'}`}>
              All time
            </span>
          </div>
        </div>

        {/* PRIMARY VIEW SELECTOR BAR */}
        <div className="bg-white p-1.5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-1.5 overflow-x-auto text-xs">
          <button
            onClick={() => { setViewScope('fresh_20_21'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              viewScope === 'fresh_20_21'
                ? 'bg-indigo-600 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>🌟 Fresh Leads ({rolling.yesterdayLabel} & {rolling.todayLabel})</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${viewScope === 'fresh_20_21' ? 'bg-indigo-800 text-white' : 'bg-indigo-100 text-indigo-800'}`}>
              {metrics.freshTotal}
            </span>
          </button>

          <button
            onClick={() => { setViewScope('pending_pool'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              viewScope === 'pending_pool'
                ? 'bg-blue-600 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>📥 Pending Inquiries</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${viewScope === 'pending_pool' ? 'bg-blue-800 text-white' : 'bg-blue-100 text-blue-800'}`}>
              {metrics.pendingTotal}
            </span>
          </button>

          <button
            onClick={() => { setViewScope('due_today_overdue'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              viewScope === 'due_today_overdue'
                ? 'bg-amber-500 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>⏰ Due Today & Overdue</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${viewScope === 'due_today_overdue' ? 'bg-amber-700 text-white' : 'bg-amber-100 text-amber-800'}`}>
              {metrics.dueTodayTotal + metrics.overdueTotal}
            </span>
          </button>

          <button
            onClick={() => { setViewScope('active_pipeline'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              viewScope === 'active_pipeline'
                ? 'bg-purple-600 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>👥 In Follow-Up</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${viewScope === 'active_pipeline' ? 'bg-purple-800 text-white' : 'bg-purple-100 text-purple-800'}`}>
              {metrics.activeFresh}
            </span>
          </button>

          <button
            onClick={() => { setViewScope('old_leads'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              viewScope === 'old_leads'
                ? 'bg-slate-700 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>📁 Old Leads (Before {rolling.yesterdayLabel})</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${viewScope === 'old_leads' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'}`}>
              {metrics.oldTotal}
            </span>
          </button>

          <button
            onClick={() => { setViewScope('all_time'); setFollowUpFilter('all'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ml-auto ${
              viewScope === 'all_time'
                ? 'bg-slate-900 text-white shadow-xs font-black'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>All Records ({metrics.totalAll})</span>
          </button>
        </div>

        {/* INVESTROW-STYLE SEARCH, SERVICES, STATUS, PRIORITY & USERS FILTER BAR (Screenshots 1 & 2) */}
        <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            {/* 1. Search Input */}
            <div className="lg:col-span-4 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search leads by name, phone, route, notes, ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 h-9"
              />
              {searchTerm && (
                <button 
                  onClick={() => setSearchTerm('')} 
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* 2. All Services / Channels dropdown */}
            <div className="lg:col-span-2">
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer h-9 truncate"
              >
                <option value="all">All Inquiry Services</option>
                <option value="instant_quote">⚡ Instant Quote (Route Rate)</option>
                <option value="price_estimator">📐 Price Estimator (Volumetric)</option>
                <option value="quote_home">🏠 Quote Home (Relocation)</option>
                <option value="promo_claim">🎁 Promo Offer (10% Off)</option>
                <option value="Website">🌐 General Website Inquiry</option>
                <option value="WhatsApp Message">💬 WhatsApp Message</option>
                <option value="Phone Call">📱 Direct Phone Call</option>
                <option value="Referral">🤝 Referral</option>
                <option value="Walk-in">🏢 Walk-in</option>
              </select>
            </div>

            {/* 3. All Statuses dropdown */}
            <div className="lg:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer h-9 truncate"
              >
                <option value="all">All Statuses</option>
                <option value="New">🆕 New (Pending Pool)</option>
                <option value="Accepted">⚡ Accepted / In Follow-up</option>
                <option value="Contacted">📞 Contacted</option>
                <option value="Follow-up Scheduled">📅 Follow-up Scheduled</option>
                <option value="Quotation Sent">📋 Quotation Sent</option>
                <option value="Converted">✅ Converted (Won)</option>
                <option value="Not Converted">❌ Lost</option>
              </select>
            </div>

            {/* 4. Priority / Call Status dropdown */}
            <div className="lg:col-span-2">
              <select
                value={temperatureFilter}
                onChange={(e) => setTemperatureFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer h-9 truncate"
              >
                <option value="all">All Call Status</option>
                <option value="Hot">🔥 Hot Lead</option>
                <option value="Warm">☀️ Warm Lead</option>
                <option value="Cold">❄️ Cold Lead</option>
                <option value="Untagged">⚪ Untagged</option>
              </select>
            </div>

            {/* 5. All Users / Staff dropdown */}
            <div className="lg:col-span-2">
              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer h-9 truncate"
              >
                <option value="all">All Users</option>
                <option value="unassigned">Unassigned (Pending)</option>
                {staffList.map((st) => (
                  <option key={st._id} value={st.name || st.username}>
                    {st.name || st.username} {st.role ? `(${st.role})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Filter & Clear Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Calendar className="w-3 h-3 text-indigo-600" />
                Date Range:
              </span>
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">From</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 outline-none cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase">To</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 outline-none cursor-pointer"
                />
              </div>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => { setDateFrom(''); setDateTo(''); }}
                  className="text-xs text-rose-600 hover:text-rose-800 font-bold px-1.5 cursor-pointer"
                >
                  Clear Dates
                </button>
              )}
            </div>

            {(channelFilter !== 'all' || statusFilter !== 'all' || temperatureFilter !== 'all' || staffFilter !== 'all' || searchTerm || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setChannelFilter('all');
                  setStatusFilter('all');
                  setTemperatureFilter('all');
                  setStaffFilter('all');
                  setDateFrom('');
                  setDateTo('');
                  setSearchTerm('');
                }}
                className="px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1 cursor-pointer ml-auto"
              >
                <X className="w-3 h-3" />
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* STATUS QUICK PILLS ROW (MATCHING SCREENSHOT 1) */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 text-xs no-scrollbar">
          {[
            { id: 'all', label: 'All', count: tableLeads.length },
            { id: 'new', label: 'New', count: metrics.pendingTotal },
            { id: 'contacted', label: 'Contacted', count: allLeads.filter(l => l.status === 'Contacted').length },
            { id: 'in_followup', label: 'Interested', count: metrics.activeTotal },
            { id: 'scheduled', label: 'Meeting', count: metrics.dueTodayTotal + metrics.overdueTotal },
            { id: 'quotation', label: 'Documents', count: allLeads.filter(l => l.status === 'Quotation Sent').length },
            { id: 'converted', label: 'Converted', count: metrics.convertedTotal },
            { id: 'lost', label: 'Lost', count: metrics.lostTotal },
            { id: 'old_leads', label: `Old Leads (${metrics.oldTotal})`, count: metrics.oldTotal },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => {
                setStatusPill(pill.id);
                if (pill.id === 'old_leads') setViewScope('old_leads');
                else if (pill.id === 'all') setViewScope('fresh_20_21');
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                statusPill === pill.id
                  ? 'bg-blue-600 text-white shadow-xs font-black ring-2 ring-blue-500/30'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <span>{pill.label}</span>
              {pill.id !== 'old_leads' && (
                <span className={`px-1.5 py-0.1 rounded-full text-[10px] ${
                  statusPill === pill.id ? 'bg-blue-800 text-white font-black' : 'bg-slate-100 text-slate-600'
                }`}>
                  {pill.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* MAIN DISPLAY: TABLE VIEW (INVESTROW CRM STYLE) OR CARD DECK VIEW */}
        {displayMode === 'table' ? (
          /* =========================================================================
             INVESTROW-STYLE COMPACT TABLE VIEW (Screenshots 1 & 2)
             ========================================================================= */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1050px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                    <th className="py-3 px-3.5">ID</th>
                    <th className="py-3 px-3.5">NAME</th>
                    <th className="py-3 px-3.5">MOBILE</th>
                    <th className="py-3 px-3.5">SOURCE / RECEIVED</th>
                    <th className="py-3 px-3.5">PRODUCT</th>
                    <th className="py-3 px-3.5">STATUS</th>
                    <th className="py-3 px-3.5">ASSIGNED</th>
                    <th className="py-3 px-3.5">NEXT FOLLOW-UP</th>
                    <th className="py-3 px-3.5 text-center">ACTION</th>
                    <th className="py-3 px-3.5">EMAIL</th>
                    <th className="py-3 px-3.5">CITY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {tableLeads.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-14 text-center text-slate-400">
                        <Archive className="w-9 h-9 mx-auto text-slate-300 mb-2" />
                        <p className="font-bold text-slate-800 text-sm">No leads match your current filter</p>
                        <p className="text-xs text-slate-400 mt-0.5">Try resetting the filters or switching date range.</p>
                      </td>
                    </tr>
                  ) : (
                    tableLeads.map((lead) => {
                      const shortId = `LEAD-${(lead._id || '').slice(-4).toUpperCase()}`;
                      const assignedName = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || (lead.status === 'New' ? 'Unassigned' : 'Staff');
                      const dateBadge = getLeadDateBadge(lead);
                      const origin = getLeadOriginInfo(lead);

                      return (
                        <tr 
                          key={lead._id}
                          className="hover:bg-indigo-50/40 transition-colors group"
                        >
                          {/* 1. ID */}
                          <td className="py-3 px-3.5 font-mono text-xs font-black text-indigo-600 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedLeadForDrawer(lead)}
                              className="hover:underline flex items-center gap-1 cursor-pointer"
                              title="Open discussion & details drawer"
                            >
                              <span>{lead.convertedToBookingId || shortId}</span>
                            </button>
                          </td>

                          {/* 2. NAME & PRIORITY */}
                          <td className="py-3 px-3.5">
                            <div className="flex flex-col min-w-[130px]">
                              <button
                                type="button"
                                onClick={() => setSelectedLeadForDrawer(lead)}
                                className="font-black text-slate-900 group-hover:text-indigo-900 text-left hover:underline cursor-pointer truncate"
                                title={lead.name}
                              >
                                {lead.name || 'Guest Lead'}
                              </button>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                {lead.temperature && lead.temperature !== 'None' ? (
                                  <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-black border leading-none ${
                                    lead.temperature === 'Hot' ? 'bg-rose-50 text-rose-700 border-rose-300' :
                                    lead.temperature === 'Warm' ? 'bg-amber-50 text-amber-700 border-amber-300' :
                                    'bg-sky-50 text-sky-700 border-sky-300'
                                  }`}>
                                    {lead.temperature === 'Hot' ? '🔥 Hot' : lead.temperature === 'Warm' ? '☀️ Warm' : '❄️ Cold'}
                                  </span>
                                ) : null}
                                {lead.company && (
                                  <span className="text-[10px] text-slate-500 font-semibold truncate max-w-[110px]" title={lead.company}>
                                    {lead.company}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 3. MOBILE */}
                          <td className="py-3 px-3.5 font-mono text-xs font-bold text-slate-800 whitespace-nowrap">
                            <a
                              href={`tel:${lead.phone}`}
                              className="flex items-center gap-1.5 hover:text-emerald-700"
                              title="Click to call"
                            >
                              <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{lead.phone}</span>
                            </a>
                          </td>

                          {/* 4. SOURCE / INQUIRY PAGE & RECEIVED TIMESTAMP */}
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex flex-col items-start">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${origin.color}`}>
                                {origin.badge}
                              </span>
                              {lead.createdAt && (
                                <span className="text-[10px] text-slate-500 font-semibold mt-1 flex items-center gap-1 font-mono">
                                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>{formatDateTime(lead.createdAt)}</span>
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 5. PRODUCT / REQUIREMENT */}
                          <td className="py-3 px-3.5 text-xs text-slate-700 font-medium">
                            <div className="flex flex-col min-w-[130px] max-w-[210px]">
                              <span className="font-bold text-slate-800 truncate" title={origin.product}>
                                {origin.product}
                              </span>
                              {origin.detailsText && origin.detailsText !== origin.product && (
                                <span className="text-[10px] text-slate-500 font-medium truncate mt-0.5" title={origin.detailsText}>
                                  {origin.detailsText}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 6. STATUS */}
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              lead.status === 'Converted' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                              lead.status === 'Not Converted' ? 'bg-rose-100 text-rose-800 border border-rose-300' :
                              lead.status === 'Follow-up Scheduled' ? 'bg-purple-100 text-purple-800 border border-purple-300' :
                              lead.status === 'Quotation Sent' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                              lead.status === 'Contacted' ? 'bg-indigo-100 text-indigo-800 border border-indigo-300' :
                              lead.status === 'New' ? 'bg-amber-50 text-amber-800 border border-amber-300' :
                              'bg-blue-100 text-blue-800 border border-blue-300'
                            }`}>
                              {lead.status === 'Accepted' ? 'In Follow-up' : lead.status}
                            </span>
                          </td>

                          {/* 7. ASSIGNED */}
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-black text-[10px]">
                                {assignedName.charAt(0).toUpperCase()}
                              </div>
                              <span className="truncate max-w-[120px]">{assignedName}</span>
                            </div>
                          </td>

                          {/* 8. NEXT FOLLOW-UP */}
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            {lead.nextFollowUpDate ? (
                              (() => {
                                const now = new Date();
                                const fDate = new Date(lead.nextFollowUpDate);
                                const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                                const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
                                if (fDate < startOfToday) {
                                  return (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                      Overdue ({fDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })})
                                    </span>
                                  );
                                } else if (fDate <= endOfToday) {
                                  return (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                                      Today ({formatTimeOnly(fDate)})
                                    </span>
                                  );
                                } else {
                                  return (
                                    <span className="text-slate-600 font-semibold text-[11px]">
                                      {formatDateTime(fDate)}
                                    </span>
                                  );
                                }
                              })()
                            ) : (
                              <span className="text-slate-400 font-semibold">—</span>
                            )}
                          </td>

                          {/* 9. ACTION ICONS (MATCHING SCREENSHOT 2) */}
                          <td className="py-3 px-3.5">
                            <div className="flex items-center justify-center gap-1">
                              {/* Call Icon */}
                              <a
                                href={`tel:${lead.phone}`}
                                className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center transition-all cursor-pointer"
                                title="Direct Call"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                              </a>

                              {/* WhatsApp Icon */}
                              <a
                                href={`https://wa.me/${(lead.phone || '').replace(/\D/g, '').startsWith('91') ? (lead.phone || '').replace(/\D/g, '') : `91${(lead.phone || '').replace(/\D/g, '')}`}?text=${encodeURIComponent(`Hello ${lead.name || ''}, this is ${user?.name || 'Engineers Parcel'}. Following up regarding your inquiry!`)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center transition-all cursor-pointer"
                                title="Send WhatsApp Message"
                              >
                                <MessageSquare className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                              </a>

                              {/* View Details / Drawer Icon */}
                              <button
                                type="button"
                                onClick={() => setSelectedLeadForDrawer(lead)}
                                className="w-7 h-7 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 flex items-center justify-center transition-all cursor-pointer relative"
                                title="Open Discussion & History Drawer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                {(lead.remarks || []).length > 0 && (
                                  <span className="absolute -top-1 -right-1 px-1 py-0.1 rounded-full bg-blue-600 text-white text-[8px] font-black">
                                    {lead.remarks.length}
                                  </span>
                                )}
                              </button>

                              {/* Book Order Icon */}
                              <button
                                type="button"
                                onClick={() => navigate('/manual-booking', { state: { fromLead: lead } })}
                                className="w-7 h-7 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center transition-all cursor-pointer"
                                title="Convert & Book Order (EP ID)"
                              >
                                <Package className="w-3.5 h-3.5" />
                              </button>

                              {/* Three-Dots Menu Button (Screenshot 3 trigger) */}
                              <button
                                type="button"
                                onClick={() => setThreeDotLead(lead)}
                                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-all cursor-pointer"
                                title="More Actions & Follow-up Options"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>

                          {/* 10. EMAIL */}
                          <td className="py-3 px-3.5 text-slate-500 font-medium truncate max-w-[150px]">
                            {lead.email || '—'}
                          </td>

                          {/* 11. CITY */}
                          <td className="py-3 px-3.5 text-slate-600 font-medium whitespace-nowrap">
                            {lead.pickupCity || lead.deliveryCity || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* =========================================================================
             CARD DECK VIEW (ORIGINAL CARDS WITH KPI DASHBOARD)
             ========================================================================= */
          <>

        {/* SECTION 1: PENDING INQUIRIES POOL (PROMINENT FULL-WIDTH NOTIFICATION) */}
        {filteredPendingLeads.length > 0 && (
          <div className="bg-white rounded-2xl border border-blue-200 shadow-2xs overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-800 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-md flex items-center justify-center font-black">
                  <Inbox className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs sm:text-sm font-black text-white tracking-tight">
                      Pending Inquiries Available to Accept ({filteredPendingLeads.length})
                    </h2>
                    <span className="px-1.5 py-0.2 rounded-full bg-white text-blue-900 text-[9px] font-black uppercase tracking-wider">
                      Ready to Claim
                    </span>
                  </div>
                  <p className="text-[11px] text-blue-100 font-medium">
                    New customer inquiries waiting for someone to accept or take initiative.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {filteredPendingLeads.map(lead => {
                  const dateBadge = getLeadDateBadge(lead);
                  const origin = getLeadOriginInfo(lead);
                  return (
                    <div 
                      key={lead._id} 
                      className="border border-blue-200/90 hover:border-blue-400 bg-white rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-3.5"
                    >
                      {/* Customer Name, Phone & Date/Channel Badges */}
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-sm font-black text-slate-900 truncate" title={lead.name}>
                                {lead.name || 'Guest Lead'}
                              </h3>
                              {lead.temperature && lead.temperature !== 'None' && (
                                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black border leading-none shrink-0 ${
                                  lead.temperature === 'Hot' ? 'bg-rose-50 text-rose-700 border-rose-300' :
                                  lead.temperature === 'Warm' ? 'bg-amber-50 text-amber-700 border-amber-300' :
                                  'bg-sky-50 text-sky-700 border-sky-300'
                                }`}>
                                  {lead.temperature === 'Hot' ? '🔥 Hot' : lead.temperature === 'Warm' ? '☀️ Warm' : '❄️ Cold'}
                                </span>
                              )}
                            </div>
                            {lead.company && (
                              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 truncate mt-0.5">
                                <Building className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">{lead.company}</span>
                              </span>
                            )}
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${dateBadge.badgeClass}`}>
                            {dateBadge.label}
                          </span>
                        </div>

                        {/* Phone Number & Origin Badge */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <a 
                            href={`tel:${lead.phone}`}
                            className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1.5 font-mono"
                          >
                            <Phone className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            <span>{lead.phone}</span>
                          </a>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${origin.color}`}>
                            {origin.badge}
                          </span>
                        </div>

                        {lead.createdAt && (
                          <div className="text-[10px] text-slate-500 font-semibold flex items-center gap-1 font-mono">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Received: {formatDateTime(lead.createdAt)}</span>
                          </div>
                        )}

                        {/* Route / Service Requirement */}
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200/70 truncate">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">{origin.product}</span>
                          {origin.detailsText && origin.detailsText !== origin.product && (
                            <span className="text-slate-400 font-normal ml-auto text-[11px] shrink-0">({origin.detailsText})</span>
                          )}
                        </div>

                        {/* Notes / Requirement message */}
                        {(lead.notes || lead.details?.message || lead.details?.requirement) ? (
                          <p className="text-xs text-slate-600 italic bg-blue-50/50 px-2.5 py-1.5 rounded-xl border border-blue-100 line-clamp-2">
                            "{lead.notes || lead.details?.message || lead.details?.requirement}"
                          </p>
                        ) : (
                          <div className="h-2" />
                        )}
                      </div>

                      {/* Clean 2-Tier Action Buttons (No overflow, perfect symmetry) */}
                      <div className="space-y-2 pt-2.5 border-t border-blue-100">
                        {/* Row 1: Primary Actions - Accept Lead & Book Order in 2 equal 50% columns */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleAccept(lead._id)}
                            className="w-full py-2 px-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                            title="Accept inquiry into your active leads"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Accept</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigate('/manual-booking', { state: { fromLead: lead } })}
                            className="w-full py-2 px-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white text-xs font-black rounded-xl shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                            title="Convert this inquiry directly into an order with pre-filled details"
                          >
                            <Package className="w-3.5 h-3.5 text-indigo-200 shrink-0" />
                            <span>Book Order</span>
                          </button>
                        </div>

                        {/* Row 2: Secondary Utilities - History, Make Old (Admin), Decline */}
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLeadForDrawer(lead)}
                            className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate"
                            title="Open WhatsApp & discussion drawer"
                          >
                            <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                            <span className="truncate">History</span>
                          </button>

                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleToggleOldLead(lead, true)}
                              className="py-1.5 px-2 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate"
                              title="Move to Old Leads Archive"
                            >
                              <Archive className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">Make Old</span>
                            </button>
                          ) : (
                            <div />
                          )}

                          <button
                            type="button"
                            onClick={() => handleDecline(lead._id)}
                            className="py-1.5 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate"
                            title="Decline this inquiry"
                          >
                            <X className="w-3 h-3 text-rose-500 shrink-0" />
                            <span className="truncate">Decline</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: ACTIVE PIPELINE LEADS */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {/* Active Section Header */}
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-black">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <span>
                    {viewScope === 'fresh_20_21' ? `🌟 Fresh Active Leads (${rolling.yesterdayLabel} & ${rolling.todayLabel})` :
                     viewScope === 'old_leads' ? `📁 Old Leads Archive (Before ${rolling.yesterdayLabel})` :
                     viewScope === 'pending_pool' ? '📥 Pending Pool' :
                     viewScope === 'due_today_overdue' ? '⏰ Due Today & Overdue Follow-ups' :
                     viewScope === 'active_pipeline' ? `👥 Active Pipeline (${rolling.yesterdayLabel} & ${rolling.todayLabel})` :
                     viewScope === 'converted' ? '🎯 Converted Leads (Won Deals)' :
                     '🌐 All Records (Pipeline & Archive)'}
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800 text-[10px] font-black">
                    {displayedActiveLeads.length}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 font-medium">
                  {viewScope === 'fresh_20_21' || viewScope === 'active_pipeline'
                    ? `Showing fresh active leads from Today (${rolling.todayLabel}) & Yesterday (${rolling.yesterdayLabel}). Older leads are archived in Old Leads.`
                    : viewScope === 'old_leads'
                    ? `Historical leads recorded before ${rolling.yesterdayLabel}.`
                    : viewScope === 'all_time'
                    ? 'Showing all database records across both fresh active pipeline and archived old leads.'
                    : 'Leads currently in pipeline or archives.'}
                </p>
              </div>
            </div>

            {/* View Switcher: All Team Leads vs My Leads */}
            <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg shadow-inner text-xs font-bold">
              <button
                onClick={() => setActiveTab('all')}
                className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer ${
                  activeTab === 'all' 
                    ? 'bg-white text-slate-900 shadow-2xs font-black' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>All Team Leads</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === 'all' ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-300 text-slate-700'}`}>
                  {(viewScope === 'fresh_20_21' || viewScope === 'active_pipeline' || viewScope === 'due_today_overdue')
                    ? allLeads.filter(l => isFreshLead(l)).length
                    : (viewScope === 'old_leads' ? metrics.oldTotal : allLeads.length)}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('my')}
                className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer ${
                  activeTab === 'my' 
                    ? 'bg-white text-slate-900 shadow-2xs font-black' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>My Leads</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === 'my' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-300 text-slate-700'}`}>
                  {(viewScope === 'fresh_20_21' || viewScope === 'active_pipeline' || viewScope === 'due_today_overdue')
                    ? myLeads.filter(l => isFreshLead(l)).length
                    : (viewScope === 'old_leads' ? myLeads.filter(l => isLeadOld(l)).length : myLeads.length)}
                </span>
              </button>
            </div>
          </div>

          {/* Active Leads Cards Grid */}
          <div className="p-3 sm:p-4">
            {loading ? (
              <div className="text-center py-12 text-slate-400 text-xs">Loading leads...</div>
            ) : displayedActiveLeads.length === 0 ? (
              <div className="text-center py-12 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center font-bold">
                  <Archive className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-800">
                  {viewScope === 'fresh_20_21' || viewScope === 'active_pipeline'
                    ? `Pipeline is clear (0 active leads for ${rolling.yesterdayLabel} & ${rolling.todayLabel})`
                    : 'No leads found in this view'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {viewScope === 'fresh_20_21' || viewScope === 'active_pipeline'
                    ? `All historical leads created before ${rolling.yesterdayLabel} have been moved to the Old Leads Archive. Fresh leads will appear here as they arrive.`
                    : 'Try resetting your search or filter options.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {(viewScope === 'fresh_20_21' || viewScope === 'active_pipeline') && metrics.oldTotal > 0 && (
                    <button
                      onClick={() => setViewScope('old_leads')}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
                    >
                      View Old Leads Archive ({metrics.oldTotal})
                    </button>
                  )}
                  <button
                    onClick={() => { setViewScope('all_time'); setFollowUpFilter('all'); setSearchTerm(''); }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs"
                  >
                    View All Records ({metrics.totalAll})
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {displayedActiveLeads.map(lead => {
                  const acceptedUser = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || 'Staff Member';
                  const acceptedRole = lead.assignedTo?.role || lead.acceptedBy?.role || '';
                  const isMyLead = Boolean(
                    user && (
                      lead.assignedTo?._id?.toString() === user._id?.toString() ||
                      lead.assignedTo?.toString() === user._id?.toString() ||
                      lead.acceptedBy?._id?.toString() === user._id?.toString() ||
                      lead.acceptedBy?.toString() === user._id?.toString() ||
                      (user.name && lead.acceptedByName && lead.acceptedByName.toLowerCase() === user.name.toLowerCase())
                    )
                  );
                  const dateBadge = getLeadDateBadge(lead);
                  const origin = getLeadOriginInfo(lead);

                  return (
                    <div 
                      key={lead._id}
                      className="border border-slate-200/90 hover:border-emerald-400 bg-white rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-3"
                    >
                      {/* Top Row: Customer Name, Date Badge, Status Badge */}
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-sm font-black text-slate-900 tracking-tight truncate" title={lead.name}>
                                {lead.name || 'Guest Lead'}
                              </h3>
                              {lead.temperature && lead.temperature !== 'None' && (
                                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black border leading-none shrink-0 ${
                                  lead.temperature === 'Hot' ? 'bg-rose-50 text-rose-700 border-rose-300' :
                                  lead.temperature === 'Warm' ? 'bg-amber-50 text-amber-700 border-amber-300' :
                                  'bg-sky-50 text-sky-700 border-sky-300'
                                }`}>
                                  {lead.temperature === 'Hot' ? '🔥 Hot' : lead.temperature === 'Warm' ? '☀️ Warm' : '❄️ Cold'}
                                </span>
                              )}
                            </div>
                            {lead.company && (
                              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 truncate mt-0.5">
                                <Building className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">{lead.company}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border leading-none ${dateBadge.badgeClass}`}>
                              {dateBadge.label}
                            </span>
                            <div className="flex items-center gap-1">
                              {lead.convertedToBookingId && (
                                <Link
                                  to={`/bookings/${lead.convertedBooking || lead.convertedToBookingId}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-[9px] font-black rounded shadow-2xs transition-colors"
                                  title="View associated booking order"
                                >
                                  <Package className="w-2.5 h-2.5 text-emerald-200" />
                                  <span>{lead.convertedToBookingId}</span>
                                </Link>
                              )}
                              <span className={`inline-flex px-2 py-0.5 text-[9px] font-black rounded uppercase tracking-wider leading-none ${
                                lead.status === 'Converted' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                                lead.status === 'Not Converted' ? 'bg-rose-100 text-rose-800 border border-rose-300' :
                                lead.status === 'Follow-up Scheduled' ? 'bg-purple-100 text-purple-800 border border-purple-300' :
                                lead.status === 'Quotation Sent' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                                lead.status === 'Contacted' ? 'bg-indigo-100 text-indigo-800 border border-indigo-300' :
                                'bg-blue-100 text-blue-800 border border-blue-300'
                              }`}>
                                {lead.status === 'Accepted' ? 'In Follow-up' : lead.status}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Phone Number & Channel Pill */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <a 
                            href={`tel:${lead.phone}`}
                            className="text-xs font-bold text-slate-800 hover:text-emerald-700 flex items-center gap-1.5 font-mono"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{lead.phone}</span>
                          </a>

                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${origin.color}`}>
                            {origin.badge}
                          </span>
                        </div>

                        {lead.createdAt && (
                          <div className="text-[10px] text-slate-500 font-semibold flex items-center gap-1 font-mono">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Received: {formatDateTime(lead.createdAt)}</span>
                          </div>
                        )}

                        {/* Route / Service Requirement */}
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200/70 truncate">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">{origin.product}</span>
                          {origin.detailsText && origin.detailsText !== origin.product && (
                            <span className="text-slate-400 font-normal ml-auto text-[11px] shrink-0">({origin.detailsText})</span>
                          )}
                        </div>

                        {/* HANDLER BAR & ACTION BUTTONS */}
                        <div className="bg-slate-50/90 rounded-xl p-2.5 border border-slate-200/80 space-y-2">
                          {/* Row 1: Dedicated Handler Info (Full width, no button crunching) */}
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-2xs">
                              {acceptedUser.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block leading-none">
                                Assigned Handler
                              </span>
                              <span className="text-xs font-black text-slate-800 truncate block mt-0.5" title={acceptedUser}>
                                {acceptedUser} {acceptedRole && <span className="text-[10px] text-slate-500 font-normal">({acceptedRole})</span>}
                              </span>
                            </div>
                          </div>

                          {/* Row 2: Take Initiative Button (Prominent, clean, full width) */}
                          {!isMyLead && (
                            <button
                              type="button"
                              onClick={() => handleTakeInitiative(lead)}
                              className="w-full py-1.5 px-3 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-amber-950 text-xs font-black rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer"
                              title="Take initiative and take over this customer lead"
                            >
                              <Sparkles className="w-3.5 h-3.5 fill-current text-amber-900 shrink-0" />
                              <span>Take Initiative</span>
                            </button>
                          )}

                          {/* Row 3: Admin Actions (Reassign & Archive Old Lead in 2 equal 50% columns) */}
                          {isAdmin && (
                            <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-200/60">
                              <button
                                type="button"
                                onClick={() => openReassignModal(lead)}
                                className="w-full py-1.5 px-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer truncate"
                                title="Change assigned staff member"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">Reassign</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleOldLead(lead, !isLeadOld(lead))}
                                className={`w-full py-1.5 px-2 text-xs font-bold rounded-lg border transition-colors flex items-center justify-center gap-1.5 cursor-pointer truncate ${
                                  isLeadOld(lead)
                                    ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                                title={isLeadOld(lead) ? "Admin: Restore to Fresh 20-21 Nov Pipeline" : "Admin: Make this an Old Lead (Move to Archive)"}
                              >
                                <Archive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">{isLeadOld(lead) ? 'Restore Fresh' : 'Make Old Lead'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* NEXT FOLLOW-UP COUNTDOWN BANNER */}
                        <div>
                          {(() => {
                            if (!lead.nextFollowUpDate) {
                              return (
                                <div className="text-[11px] text-slate-400 italic flex items-center gap-1.5 py-0.5">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  <span>No next follow-up scheduled</span>
                                </div>
                              );
                            }
                            const now = new Date();
                            const fDate = new Date(lead.nextFollowUpDate);
                            const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                            const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
                            if (fDate < startOfToday) {
                              const diffDays = Math.ceil((now - fDate) / (1000 * 60 * 60 * 24));
                              return (
                                <div className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 font-bold text-[11px] border border-rose-200 flex items-center gap-1.5 animate-pulse truncate">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span className="truncate">Overdue by {diffDays}d ({formatDateTime(fDate)})</span>
                                </div>
                              );
                            } else if (fDate <= endOfToday) {
                              return (
                                <div className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 font-bold text-[11px] border border-amber-200 flex items-center gap-1.5 truncate">
                                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span className="truncate">Due Today at {formatTimeOnly(fDate)}</span>
                                </div>
                              );
                            } else {
                              return (
                                <div className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 font-semibold text-[11px] border border-emerald-200 flex items-center gap-1.5 truncate">
                                  <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span className="truncate">{formatDateTime(fDate)}</span>
                                </div>
                              );
                            }
                          })()}
                        </div>

                        {/* LAST FOLLOW-UP SNIPPET */}
                        {lead.lastFollowUpDate && (
                          <div className="bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200/80 text-xs">
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                              <span className="flex items-center gap-1 text-emerald-800 font-bold truncate">
                                <MessageSquare className="w-3 h-3 text-emerald-600 shrink-0" />
                                {lead.lastFollowUpBy?.name || 'Staff'}:
                              </span>
                              <span className="text-slate-400 font-normal shrink-0 ml-1">
                                {formatDateTime(lead.lastFollowUpDate)}
                              </span>
                            </div>
                            <p className="text-slate-700 italic truncate mt-0.5">
                              "{lead.lastFollowUpSummary}"
                            </p>
                          </div>
                        )}

                        {/* Status & Temperature Selectors - Clean non-clipping layout */}
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div className="min-w-0">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 truncate">
                              Status
                            </label>
                            <select
                              value={lead.status}
                              onChange={(e) => {
                                const newStatus = e.target.value;
                                handleUpdateStatus(lead._id, newStatus);
                                if (newStatus === 'Converted' && !lead.convertedToBookingId) {
                                  toast.success('Lead marked as Converted! Click "Convert & Book Order" to generate EP ID.');
                                }
                              }}
                              className="w-full text-xs font-bold bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-slate-800 shadow-2xs outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer truncate"
                            >
                              <option value="Accepted">Accepted</option>
                              <option value="Contacted">Contacted</option>
                              <option value="Follow-up Scheduled">Scheduled</option>
                              <option value="Quotation Sent">Quotation</option>
                              <option value="Converted">✅ Won</option>
                              <option value="Not Converted">❌ Lost</option>
                              <option value="New">New</option>
                            </select>
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 truncate">
                              Priority
                            </label>
                            <select
                              value={lead.temperature || 'None'}
                              onChange={(e) => handleUpdateTemperature(lead._id, e.target.value)}
                              className={`w-full text-xs font-black rounded-lg px-2 py-1.5 shadow-2xs outline-none cursor-pointer border truncate ${
                                lead.temperature === 'Hot' ? 'bg-rose-50 border-rose-300 text-rose-800' :
                                lead.temperature === 'Warm' ? 'bg-amber-50 border-amber-300 text-amber-800' :
                                lead.temperature === 'Cold' ? 'bg-sky-50 border-sky-300 text-sky-800' :
                                'bg-white border-slate-200 text-slate-700'
                              }`}
                            >
                              <option value="Hot">🔥 Hot</option>
                              <option value="Warm">☀️ Warm</option>
                              <option value="Cold">❄️ Cold</option>
                              <option value="None">⚪ None</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* ORDER CONVERSION CTA: Book Order with pre-filled details or view created EP order */}
                      <div className="pt-2">
                        {lead.convertedToBookingId ? (
                          <Link
                            to={`/bookings/${lead.convertedBooking || lead.convertedToBookingId}`}
                            className="w-full py-1.5 px-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-black rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                            title="View converted order details and tracking"
                          >
                            <Package className="w-3.5 h-3.5 text-emerald-200" />
                            <span>Order: {lead.convertedToBookingId}</span>
                            <ExternalLink className="w-3 h-3 opacity-80" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate('/manual-booking', { state: { fromLead: lead } })}
                            className="w-full py-1.5 px-3 bg-gradient-to-r from-indigo-600 via-indigo-700 to-emerald-700 hover:from-indigo-700 hover:to-emerald-800 text-white text-xs font-black rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                            title="Convert lead to booking: pre-fills customer info and attributes sales incentive to handler"
                          >
                            <Package className="w-3.5 h-3.5 text-amber-300" />
                            <span>Convert & Book Order</span>
                          </button>
                        )}
                      </div>

                      {/* FAST ACTION BUTTONS: WhatsApp Drawer, Direct WhatsApp, Direct Call */}
                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setSelectedLeadForDrawer(lead)}
                          className="py-2 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>History</span>
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-800 text-white text-[10px]">
                            {(lead.remarks || []).length}
                          </span>
                        </button>

                        <a
                          href={`https://wa.me/${(lead.phone || '').replace(/\D/g, '').startsWith('91') ? (lead.phone || '').replace(/\D/g, '') : `91${(lead.phone || '').replace(/\D/g, '')}`}?text=${encodeURIComponent(`Hello ${lead.name || ''}, this is ${user?.name || 'Engineers Parcel'}. Following up regarding your inquiry!`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="py-2 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600 shrink-0" />
                          <span>WhatsApp</span>
                        </a>

                        <a
                          href={`tel:${lead.phone}`}
                          className="py-2 px-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5 fill-blue-600 text-blue-600 shrink-0" />
                          <span>Call</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </>
      )}

      {/* THREE-DOTS ACTION MODAL (MATCHING SCREENSHOT 3) */}
      {threeDotLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 relative max-h-[92vh] overflow-y-auto space-y-4">
            {/* Header: Name, Mobile, Route / Product */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {threeDotLead.name || 'Guest Lead'}
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {threeDotLead.phone} • {threeDotLead.pickupCity ? `${threeDotLead.pickupCity} → ${threeDotLead.deliveryCity}` : 'Domestic Express Courier'} • 🌐 {threeDotLead.source || 'Website'} {threeDotLead.createdAt ? `• 📅 ${formatDateTime(threeDotLead.createdAt)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setThreeDotLead(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Priority & Status Updater */}
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span className="text-slate-500 uppercase tracking-wider">
                  Update Status & Priority
                </span>
                <span className="text-indigo-700">
                  Handler: {threeDotLead.acceptedByName || threeDotLead.assignedTo?.name || 'Unassigned'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={threeDotLead.status}
                  onChange={(e) => {
                    const newStatus = e.target.value;
                    handleUpdateStatus(threeDotLead._id, newStatus);
                    setThreeDotLead({ ...threeDotLead, status: newStatus });
                  }}
                  className="w-full text-xs font-bold bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-slate-800 outline-none cursor-pointer truncate"
                >
                  <option value="New">🆕 New (Pending)</option>
                  <option value="Accepted">⚡ Accepted (Follow-up)</option>
                  <option value="Contacted">📞 Contacted</option>
                  <option value="Follow-up Scheduled">📅 Scheduled</option>
                  <option value="Quotation Sent">📋 Quotation</option>
                  <option value="Converted">✅ Converted (Won)</option>
                  <option value="Not Converted">❌ Lost</option>
                </select>

                <select
                  value={threeDotLead.temperature || 'None'}
                  onChange={(e) => {
                    const newTemp = e.target.value;
                    handleUpdateTemperature(threeDotLead._id, newTemp);
                    setThreeDotLead({ ...threeDotLead, temperature: newTemp });
                  }}
                  className={`w-full text-xs font-black rounded-lg px-2 py-1.5 outline-none cursor-pointer border truncate ${
                    threeDotLead.temperature === 'Hot' ? 'bg-rose-50 border-rose-300 text-rose-800' :
                    threeDotLead.temperature === 'Warm' ? 'bg-amber-50 border-amber-300 text-amber-800' :
                    threeDotLead.temperature === 'Cold' ? 'bg-sky-50 border-sky-300 text-sky-800' :
                    'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <option value="Hot">🔥 Hot Lead</option>
                  <option value="Warm">☀️ Warm Lead</option>
                  <option value="Cold">❄️ Cold Lead</option>
                  <option value="None">⚪ Temp: None</option>
                </select>
              </div>
            </div>

            {/* 2-Column Action Tiles Grid (Matching Screenshot 3) */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* 1. View Detail */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl border border-slate-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Eye className="w-5 h-5 text-indigo-600" />
                <span className="text-xs font-black">View Detail</span>
              </button>

              {/* 2. Call Now */}
              <a
                href={`tel:${threeDotLead.phone}`}
                onClick={() => setThreeDotLead(null)}
                className="p-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-xl border border-emerald-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
              >
                <PhoneCall className="w-5 h-5 text-emerald-600" />
                <span className="text-xs font-black">Call Now</span>
              </a>

              {/* 3. Schedule Call */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-sky-50 hover:bg-sky-100 text-sky-900 rounded-xl border border-sky-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Clock className="w-5 h-5 text-sky-600" />
                <span className="text-xs font-black">Schedule Call</span>
              </button>

              {/* 4. WhatsApp / Meet */}
              <a
                href={`https://wa.me/${(threeDotLead.phone || '').replace(/\D/g, '').startsWith('91') ? (threeDotLead.phone || '').replace(/\D/g, '') : `91${(threeDotLead.phone || '').replace(/\D/g, '')}`}?text=${encodeURIComponent(`Hello ${threeDotLead.name || ''}, this is ${user?.name || 'Engineers Parcel'}. Following up regarding your inquiry!`)}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => setThreeDotLead(null)}
                className="p-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-xl border border-emerald-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
              >
                <MessageSquare className="w-5 h-5 fill-emerald-600 text-emerald-600" />
                <span className="text-xs font-black">WhatsApp / Meet</span>
              </a>

              {/* 5. Tasks / Remarks */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl border border-slate-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Calendar className="w-5 h-5 text-indigo-500" />
                <span className="text-xs font-black">Tasks & Notes</span>
              </button>

              {/* 6. Log Follow-up */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-purple-50 hover:bg-purple-100 text-purple-900 rounded-xl border border-purple-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <PhoneIncoming className="w-5 h-5 text-purple-600" />
                <span className="text-xs font-black">Log Follow-up</span>
              </button>

              {/* 7. Activity Log */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-blue-50 hover:bg-blue-100 text-blue-900 rounded-xl border border-blue-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Clock className="w-5 h-5 text-blue-600" />
                <span className="text-xs font-black">Activity Log ({(threeDotLead.remarks || []).length})</span>
              </button>

              {/* 8. Send Email */}
              <a
                href={threeDotLead.email ? `mailto:${threeDotLead.email}` : `tel:${threeDotLead.phone}`}
                onClick={() => setThreeDotLead(null)}
                className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl border border-slate-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
              >
                <Mail className="w-5 h-5 text-slate-600" />
                <span className="text-xs font-black">Send Email</span>
              </a>

              {/* 9. Edit Lead */}
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadForDrawer(threeDotLead);
                  setThreeDotLead(null);
                }}
                className="p-3 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl border border-amber-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <FileText className="w-5 h-5 text-amber-600" />
                <span className="text-xs font-black">Edit Lead</span>
              </button>

              {/* 10. Assign Lead / Take Initiative */}
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    openReassignModal(threeDotLead);
                    setThreeDotLead(null);
                  }}
                  className="p-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-xl border border-indigo-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
                >
                  <ArrowRightLeft className="w-5 h-5 text-indigo-600" />
                  <span className="text-xs font-black">Assign Lead</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    handleTakeInitiative(threeDotLead);
                    setThreeDotLead(null);
                  }}
                  className="p-3 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl border border-amber-200/80 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
                >
                  <Sparkles className="w-5 h-5 text-amber-600" />
                  <span className="text-xs font-black">Take Initiative</span>
                </button>
              )}

              {/* 11. Convert to Customer (Book Order with EP ID) */}
              <button
                type="button"
                onClick={() => {
                  navigate('/manual-booking', { state: { fromLead: threeDotLead } });
                  setThreeDotLead(null);
                }}
                className="p-3 bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-xl shadow-xs transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Package className="w-5 h-5 text-emerald-100" />
                <span className="text-xs font-black">Convert to Order</span>
              </button>

              {/* 12. Delete / Archive Lead */}
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    handleToggleOldLead(threeDotLead, !isLeadOld(threeDotLead));
                    setThreeDotLead(null);
                  }}
                  className="p-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl border border-slate-300 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
                >
                  <Archive className="w-5 h-5 text-slate-600" />
                  <span className="text-xs font-black">{isLeadOld(threeDotLead) ? 'Restore Lead' : 'Make Old Lead'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    handleDecline(threeDotLead._id);
                    setThreeDotLead(null);
                  }}
                  className="p-3 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl border border-rose-200 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95"
                >
                  <Trash2 className="w-5 h-5 text-rose-600" />
                  <span className="text-xs font-black">Decline Lead</span>
                </button>
              )}
            </div>

            {/* Close Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setThreeDotLead(null)}
                className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Lead Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsAddModalOpen(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 bg-indigo-100 text-indigo-700 rounded-xl flex items-center justify-center font-bold">
                <Plus className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Add New Lead</h3>
                <p className="text-xs text-gray-500">
                  {isAdmin 
                    ? 'Record a new lead inquiry manually from the admin desk.' 
                    : 'Enter customer inquiry details. It will be auto-assigned to you.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateLead} className="space-y-4">
              {/* Lead Source Selection */}
              <div className="bg-purple-50/70 border border-purple-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-purple-600" />
                  <span className="text-xs font-bold text-purple-900">Lead Acquisition Source</span>
                </div>
                {isAdmin ? (
                  <select
                    value={newLead.source || 'Admin Leads'}
                    onChange={(e) => setNewLead({ ...newLead, source: e.target.value })}
                    className="bg-white border border-purple-200 text-purple-900 text-xs font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer"
                  >
                    <option value="Admin Leads">🏢 Admin Desk / Office</option>
                    <option value="Website">🌐 Website Inquiry</option>
                    <option value="Referral">🤝 Referral / Word of Mouth</option>
                    <option value="Google Ads">🔍 Google Search / Ads</option>
                    <option value="Walk-in">🏬 Walk-in Customer</option>
                  </select>
                ) : (
                  <span className="px-2.5 py-0.5 bg-purple-200 text-purple-900 rounded-full text-xs font-extrabold tracking-wide">
                    Admin Desk
                  </span>
                )}
              </div>

              {/* Staff Auto-Assign Banner */}
              {!isAdmin && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2.5 text-xs text-emerald-900">
                  <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>Auto-Assignment:</strong> This lead will be automatically assigned to you for immediate follow-up.
                  </span>
                </div>
              )}

              {/* Channel & Company */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Channel / Received Via <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={newLead.channel}
                    onChange={(e) => setNewLead({ ...newLead, channel: e.target.value })}
                    className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                  >
                    <option value="WhatsApp Message">💬 WhatsApp Message</option>
                    <option value="WhatsApp Call">📞 WhatsApp Call</option>
                    <option value="Phone Call">📱 Direct Phone Call</option>
                    <option value="Website">🌐 Website Inquiry</option>
                    <option value="Referral">🤝 Referral / Word of Mouth</option>
                    <option value="Walk-in">🏢 Walk-in / Office Visit</option>
                    <option value="Other">📌 Other Channel</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Company / Business Name <span className="text-xs text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <Building className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="e.g. Acme Corp"
                      value={newLead.company}
                      onChange={(e) => setNewLead({ ...newLead, company: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Name & Phone (Always shown for both Staff and Admin) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Customer Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Patel"
                      value={newLead.name}
                      onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="tel"
                      required
                      placeholder="e.g. 9876543210"
                      value={newLead.phone}
                      onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Email Address <span className="text-xs text-gray-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="email"
                    placeholder="customer@example.com"
                    value={newLead.email}
                    onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Route & Package Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Pickup City <span className="text-xs text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="e.g. Dhanbad"
                      value={newLead.pickupCity}
                      onChange={(e) => setNewLead({ ...newLead, pickupCity: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Delivery City <span className="text-xs text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="e.g. Kolkata"
                      value={newLead.deliveryCity}
                      onChange={(e) => setNewLead({ ...newLead, deliveryCity: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Weight & Value */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Est. Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="e.g. 5"
                    value={newLead.estimatedWeight}
                    onChange={(e) => setNewLead({ ...newLead, estimatedWeight: e.target.value })}
                    className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Est. Shipment Value (₹)
                  </label>
                  <input
                    type="number"
                    step="1"
                    placeholder="e.g. 15000"
                    value={newLead.estimatedValue}
                    onChange={(e) => setNewLead({ ...newLead, estimatedValue: e.target.value })}
                    className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Lead Generator, Assigned Handler & Initial Lead Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {isAdmin ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Lead Generated By (Staff)</label>
                      <select
                        value={newLead.leadGeneratedBy}
                        onChange={(e) => setNewLead({ ...newLead, leadGeneratedBy: e.target.value })}
                        className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                      >
                        <option value="">Same as Handler / Website</option>
                        {staffList.map((st) => (
                          <option key={st._id} value={st._id}>
                            {st.name || st.username} {st.role ? `(${st.role})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Assigned Handler / Converter</label>
                      <select
                        value={newLead.assignedTo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewLead({ 
                            ...newLead, 
                            assignedTo: val,
                            status: val ? (newLead.status === 'New' ? 'Accepted' : newLead.status) : 'New'
                          });
                        }}
                        className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                      >
                        <option value="">Unassigned (Pending Inquiries Pool)</option>
                        {staffList.map((st) => (
                          <option key={st._id} value={st._id}>
                            {st.name || st.username} {st.role ? `(${st.role})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Assigned Handler</label>
                    <input
                      type="text"
                      disabled
                      value={`${user?.name || user?.username || 'You'} (Auto-Assigned)`}
                      className="w-full p-2 text-sm bg-gray-50 border border-gray-200 rounded-xl text-gray-600 font-medium"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Initial Lead Status <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={newLead.status || (newLead.assignedTo || !isAdmin ? 'Accepted' : 'New')}
                    onChange={(e) => setNewLead({ ...newLead, status: e.target.value })}
                    className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                  >
                    {isAdmin && !newLead.assignedTo && <option value="New">🆕 New (Pending Pool)</option>}
                    <option value="Accepted">⚡ Accepted / In Follow-up</option>
                    <option value="Contacted">📞 Contacted (Called / Messaged)</option>
                    <option value="Follow-up Scheduled">📅 Follow-up Scheduled</option>
                    <option value="Quotation Sent">📋 Quotation Sent</option>
                    <option value="Converted">✅ Converted (Won)</option>
                  </select>
                </div>
              </div>

              {/* Lead Temperature: Prominent Hot, Warm, Cold interactive selector */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-gray-800">
                    Lead Priority / Temperature <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Selected: <strong className="text-slate-900">{newLead.temperature === 'Hot' ? '🔥 Hot Lead' : newLead.temperature === 'Warm' ? '☀️ Warm Lead' : '❄️ Cold Lead'}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {/* Hot Lead */}
                  <button
                    type="button"
                    onClick={() => setNewLead({ ...newLead, temperature: 'Hot' })}
                    className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                      newLead.temperature === 'Hot'
                        ? 'bg-gradient-to-b from-rose-50 to-rose-100/70 border-rose-500 text-rose-900 ring-2 ring-rose-400 shadow-xs'
                        : 'bg-white hover:bg-rose-50/40 border-gray-200 text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <span className="text-lg">🔥</span>
                      <span>Hot Lead</span>
                    </div>
                    <span className="text-[10px] text-rose-700 font-bold">Urgent / High Intent</span>
                  </button>

                  {/* Warm Lead */}
                  <button
                    type="button"
                    onClick={() => setNewLead({ ...newLead, temperature: 'Warm' })}
                    className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                      newLead.temperature === 'Warm'
                        ? 'bg-gradient-to-b from-amber-50 to-amber-100/70 border-amber-500 text-amber-900 ring-2 ring-amber-400 shadow-xs'
                        : 'bg-white hover:bg-amber-50/40 border-gray-200 text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <span className="text-lg">☀️</span>
                      <span>Warm Lead</span>
                    </div>
                    <span className="text-[10px] text-amber-700 font-bold">Interested / In Talks</span>
                  </button>

                  {/* Cold Lead */}
                  <button
                    type="button"
                    onClick={() => setNewLead({ ...newLead, temperature: 'Cold' })}
                    className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                      newLead.temperature === 'Cold'
                        ? 'bg-gradient-to-b from-sky-50 to-sky-100/70 border-sky-500 text-sky-900 ring-2 ring-sky-400 shadow-xs'
                        : 'bg-white hover:bg-sky-50/40 border-gray-200 text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <span className="text-lg">❄️</span>
                      <span>Cold Lead</span>
                    </div>
                    <span className="text-[10px] text-sky-700 font-bold">Low Intent / Exploring</span>
                  </button>
                </div>
              </div>

              {/* Initial Follow-up Scheduling */}
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-2 text-amber-800 text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Schedule First Follow-Up Reminder (Optional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="datetime-local"
                    value={newLead.nextFollowUpDate}
                    onChange={(e) => setNewLead({ ...newLead, nextFollowUpDate: e.target.value })}
                    className="w-full p-1.5 text-xs border border-amber-200 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none bg-white font-medium"
                  />
                  <input
                    type="text"
                    placeholder="Follow-up note / agenda..."
                    value={newLead.nextFollowUpNote}
                    onChange={(e) => setNewLead({ ...newLead, nextFollowUpNote: e.target.value })}
                    className="w-full p-1.5 text-xs border border-amber-200 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none bg-white"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes / Requirement Details</label>
                <textarea
                  rows="2"
                  placeholder="Details about customer package, destination, special requirements, or chat summary..."
                  value={newLead.notes}
                  onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
                  className="w-full p-2.5 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-100 transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting ? 'Saving...' : !isAdmin ? 'Save & Assign to Me' : 'Save Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reassign Modal */}
      {reassignModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 relative">
            <button
              onClick={() => setReassignModal({ open: false, lead: null, selectedStaffId: '' })}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-indigo-100 text-indigo-700 rounded-xl flex items-center justify-center font-bold">
                <ArrowRightLeft className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Change Assigned Staff</h3>
                <p className="text-xs text-gray-500">Reassign this customer lead to another team member.</p>
              </div>
            </div>

            {reassignModal.lead && (
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 mb-4 text-xs space-y-1">
                <div>
                  <span className="text-gray-500 font-medium">Customer: </span>
                  <span className="font-bold text-gray-900">{reassignModal.lead.name || 'Guest Lead'}</span>
                  <span className="text-gray-400 ml-1">({reassignModal.lead.phone})</span>
                </div>
                <div>
                  <span className="text-gray-500 font-medium">Currently Handled By: </span>
                  <span className="font-bold text-indigo-700">
                    {reassignModal.lead.acceptedByName || reassignModal.lead.assignedTo?.name || 'Staff Member'}
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleReassignSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Select New Staff Member <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={reassignModal.selectedStaffId}
                  onChange={(e) => setReassignModal({ ...reassignModal, selectedStaffId: e.target.value })}
                  className="w-full p-2.5 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                >
                  <option value="">-- Choose Staff Member --</option>
                  {staffList.map(s => (
                    <option key={s._id} value={s._id}>
                      {s.name || s.username} {s.role ? `(${s.role})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setReassignModal({ open: false, lead: null, selectedStaffId: '' })}
                  className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isReassigning}
                  className="px-5 py-2 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-100 transition-all disabled:opacity-50"
                >
                  {isReassigning ? 'Updating...' : 'Confirm Reassign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Slide-Over Follow-Up Drawer */}
      <LeadFollowUpDrawer
        isOpen={!!selectedLeadForDrawer}
        onClose={() => setSelectedLeadForDrawer(null)}
        lead={selectedLeadForDrawer}
        onLeadUpdated={(updatedLead) => {
          setSelectedLeadForDrawer(updatedLead);
          fetchLeads();
          fetchReport();
        }}
        staffList={staffList}
        isAdmin={isAdmin}
        currentUser={user}
      />
    </div>
  );
}
