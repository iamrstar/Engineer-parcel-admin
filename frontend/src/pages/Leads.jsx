import React, { useState, useEffect, useMemo } from 'react';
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
  MapPin
} from 'lucide-react';
import { socket } from '../utils/socket';
import LeadFollowUpDrawer from '../components/LeadFollowUpDrawer';

export default function Leads() {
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
    channel: 'WhatsApp Message',
    pickupCity: '',
    deliveryCity: '',
    estimatedWeight: '',
    estimatedValue: '',
    source: 'Admin Leads',
    temperature: 'None',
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
        source: 'Admin Leads',
        notes: newLead.notes || '',
        temperature: newLead.temperature || 'None'
      };

      if (isAdmin && newLead.assignedTo) {
        payload.assignedTo = newLead.assignedTo;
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
          source: 'Admin Leads',
          temperature: 'None',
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

  // Filter pending leads
  const filteredPendingLeads = useMemo(() => {
    if (!searchTerm.trim()) return pendingLeads;
    const term = searchTerm.toLowerCase();
    return pendingLeads.filter(l => 
      l.name?.toLowerCase().includes(term) || 
      l.phone?.includes(term) ||
      l.email?.toLowerCase().includes(term) ||
      l.source?.toLowerCase().includes(term)
    );
  }, [pendingLeads, searchTerm]);

  // Group accepted leads by staff member for quick filtering & transparency
  const staffBreakdown = useMemo(() => {
    const counts = {};
    allLeads.forEach(l => {
      const name = l.acceptedByName || l.assignedTo?.name || l.assignedTo?.username || 'Staff Member';
      counts[name] = (counts[name] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [allLeads]);

  // Filter accepted/team leads
  const displayedActiveLeads = useMemo(() => {
    let list = activeTab === 'my' ? myLeads : allLeads;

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

    // Channel filter
    if (channelFilter !== 'all') {
      list = list.filter(l => (l.channel || 'WhatsApp Message') === channelFilter);
    }

    // Source filter
    if (sourceFilter !== 'all') {
      if (sourceFilter === 'Website') {
        list = list.filter(l => l.source !== 'Admin Leads');
      } else {
        list = list.filter(l => l.source === sourceFilter);
      }
    }

    // Staff filter (by acceptedByName or assignedTo.name or assignedTo.username)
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
  }, [activeTab, allLeads, myLeads, followUpFilter, statusFilter, channelFilter, sourceFilter, staffFilter, searchTerm]);

  const getSourceBadge = (source) => {
    // Hide 'Admin Leads' tag on the staff side
    if (!isAdmin && source === 'Admin Leads') return null;

    const isSourceAdmin = source === 'Admin Leads';
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
        isSourceAdmin 
          ? 'bg-purple-100 text-purple-800 border border-purple-200' 
          : 'bg-blue-50 text-blue-700 border border-blue-200'
      }`}>
        <Tag className="w-3 h-3" />
        {source || 'Website'}
      </span>
    );
  };

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 text-indigo-700 rounded-xl flex items-center justify-center font-bold shadow-sm">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Lead Management</h1>
              <p className="text-gray-500 text-sm mt-0.5">
                {isAdmin 
                  ? 'Track inquiries, auto-assign leads, reassign staff, and monitor conversions.' 
                  : 'Add customer inquiries and follow up on your assigned leads.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchLeads(true)}
            disabled={isRefreshing}
            className="p-2.5 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-xl transition-all shadow-sm flex items-center gap-2 text-sm font-medium"
            title="Refresh Leads"
          >
            <RotateCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-md shadow-indigo-100 transition-all active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>Add Lead</span>
          </button>
        </div>
      </div>

      {/* OVERDUE FOLLOW-UP ALERT BANNER */}
      {followUpCounts.overdue > 0 && (
        <div 
          onClick={() => {
            setFollowUpFilter('overdue');
            setActiveTab('all');
          }}
          className="mb-6 p-4 bg-gradient-to-r from-rose-500 via-rose-600 to-red-700 text-white rounded-2xl shadow-lg flex items-center justify-between gap-4 cursor-pointer hover:shadow-xl transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center font-black animate-bounce">
              <AlertTriangle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h4 className="font-black text-sm">
                Action Required: {followUpCounts.overdue} Overdue Follow-up Call{followUpCounts.overdue > 1 ? 's' : ''}!
              </h4>
              <p className="text-xs text-rose-100 mt-0.5">
                These customers were scheduled for a call or WhatsApp follow-up before today. Click here to review and take action now.
              </p>
            </div>
          </div>
          <span className="px-3.5 py-1.5 bg-white text-rose-700 rounded-xl font-bold text-xs shrink-0 shadow-xs">
            Review Overdue ({followUpCounts.overdue}) &rarr;
          </span>
        </div>
      )}

      {/* Summary Report & Follow-up Cards - Interactive Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 mb-8">
        {/* 1. Overdue Calls */}
        <div 
          onClick={() => {
            setFollowUpFilter(followUpFilter === 'overdue' ? 'all' : 'overdue');
            setActiveTab('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            followUpFilter === 'overdue'
              ? 'bg-rose-500 text-white border-rose-500 ring-2 ring-rose-500/30 shadow-md'
              : 'bg-white hover:border-rose-300 border-gray-200'
          }`}
          title="Click to view Overdue follow-ups"
        >
          <div className="flex items-center justify-center gap-1.5">
            <AlertTriangle className={`w-3.5 h-3.5 ${followUpFilter === 'overdue' ? 'text-white' : 'text-rose-500'}`} />
            <p className={`text-[11px] font-bold uppercase tracking-wider ${followUpFilter === 'overdue' ? 'text-rose-100' : 'text-gray-500'}`}>
              Overdue Calls
            </p>
          </div>
          <p className={`text-2xl font-black mt-1 ${followUpFilter === 'overdue' ? 'text-white' : 'text-rose-600'}`}>
            {followUpCounts.overdue}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${followUpFilter === 'overdue' ? 'text-rose-200' : 'text-rose-600/80'}`}>
            Requires immediate call
          </p>
        </div>

        {/* 2. Due Today */}
        <div 
          onClick={() => {
            setFollowUpFilter(followUpFilter === 'due_today' ? 'all' : 'due_today');
            setActiveTab('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            followUpFilter === 'due_today'
              ? 'bg-amber-500 text-white border-amber-500 ring-2 ring-amber-500/30 shadow-md'
              : 'bg-white hover:border-amber-300 border-gray-200'
          }`}
          title="Click to view follow-ups due today"
        >
          <div className="flex items-center justify-center gap-1.5">
            <Clock className={`w-3.5 h-3.5 ${followUpFilter === 'due_today' ? 'text-white' : 'text-amber-500'}`} />
            <p className={`text-[11px] font-bold uppercase tracking-wider ${followUpFilter === 'due_today' ? 'text-amber-100' : 'text-gray-500'}`}>
              Due Today
            </p>
          </div>
          <p className={`text-2xl font-black mt-1 ${followUpFilter === 'due_today' ? 'text-white' : 'text-amber-600'}`}>
            {followUpCounts.dueToday}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${followUpFilter === 'due_today' ? 'text-amber-200' : 'text-amber-600/80'}`}>
            Scheduled for today
          </p>
        </div>

        {/* 3. Upcoming Scheduled */}
        <div 
          onClick={() => {
            setFollowUpFilter(followUpFilter === 'upcoming' ? 'all' : 'upcoming');
            setActiveTab('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            followUpFilter === 'upcoming'
              ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-600/30 shadow-md'
              : 'bg-white hover:border-blue-300 border-gray-200'
          }`}
          title="Click to view upcoming scheduled follow-ups"
        >
          <div className="flex items-center justify-center gap-1.5">
            <Calendar className={`w-3.5 h-3.5 ${followUpFilter === 'upcoming' ? 'text-white' : 'text-blue-500'}`} />
            <p className={`text-[11px] font-bold uppercase tracking-wider ${followUpFilter === 'upcoming' ? 'text-blue-100' : 'text-gray-500'}`}>
              Upcoming
            </p>
          </div>
          <p className={`text-2xl font-black mt-1 ${followUpFilter === 'upcoming' ? 'text-white' : 'text-blue-600'}`}>
            {followUpCounts.upcoming}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${followUpFilter === 'upcoming' ? 'text-blue-200' : 'text-blue-600/80'}`}>
            Future dates
          </p>
        </div>

        {/* 4. Total Team Leads */}
        <div 
          onClick={() => {
            setFollowUpFilter('all');
            setStatusFilter('all');
            setSourceFilter('all');
            setStaffFilter('all');
            setChannelFilter('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            followUpFilter === 'all' && statusFilter === 'all' && sourceFilter === 'all' && staffFilter === 'all' && channelFilter === 'all'
              ? 'bg-gray-900 text-white border-gray-900 ring-2 ring-gray-900/20 shadow-md'
              : 'bg-white hover:border-gray-300 border-gray-200'
          }`}
          title="Click to view all leads"
        >
          <p className={`text-[11px] font-bold uppercase tracking-wider ${followUpFilter === 'all' && statusFilter === 'all' ? 'text-gray-300' : 'text-gray-500'}`}>
            Total Leads
          </p>
          <p className={`text-2xl font-black mt-1 ${followUpFilter === 'all' && statusFilter === 'all' ? 'text-white' : 'text-gray-900'}`}>
            {allLeads.length + pendingLeads.length}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${followUpFilter === 'all' && statusFilter === 'all' ? 'text-gray-400' : 'text-gray-500'}`}>
            All in pipeline
          </p>
        </div>

        {/* 5. Converted */}
        <div 
          onClick={() => {
            setStatusFilter(statusFilter === 'Converted' ? 'all' : 'Converted');
            setFollowUpFilter('all');
            setActiveTab('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            statusFilter === 'Converted'
              ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-600/30 shadow-md'
              : 'bg-white hover:border-emerald-300 border-gray-200'
          }`}
          title="Click to see Converted leads"
        >
          <div className="flex items-center justify-center gap-1.5">
            <CheckCircle2 className={`w-3.5 h-3.5 ${statusFilter === 'Converted' ? 'text-white' : 'text-emerald-500'}`} />
            <p className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'Converted' ? 'text-emerald-100' : 'text-gray-500'}`}>
              Converted (Won)
            </p>
          </div>
          <p className={`text-2xl font-black mt-1 ${statusFilter === 'Converted' ? 'text-white' : 'text-emerald-600'}`}>
            {report.convertedLeads}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${statusFilter === 'Converted' ? 'text-emerald-200' : 'text-emerald-600/80'}`}>
            Won deals
          </p>
        </div>

        {/* 6. Not Converted */}
        <div 
          onClick={() => {
            setStatusFilter(statusFilter === 'Not Converted' ? 'all' : 'Not Converted');
            setFollowUpFilter('all');
            setActiveTab('all');
          }}
          className={`cursor-pointer p-4 rounded-2xl shadow-xs border transition-all text-center ${
            statusFilter === 'Not Converted'
              ? 'bg-rose-500 text-white border-rose-500 ring-2 ring-rose-500/30 shadow-md'
              : 'bg-white hover:border-rose-300 border-gray-200'
          }`}
          title="Click to see Not Converted leads"
        >
          <div className="flex items-center justify-center gap-1.5">
            <XCircle className={`w-3.5 h-3.5 ${statusFilter === 'Not Converted' ? 'text-white' : 'text-rose-500'}`} />
            <p className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'Not Converted' ? 'text-rose-100' : 'text-gray-500'}`}>
              Lost
            </p>
          </div>
          <p className={`text-2xl font-black mt-1 ${statusFilter === 'Not Converted' ? 'text-white' : 'text-rose-600'}`}>
            {report.notConvertedLeads}
          </p>
          <p className={`text-[10px] mt-0.5 font-semibold ${statusFilter === 'Not Converted' ? 'text-rose-200' : 'text-rose-600/80'}`}>
            Not closed
          </p>
        </div>
      </div>

      {/* Search Input Bar & Staff Acceptance Quick Chips */}
      <div className="mb-6 space-y-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by customer name, phone, staff or source..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
          />
          {searchTerm && (
            <button 
              onClick={() => setSearchTerm('')} 
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Who Accepted What Quick Chips */}
        {staffBreakdown.length > 0 && (
          <div className="p-3.5 bg-white rounded-2xl border border-emerald-100/80 shadow-2xs flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-emerald-950 uppercase tracking-wider mr-1 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-emerald-600" />
              Accepted By Staff:
            </span>
            <button
              onClick={() => { setStaffFilter('all'); setActiveTab('all'); }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                staffFilter === 'all'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              All Team ({allLeads.length})
            </button>
            {staffBreakdown.map(({ name, count }) => (
              <button
                key={name}
                onClick={() => {
                  setStaffFilter(staffFilter === name ? 'all' : name);
                  setActiveTab('all');
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  staffFilter === name
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/60'
                }`}
                title={`Filter leads accepted by ${name}`}
              >
                <span>{name}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  staffFilter === name ? 'bg-emerald-800 text-white' : 'bg-emerald-200 text-emerald-900'
                }`}>
                  {count}
                </span>
              </button>
            ))}

            {(staffFilter !== 'all' || statusFilter !== 'all' || sourceFilter !== 'all' || searchTerm) && (
              <button
                onClick={() => {
                  setStaffFilter('all');
                  setStatusFilter('all');
                  setSourceFilter('all');
                  setSearchTerm('');
                }}
                className="ml-auto text-xs font-semibold text-rose-600 hover:underline flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Reset filters
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Pending Leads Column */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
          <div className="bg-blue-50/80 px-6 py-4 border-b border-blue-100 flex items-center justify-between">
            <h2 className="text-base font-bold text-blue-950 flex items-center gap-2">
              <span className="bg-blue-600 text-white text-xs px-2.5 py-0.5 rounded-full font-extrabold">
                {filteredPendingLeads.length}
              </span>
              Pending Leads Available
            </h2>
            <span className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Ready to Accept</span>
          </div>

          <div className="p-6 flex-1 overflow-y-auto max-h-[750px]">
            {loading ? (
              <div className="text-center py-12 text-gray-400">Loading pending leads...</div>
            ) : filteredPendingLeads.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-500 font-medium">No pending leads available.</p>
                <p className="text-gray-400 text-xs mt-1">New inquiries from the website or manual admin entry will appear here.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPendingLeads.map(lead => (
                  <div 
                    key={lead._id} 
                    className="border border-gray-200 hover:border-blue-300 rounded-xl p-4 bg-white hover:shadow-md transition-all flex flex-col gap-3"
                  >
                    {/* Top Row: Name, Company, Channel & Phone */}
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-gray-900">
                            {lead.name || 'Guest Lead'}
                          </h3>
                          {lead.company && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1">
                              <Building className="w-2.5 h-2.5 text-slate-500" />
                              {lead.company}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-sm text-gray-600 font-medium flex-wrap">
                          <a href={`tel:${lead.phone}`} className="flex items-center gap-1 hover:text-blue-600 font-bold">
                            <Phone className="h-3.5 w-3.5 text-blue-500" />
                            {lead.phone}
                          </a>
                          {lead.email && (
                            <a href={`mailto:${lead.email}`} className="flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600">
                              <Mail className="h-3 w-3 text-gray-400" />
                              {lead.email}
                            </a>
                          )}
                          {(lead.pickupCity || lead.deliveryCity) && (
                            <span className="flex items-center gap-1 text-xs text-slate-600">
                              <MapPin className="h-3 w-3 text-emerald-600" />
                              {lead.pickupCity || 'Any'} → {lead.deliveryCity || 'Any'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {lead.channel || lead.source || 'WhatsApp'}
                        </span>
                        {getSourceBadge(lead.source)}
                      </div>
                    </div>

                    {/* Date & Time Section */}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded-lg border border-gray-100">
                      <div className="flex items-center gap-1.5 font-medium text-gray-700">
                        <Calendar className="h-3.5 w-3.5 text-blue-500" />
                        <span>Date:</span>
                        <span className="font-semibold text-gray-900">{formatDateTime(lead.createdAt)}</span>
                      </div>
                      {lead.createdByName && (
                        <div className="flex items-center gap-1 text-xs text-gray-500 ml-auto">
                          <UserIcon className="h-3 w-3 text-gray-400" />
                          <span>Added by: <span className="font-medium text-gray-700">{lead.createdByName}</span></span>
                        </div>
                      )}
                    </div>

                    {/* Notes / Details if available */}
                    {(lead.notes || lead.details?.message || lead.details?.requirement) && (
                      <div className="text-xs text-gray-600 bg-blue-50/40 p-2.5 rounded-lg border border-blue-100/50">
                        <span className="font-semibold text-blue-900">Notes: </span>
                        {lead.notes || lead.details?.message || lead.details?.requirement}
                      </div>
                    )}

                    {/* Quick WhatsApp & Call Action Row */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <a
                        href={`https://wa.me/${(lead.phone || '').replace(/\D/g, '').startsWith('91') ? (lead.phone || '').replace(/\D/g, '') : `91${(lead.phone || '').replace(/\D/g, '')}`}?text=${encodeURIComponent(`Hello ${lead.name || ''}, this is ${user?.name || 'Engineers Parcel'}. Connecting regarding your courier inquiry!`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                        <span>WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedLeadForDrawer(lead)}
                        className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1"
                      >
                        <Clock className="w-3.5 h-3.5 text-slate-600" />
                        <span>History ({(lead.remarks || []).length})</span>
                      </button>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                      <button
                        onClick={() => handleDecline(lead._id)}
                        className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold rounded-lg transition-colors flex items-center gap-1"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline
                      </button>
                      <button
                        onClick={() => handleAccept(lead._id)}
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm shadow-emerald-100 transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Accept Lead
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Accepted Leads Column (With Tabs for My Leads vs All Team Leads) */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
          <div className="bg-emerald-50/80 px-6 py-4 border-b border-emerald-100 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* View Switcher Tabs: All Team Leads vs My Leads */}
              <div className="flex items-center bg-white p-1 rounded-xl border border-emerald-200 shadow-xs">
                <button
                  onClick={() => setActiveTab('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'all' 
                      ? 'bg-emerald-600 text-white shadow-sm' 
                      : 'text-gray-600 hover:text-emerald-700'
                  }`}
                >
                  <span>All Team Leads</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === 'all' ? 'bg-emerald-800 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    {allLeads.length}
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab('my')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'my' 
                      ? 'bg-emerald-600 text-white shadow-sm' 
                      : 'text-gray-600 hover:text-emerald-700'
                  }`}
                >
                  <span>My Leads</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === 'my' ? 'bg-emerald-800 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    {myLeads.length}
                  </span>
                </button>
              </div>

              {/* Status Filter Dropdown */}
              <div className="flex items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-white border border-emerald-200 text-emerald-950 font-semibold rounded-lg px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                >
                  <option value="all">All Statuses ({activeTab === 'my' ? myLeads.length : allLeads.length})</option>
                  <option value="Accepted">Accepted / Follow-up ({report.acceptedLeads})</option>
                  <option value="Converted">✅ Converted ({report.convertedLeads})</option>
                  <option value="Not Converted">❌ Not Converted ({report.notConvertedLeads})</option>
                </select>
              </div>
            </div>

            {/* Active Filters Bar / Staff Dropdown */}
            {activeTab === 'all' && staffBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-100 text-xs">
                <span className="font-bold text-emerald-900 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Filter by Staff:
                </span>
                <select
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  className="bg-white border border-emerald-200 text-gray-800 font-medium rounded-lg px-2.5 py-1 text-xs focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                >
                  <option value="all">All Staff Members ({allLeads.length})</option>
                  {staffBreakdown.map(({ name, count }) => (
                    <option key={name} value={name}>
                      {name} ({count} leads)
                    </option>
                  ))}
                </select>

                {(statusFilter !== 'all' || staffFilter !== 'all' || sourceFilter !== 'all') && (
                  <button
                    onClick={() => {
                      setStatusFilter('all');
                      setStaffFilter('all');
                      setSourceFilter('all');
                    }}
                    className="ml-auto text-emerald-700 hover:text-emerald-900 font-semibold underline text-[11px]"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="p-6 flex-1 overflow-y-auto max-h-[750px]">
            {loading ? (
              <div className="text-center py-12 text-gray-400">Loading accepted leads...</div>
            ) : displayedActiveLeads.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-500 font-medium">
                  {activeTab === 'my' ? "You haven't accepted any leads yet." : "No leads found matching current filters."}
                </p>
                <p className="text-gray-400 text-xs mt-1">
                  {activeTab === 'my' 
                    ? "Click 'All Team Leads' above to view team follow-ups, or accept pending leads from the left." 
                    : "Try resetting your search or status filters."}
                </p>
                {activeTab === 'my' && allLeads.length > 0 && (
                  <button
                    onClick={() => setActiveTab('all')}
                    className="mt-3 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
                  >
                    View All Team Leads ({allLeads.length})
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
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
                  return (
                    <div 
                      key={lead._id} 
                      className="border border-gray-200 hover:border-emerald-300 rounded-xl p-4 bg-white hover:shadow-md transition-all flex flex-col gap-3"
                    >
                      {/* Top Row: Name, Company, Status Badge, Channel Badge */}
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-gray-900">
                              {lead.name || 'Guest Lead'}
                            </h3>
                            {lead.company && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1">
                                <Building className="w-2.5 h-2.5 text-slate-500" />
                                {lead.company}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-sm text-gray-600 font-medium flex-wrap">
                            <a href={`tel:${lead.phone}`} className="flex items-center gap-1 hover:text-emerald-600 font-bold">
                              <Phone className="h-3.5 w-3.5 text-gray-400" />
                              {lead.phone}
                            </a>
                            {lead.email && (
                              <a href={`mailto:${lead.email}`} className="flex items-center gap-1 text-xs text-gray-500 hover:text-emerald-600">
                                <Mail className="h-3 w-3 text-gray-400" />
                                {lead.email}
                              </a>
                            )}
                            {(lead.pickupCity || lead.deliveryCity) && (
                              <span className="flex items-center gap-1 text-xs text-slate-600">
                                <MapPin className="h-3 w-3 text-emerald-600" />
                                {lead.pickupCity || 'Any'} → {lead.deliveryCity || 'Any'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <span className={`inline-flex px-2.5 py-0.5 text-xs font-extrabold rounded-full ${
                            lead.status === 'Converted' ? 'bg-green-100 text-green-800 border border-green-200' :
                            lead.status === 'Not Converted' ? 'bg-red-100 text-red-800 border border-red-200' :
                            lead.status === 'Follow-up Scheduled' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                            lead.status === 'Quotation Sent' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                            lead.status === 'Contacted' ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' :
                            'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}>
                            {lead.status === 'Accepted' ? 'In Follow-up' : lead.status}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {lead.channel || lead.source || 'WhatsApp'}
                          </span>
                        </div>
                      </div>

                      {/* Prominent Banner: Who Accepted the Lead + Timestamps + Admin Reassign */}
                      <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200/70 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs shadow-xs">
                              {acceptedUser.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider">
                                  Accepted By:
                                </span>
                                <span className="text-sm font-black text-gray-900">
                                  {acceptedUser}
                                </span>
                                {acceptedRole && (
                                  <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full uppercase bg-emerald-200 text-emerald-900">
                                    {acceptedRole}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[11px] text-gray-500 mt-0.5">
                                <Clock className="h-3 w-3 text-emerald-600" />
                                <span>Accepted on: <strong className="text-gray-800 font-semibold">{formatDateTime(lead.acceptedAt || lead.updatedAt || lead.createdAt)}</strong></span>
                              </div>
                            </div>
                          </div>

                          {/* Take Initiative & Admin Change / Reassign Button */}
                          <div className="ml-auto flex items-center gap-1.5 flex-wrap">
                            {!isMyLead && (
                              <button
                                type="button"
                                onClick={() => handleTakeInitiative(lead)}
                                className="px-2.5 py-1 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-amber-950 text-xs font-black rounded-lg shadow-xs transition-all flex items-center gap-1 active:scale-95 cursor-pointer"
                                title="Take initiative and take over this customer lead"
                              >
                                <Sparkles className="w-3.5 h-3.5 fill-current text-amber-900" />
                                <span>Take Initiative</span>
                              </button>
                            )}

                            {isAdmin && (
                              <button
                                onClick={() => openReassignModal(lead)}
                                className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-indigo-700 text-xs font-bold rounded-lg border border-indigo-200 transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                                title="Change assigned staff member"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Reassign</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Received / Created timestamp */}
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500 pt-1.5 border-t border-emerald-200/50">
                          <Calendar className="h-3 w-3 text-gray-400" />
                          <span>Inquiry Received: <strong className="text-gray-700 font-semibold">{formatDateTime(lead.createdAt)}</strong></span>
                          {lead.createdByName && (
                            <span className="text-gray-400 ml-auto">Added by: {lead.createdByName}</span>
                          )}
                        </div>
                      </div>

                      {/* NEXT FOLLOW-UP BADGE */}
                      <div className="flex items-center justify-between text-xs py-1 px-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-bold text-slate-700">Next Follow-up:</span>
                          {(() => {
                            if (!lead.nextFollowUpDate) return <span className="text-slate-400 italic">Not scheduled</span>;
                            const now = new Date();
                            const fDate = new Date(lead.nextFollowUpDate);
                            const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                            const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
                            if (fDate < startOfToday) {
                              const diffDays = Math.ceil((now - fDate) / (1000 * 60 * 60 * 24));
                              return (
                                <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-extrabold text-[11px] border border-rose-300 animate-pulse">
                                  🔴 Overdue by {diffDays}d ({formatDateTime(fDate)})
                                </span>
                              );
                            } else if (fDate <= endOfToday) {
                              return (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-extrabold text-[11px] border border-amber-300">
                                  🟡 Due Today ({formatTimeOnly(fDate)})
                                </span>
                              );
                            } else {
                              return (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-bold text-[11px] border border-emerald-300">
                                  🟢 {formatDateTime(fDate)}
                                </span>
                              );
                            }
                          })()}
                        </div>
                      </div>

                      {/* LAST FOLLOW-UP SNIPPET PREVIEW */}
                      {lead.lastFollowUpDate ? (
                        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 text-xs">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                            <span className="flex items-center gap-1 text-emerald-800">
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              Last Follow-up by {lead.lastFollowUpBy?.name || 'Staff'}:
                            </span>
                            <span className="text-slate-400 font-normal">
                              {formatDateTime(lead.lastFollowUpDate)}
                            </span>
                          </div>
                          <p className="text-slate-800 mt-1 italic line-clamp-2">
                            "{lead.lastFollowUpSummary}"
                          </p>
                        </div>
                      ) : null}

                      {/* Notes / Details if present */}
                      {(lead.notes || lead.details?.message) && (
                        <div className="text-xs text-gray-600 bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                          <span className="font-semibold text-gray-700">Initial Notes: </span>
                          {lead.notes || lead.details?.message}
                        </div>
                      )}

                      {/* Status and Temperature Controls (Full 6 Stages) */}
                      <div className="grid grid-cols-2 gap-3 mt-1 bg-gray-50 p-2.5 rounded-xl border border-gray-100">
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Pipeline Status</label>
                          <select
                            value={lead.status}
                            onChange={(e) => handleUpdateStatus(lead._id, e.target.value)}
                            className="w-full text-xs font-bold bg-white border border-gray-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                          >
                            <option value="New">New Lead</option>
                            <option value="Accepted">Accepted / Assigned</option>
                            <option value="Contacted">Contacted</option>
                            <option value="Follow-up Scheduled">Follow-up Scheduled</option>
                            <option value="Quotation Sent">Quotation Sent</option>
                            <option value="Converted">✅ Converted (Won)</option>
                            <option value="Not Converted">❌ Not Converted (Lost)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Temperature</label>
                          <select
                            value={lead.temperature || 'None'}
                            onChange={(e) => handleUpdateTemperature(lead._id, e.target.value)}
                            className="w-full text-xs font-medium bg-white border border-gray-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                          >
                            <option value="None">Not Set</option>
                            <option value="Hot">🔥 Hot Lead</option>
                            <option value="Warm">☀️ Warm Lead</option>
                            <option value="Cold">❄️ Cold Lead</option>
                          </select>
                        </div>
                      </div>

                      {/* FAST ACTION BUTTONS: WhatsApp Drawer, Direct WhatsApp, Direct Call */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setSelectedLeadForDrawer(lead)}
                          className="sm:col-span-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>WhatsApp History</span>
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-800 text-white text-[10px]">
                            {(lead.remarks || []).length}
                          </span>
                        </button>

                        <a
                          href={`https://wa.me/${(lead.phone || '').replace(/\D/g, '').startsWith('91') ? (lead.phone || '').replace(/\D/g, '') : `91${(lead.phone || '').replace(/\D/g, '')}`}?text=${encodeURIComponent(`Hello ${lead.name || ''}, this is ${user?.name || 'Engineers Parcel'}. Following up regarding your inquiry!`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                          <span>WhatsApp</span>
                        </a>

                        <a
                          href={`tel:${lead.phone}`}
                          className="py-2 px-3 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5 fill-blue-600 text-blue-600" />
                          <span>Call</span>
                        </a>
                      </div>

                      {/* Chat Remarks Section */}
                      {renderRemarksSection(lead, 'emerald')}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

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
              {/* Source Notice - Only shown on Admin side */}
              {isAdmin && (
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-purple-600" />
                    <span className="text-xs font-bold text-purple-900">Lead Source</span>
                  </div>
                  <span className="px-2.5 py-0.5 bg-purple-200 text-purple-900 rounded-full text-xs font-extrabold tracking-wide">
                    Admin Leads
                  </span>
                </div>
              )}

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

              {/* Assigned To (Admin only) & Temperature */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {isAdmin ? (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Assigned To (Staff)</label>
                    <select
                      value={newLead.assignedTo}
                      onChange={(e) => setNewLead({ ...newLead, assignedTo: e.target.value })}
                      className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                    >
                      <option value="">Unassigned (Pending Pool)</option>
                      {staffList.map((st) => (
                        <option key={st._id} value={st._id}>
                          {st.name || st.username} {st.role ? `(${st.role})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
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
                  <label className="block text-xs font-bold text-gray-700 mb-1">Lead Temperature</label>
                  <select
                    value={newLead.temperature}
                    onChange={(e) => setNewLead({ ...newLead, temperature: e.target.value })}
                    className="w-full p-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                  >
                    <option value="None">None</option>
                    <option value="Hot">🔥 Hot Lead</option>
                    <option value="Warm">☀️ Warm Lead</option>
                    <option value="Cold">❄️ Cold Lead</option>
                  </select>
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
