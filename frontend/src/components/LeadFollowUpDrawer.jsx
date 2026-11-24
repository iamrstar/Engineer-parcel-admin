import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import {
  X,
  Phone,
  MessageSquare,
  Clock,
  Calendar,
  User as UserIcon,
  Building,
  MapPin,
  Flame,
  Sun,
  Snowflake,
  Send,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Bell,
  Mail,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Sparkles,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  FileText,
  UserCheck,
  ArrowRightLeft,
  Archive,
  Package
} from 'lucide-react';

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
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

const formatDateOnly = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';

  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export default function LeadFollowUpDrawer({
  isOpen,
  onClose,
  lead,
  onLeadUpdated,
  staffList = [],
  isAdmin = false,
  currentUser = null
}) {
  if (!isOpen || !lead) return null;

  const navigate = useNavigate();
  const chatBottomRef = useRef(null);

  // Follow-up interaction form state
  const [interactionType, setInteractionType] = useState('whatsapp_call'); // 'whatsapp_call' | 'whatsapp_msg' | 'call_outgoing' | 'call_incoming' | 'note'
  const [discussionText, setDiscussionText] = useState('');
  const [callDuration, setCallDuration] = useState('');
  const [leadStatus, setLeadStatus] = useState(lead.status || 'Contacted');
  const [leadTemp, setLeadTemp] = useState(lead.temperature || 'Warm');

  // Next follow-up scheduling state
  const [scheduleNext, setScheduleNext] = useState(false);
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [nextFollowUpNote, setNextFollowUpNote] = useState('');
  const [sendEmailNotification, setSendEmailNotification] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isTakingInitiative, setIsTakingInitiative] = useState(false);
  const [takeOverOwnership, setTakeOverOwnership] = useState(false);
  const [isTogglingOld, setIsTogglingOld] = useState(false);

  // Check if the current user is already the primary handler
  const isCurrentHandler = Boolean(
    currentUser &&
    (
      lead.assignedTo?._id?.toString() === currentUser._id?.toString() ||
      lead.assignedTo?.toString() === currentUser._id?.toString() ||
      lead.acceptedBy?._id?.toString() === currentUser._id?.toString() ||
      lead.acceptedBy?.toString() === currentUser._id?.toString() ||
      (currentUser.name && lead.acceptedByName && lead.acceptedByName.toLowerCase() === currentUser.name.toLowerCase())
    )
  );

  // Sync state when lead changes
  useEffect(() => {
    if (lead) {
      setLeadStatus(lead.status || 'Contacted');
      setLeadTemp(lead.temperature || 'None');
      setTakeOverOwnership(!isCurrentHandler);
      if (lead.nextFollowUpDate) {
        try {
          const d = new Date(lead.nextFollowUpDate);
          // Format for datetime-local input: YYYY-MM-DDTHH:mm
          const pad = (n) => String(n).padStart(2, '0');
          const localIso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
          setNextFollowUpDate(localIso);
          setNextFollowUpNote(lead.nextFollowUpNote || '');
          setScheduleNext(true);
        } catch (e) {
          setNextFollowUpDate('');
        }
      } else {
        setNextFollowUpDate('');
        setNextFollowUpNote('');
        setScheduleNext(false);
      }
    }
  }, [lead, isCurrentHandler]);

  // Scroll to bottom of chat feed when opened or remarks change
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [lead?.remarks, isOpen]);

  const getAuthHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return { headers: { Authorization: `Bearer ${token}` } };
  };

  // Quick preset shortcuts for Next Follow-up
  const setQuickDate = (hoursAhead, label = '') => {
    const target = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
    // Round to nearest 15 mins
    target.setMinutes(Math.ceil(target.getMinutes() / 15) * 15, 0, 0);

    const pad = (n) => String(n).padStart(2, '0');
    const isoString = `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
    setNextFollowUpDate(isoString);
    setScheduleNext(true);
    if (!nextFollowUpNote && label) {
      setNextFollowUpNote(`Follow up regarding: ${label}`);
    }
  };

  // Take Initiative on this lead
  const handleTakeInitiative = async () => {
    if (isCurrentHandler) {
      toast.success('You are already the primary handler for this lead!');
      return;
    }
    const prevName = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || 'Team Pool';
    if (!window.confirm(`Take initiative on this lead from ${prevName}? You will become the primary handler responsible for following up with this customer.`)) {
      return;
    }

    try {
      setIsTakingInitiative(true);
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/take-initiative`,
        {},
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(res.data.message || 'You have taken initiative on this lead!');
        if (onLeadUpdated) {
          onLeadUpdated(res.data.lead);
        }
      }
    } catch (err) {
      console.error('Error taking initiative:', err);
      toast.error(err.response?.data?.message || 'Failed to take initiative on lead');
    } finally {
      setIsTakingInitiative(false);
    }
  };

  // Submit Follow-up Log
  const handleSubmitFollowUp = async (e) => {
    if (e) e.preventDefault();
    if (!discussionText.trim()) {
      return toast.error('Please enter discussion notes or call summary');
    }

    try {
      setIsSubmitting(true);

      const payload = {
        type: interactionType,
        text: discussionText.trim(),
        callDuration: callDuration.trim(),
        status: leadStatus,
        temperature: leadTemp,
        sendEmailNotification: scheduleNext && sendEmailNotification,
        takeOver: !isCurrentHandler && takeOverOwnership
      };

      if (scheduleNext && nextFollowUpDate) {
        payload.nextFollowUpDate = new Date(nextFollowUpDate).toISOString();
        payload.nextFollowUpNote = nextFollowUpNote.trim();
      }

      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/follow-up`,
        payload,
        getAuthHeaders()
      );

      if (res.data.success) {
        toast.success(
          scheduleNext && sendEmailNotification
            ? 'Follow-up logged & email alert sent!'
            : 'Follow-up logged successfully!'
        );
        setDiscussionText('');
        setCallDuration('');
        if (!scheduleNext) {
          setNextFollowUpDate('');
          setNextFollowUpNote('');
        }
        if (onLeadUpdated) {
          onLeadUpdated(res.data.lead);
        }
      }
    } catch (err) {
      console.error('Error logging follow-up:', err);
      toast.error(err.response?.data?.message || 'Failed to log follow-up');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete a remark
  const handleDeleteRemark = async (remarkId) => {
    if (!window.confirm('Delete this conversation record?')) return;
    try {
      const res = await axios.delete(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/remarks/${remarkId}`,
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success('Record removed');
        if (onLeadUpdated) {
          onLeadUpdated(res.data.lead);
        }
      }
    } catch (err) {
      console.error('Error deleting remark:', err);
      toast.error('Failed to delete record');
    }
  };

  // Direct Status Update
  const handleQuickStatusChange = async (newStatus) => {
    setLeadStatus(newStatus);
    try {
      setIsUpdatingStatus(true);
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/status`,
        { status: newStatus },
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(`Status updated to ${newStatus}`);
        if (newStatus === 'Converted' && !lead.convertedToBookingId) {
          toast.success('Lead marked Converted! Click "Convert & Book" above to generate the EP ID.');
        }
        if (onLeadUpdated) onLeadUpdated(res.data.lead);
      }
    } catch (err) {
      toast.error('Failed to update status');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Direct Temperature Update
  const handleQuickTempChange = async (newTemp) => {
    setLeadTemp(newTemp);
    try {
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/status`,
        { temperature: newTemp },
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(`Priority updated to ${newTemp}`);
        if (onLeadUpdated) onLeadUpdated(res.data.lead);
      }
    } catch (err) {
      toast.error('Failed to update priority');
    }
  };

  // Admin Option: Toggle Old Lead (Archive) / Fresh Lead
  const handleToggleOldLead = async () => {
    if (!isAdmin) return;
    const targetOld = !Boolean(lead.isOldLead);
    const confirmMsg = targetOld 
      ? 'Move this customer lead to the Old Leads Archive?' 
      : 'Restore this customer lead back to the Fresh (20 & 21 Nov) active pipeline?';
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsTogglingOld(true);
      const res = await axios.put(
        `${import.meta.env.VITE_API_URL}/api/leads/${lead._id}/toggle-old`,
        { isOldLead: targetOld },
        getAuthHeaders()
      );
      if (res.data.success) {
        toast.success(res.data.message || (targetOld ? 'Lead marked as Old Lead' : 'Lead restored as Fresh Lead'));
        if (onLeadUpdated) onLeadUpdated(res.data.lead);
      }
    } catch (err) {
      console.error('Error toggling old lead status:', err);
      toast.error(err.response?.data?.message || 'Failed to update lead');
    } finally {
      setIsTogglingOld(false);
    }
  };

  const cleanPhone = (lead.phone || '').replace(/\D/g, '');
  const waPhone = cleanPhone.startsWith('91') ? cleanPhone : `91${cleanPhone}`;
  const whatsappUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(
    `Hello ${lead.name || ''}, this is ${currentUser?.name || 'Engineers Parcel'}. Following up regarding your courier inquiry!`
  )}`;

  // Determine overdue or due status for Next Follow-up
  const followUpStatus = (() => {
    if (!lead.nextFollowUpDate) return null;
    const now = new Date();
    const fDate = new Date(lead.nextFollowUpDate);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    if (fDate < startOfToday) {
      const diffDays = Math.ceil((now - fDate) / (1000 * 60 * 60 * 24));
      return {
        type: 'overdue',
        label: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse'
      };
    } else if (fDate <= endOfToday) {
      return {
        type: 'due_today',
        label: `Due Today at ${formatTimeOnly(fDate)}`,
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300'
      };
    } else {
      return {
        type: 'upcoming',
        label: `Scheduled: ${formatDateTime(fDate)}`,
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300'
      };
    }
  })();

  const remarks = lead.remarks || [];

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-2xl bg-white dark:bg-slate-900 h-full shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 transform transition-transform duration-300 ease-in-out"
      >
        {/* TOP HEADER: Lead Identity & Quick Controls */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-700 via-emerald-800 to-slate-900 text-white shrink-0 shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white font-extrabold text-xl shadow-inner">
                {(lead.name || 'G').charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-black tracking-tight text-white">
                    {lead.name || 'Guest Lead'}
                  </h2>
                  {lead.company && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/20 flex items-center gap-1">
                      <Building className="w-2.5 h-2.5" />
                      {lead.company}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-emerald-100/90 font-medium flex-wrap">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-emerald-300" />
                    {lead.phone}
                  </span>
                  {(lead.pickupCity || lead.deliveryCity) && (
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-emerald-300" />
                      {lead.pickupCity || 'Anywhere'} → {lead.deliveryCity || 'Anywhere'}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-md bg-emerald-950/40 text-[10px] font-bold text-emerald-200 border border-emerald-500/30 uppercase tracking-wider">
                    🌐 {lead.source === 'Admin Leads' ? 'Admin Desk' : (lead.source || 'Website')}
                  </span>
                  {lead.createdAt && (
                    <span className="flex items-center gap-1 text-[10px] text-emerald-200/90 font-mono">
                      <Clock className="w-3 h-3 text-emerald-300" />
                      {new Date(lead.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {lead.convertedToBookingId ? (
                <Link
                  to={`/bookings/${lead.convertedBooking || lead.convertedToBookingId}`}
                  className="px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl transition-all shadow-md flex items-center gap-1.5 text-xs font-black shrink-0"
                  title="View associated booking order"
                >
                  <Package className="w-4 h-4 text-emerald-100" />
                  <span className="hidden sm:inline">Order: {lead.convertedToBookingId}</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/manual-booking', { state: { fromLead: lead } });
                  }}
                  className="px-3 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-amber-950 rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5 text-xs font-black shrink-0 cursor-pointer"
                  title="Convert lead to booking order with prefilled customer details"
                >
                  <Package className="w-4 h-4 text-amber-900" />
                  <span className="hidden sm:inline">Convert & Book</span>
                </button>
              )}
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="p-2.5 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl transition-all shadow-md hover:scale-105 flex items-center gap-1 text-xs font-bold"
                title="Chat on WhatsApp"
              >
                <MessageSquare className="w-4 h-4 fill-white" />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
              <a
                href={`tel:${lead.phone}`}
                className="p-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-all shadow-md hover:scale-105 flex items-center gap-1 text-xs font-bold"
                title="Call Customer"
              >
                <Phone className="w-4 h-4 fill-white" />
                <span className="hidden sm:inline">Call</span>
              </a>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Close Drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Handler & Stage Toolbar */}
          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap text-xs">
            {/* Handler Badge & Take Initiative Button */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-2 bg-black/20 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10">
                <div className="w-5 h-5 rounded-full bg-emerald-400 text-emerald-950 flex items-center justify-center font-black text-[10px]">
                  {((lead.assignedTo?.name || lead.acceptedByName || 'Staff').charAt(0)).toUpperCase()}
                </div>
                <span className="text-white/80 text-[11px]">Handler:</span>
                <span className="font-extrabold text-white text-[11px]">
                  {lead.assignedTo?.name || lead.acceptedByName || 'Unassigned / Team Pool'}
                </span>
              </div>

              {isCurrentHandler ? (
                <span className="px-2.5 py-1 bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  You're handling
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleTakeInitiative}
                  disabled={isTakingInitiative}
                  className="px-3 py-1.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-95 text-amber-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  title="Take over this lead and become responsible for follow-ups"
                >
                  <Sparkles className="w-3.5 h-3.5 fill-current text-amber-900" />
                  <span>{isTakingInitiative ? 'Transferring...' : 'Take Initiative'}</span>
                </button>
              )}
            </div>

            {/* Quick Status Selector */}
            <div className="flex items-center gap-1.5">
              <select
                value={leadStatus}
                onChange={(e) => handleQuickStatusChange(e.target.value)}
                disabled={isUpdatingStatus}
                className="bg-black/30 text-white text-xs font-bold px-2.5 py-1.5 rounded-xl border border-white/20 outline-none cursor-pointer hover:bg-black/40 transition-colors"
              >
                <option value="New" className="text-slate-900">New Lead</option>
                <option value="Accepted" className="text-slate-900">Accepted</option>
                <option value="Contacted" className="text-slate-900">Contacted</option>
                <option value="Follow-up Scheduled" className="text-slate-900">Follow-up Scheduled</option>
                <option value="Quotation Sent" className="text-slate-900">Quotation Sent</option>
                <option value="Converted" className="text-slate-900">🎯 Converted (Won)</option>
                <option value="Not Converted" className="text-slate-900">❌ Not Converted / Lost</option>
              </select>

              {/* Temperature toggle buttons */}
              <div className="flex items-center bg-black/30 p-0.5 rounded-xl border border-white/20">
                <button
                  type="button"
                  onClick={() => handleQuickTempChange('Hot')}
                  className={`p-1 rounded-lg transition-colors ${
                    leadTemp === 'Hot' ? 'bg-rose-500 text-white' : 'text-white/60 hover:text-white'
                  }`}
                  title="Hot Lead (High intent)"
                >
                  <Flame className="w-3.5 h-3.5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickTempChange('Warm')}
                  className={`p-1 rounded-lg transition-colors ${
                    leadTemp === 'Warm' ? 'bg-amber-500 text-white' : 'text-white/60 hover:text-white'
                  }`}
                  title="Warm Lead"
                >
                  <Sun className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickTempChange('Cold')}
                  className={`p-1 rounded-lg transition-colors ${
                    leadTemp === 'Cold' ? 'bg-blue-500 text-white' : 'text-white/60 hover:text-white'
                  }`}
                  title="Cold Lead"
                >
                  <Snowflake className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Admin Old Lead Toggle Button */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleToggleOldLead}
                  disabled={isTogglingOld}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                    lead.isOldLead
                      ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 font-black'
                      : 'bg-black/30 hover:bg-black/50 text-white/90 border border-white/20'
                  }`}
                  title={lead.isOldLead ? "Admin: Restore to Fresh 20-21 Nov Active Leads" : "Admin: Make this an Old Lead (Move to Archive)"}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{lead.isOldLead ? 'Restore Fresh' : 'Make Old Lead'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* SCHEDULED FOLLOW-UP STATUS BANNER */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Next Follow-up:
                </span>
                {followUpStatus ? (
                  <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${followUpStatus.badgeClass}`}>
                    {followUpStatus.label}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500 italic">No follow-up scheduled</span>
                )}
              </div>
              {lead.nextFollowUpNote && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-1">
                  Agenda: {lead.nextFollowUpNote}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setScheduleNext(true)}
            className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer shrink-0"
          >
            {lead.nextFollowUpDate ? 'Change Date' : '+ Schedule'}
          </button>
        </div>

        {/* MIDDLE: WHATSAPP-STYLE CONVERSATION CHAT FEED */}
        <div 
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#f0f2f5] dark:bg-[#0b141a] relative"
          style={{
            backgroundImage: `radial-gradient(#cbd5e1 1px, transparent 1px)`,
            backgroundSize: '24px 24px'
          }}
        >
          {/* Customer Details Summary Note */}
          <div className="mx-auto max-w-md bg-white/95 dark:bg-slate-800/95 backdrop-blur-xs rounded-2xl p-3 border border-slate-200/80 dark:border-slate-700 shadow-xs text-xs space-y-2">
            {lead.convertedToBookingId && (
              <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 p-2.5 rounded-xl flex items-center justify-between gap-2 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 block uppercase tracking-wider">Converted Order EP ID</span>
                    <span className="font-mono font-black text-xs text-emerald-950 dark:text-white">{lead.convertedToBookingId}</span>
                  </div>
                </div>
                <Link
                  to={`/bookings/${lead.convertedBooking || lead.convertedToBookingId}`}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black rounded-lg transition-colors flex items-center gap-1 shrink-0"
                >
                  <span>View EP Order</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              <span>Customer & Inquiry Details</span>
              <span>Inquiry: {formatDateTime(lead.createdAt)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
              <div>Phone: <span className="font-bold text-slate-900 dark:text-white">{lead.phone}</span></div>
              {lead.email && <div>Email: <span className="font-bold">{lead.email}</span></div>}
              {(lead.pickupCity || lead.details?.fromCity) && (
                <div>From: <span className="font-bold">{lead.pickupCity || lead.details?.fromCity}</span></div>
              )}
              {(lead.deliveryCity || lead.details?.toCity) && (
                <div>To: <span className="font-bold">{lead.deliveryCity || lead.details?.toCity}</span></div>
              )}
              {(lead.estimatedWeight || lead.details?.weight) && (
                <div>Weight: <span className="font-bold">{lead.estimatedWeight || lead.details?.weight} {lead.details?.unit || ''}</span></div>
              )}
              {lead.details?.dimensions && lead.details?.dimensions !== 'xx' && (
                <div>Dimensions: <span className="font-bold">{lead.details.dimensions}</span></div>
              )}
              {lead.details?.chargeableWeight && (
                <div>Chargeable Wt: <span className="font-bold text-indigo-600">{lead.details.chargeableWeight} kg</span></div>
              )}
              {lead.details?.moveSize && (
                <div>Move Size: <span className="font-bold text-emerald-600">{lead.details.moveSize}</span></div>
              )}
              {lead.details?.distance && (
                <div>Distance: <span className="font-bold">{lead.details.distance}</span></div>
              )}
            </div>

            {/* Inventory Items for Relocation / Quote Home */}
            {lead.details?.items && Object.entries(lead.details.items).some(([_, qty]) => Number(qty) > 0) && (
              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Inventory Items ({lead.details.moveSize || 'Relocation'}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(lead.details.items)
                    .filter(([_, qty]) => Number(qty) > 0)
                    .map(([item, qty]) => (
                      <span key={item} className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold">
                        {item}: {qty}
                      </span>
                    ))}
                </div>
              </div>
            )}

            {(lead.notes || lead.details?.message) && (
              <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 italic text-xs">
                "{lead.notes || lead.details?.message}"
              </div>
            )}
          </div>

          {/* Conversation Bubbles */}
          {remarks.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
              <p className="font-bold">No follow-ups recorded yet</p>
              <p className="text-[11px] mt-1 text-slate-500">
                Log your first WhatsApp message or phone call using the composer below!
              </p>
            </div>
          ) : (
            remarks.map((r, idx) => {
              if (r.type === 'transfer') {
                return (
                  <div key={r._id || idx} className="my-2.5 flex items-center justify-center">
                    <div className="bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 shadow-xs max-w-[90%] text-center">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="leading-snug">{r.text}</span>
                      <span className="text-[10px] opacity-70 shrink-0">· {formatTimeOnly(r.createdAt)}</span>
                    </div>
                  </div>
                );
              }

              const isCall = r.type?.includes('call');
              const isWhatsApp = r.type?.includes('whatsapp');
              const isNote = r.type === 'note';

              const bubbleColor = isWhatsApp
                ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-slate-900 dark:text-emerald-50 border-emerald-200 dark:border-[#025142]'
                : isCall
                ? 'bg-blue-50 dark:bg-blue-950/80 text-slate-900 dark:text-blue-50 border-blue-200 dark:border-blue-900'
                : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700';

              return (
                <div key={r._id || idx} className="flex flex-col gap-1 max-w-[88%] sm:max-w-[78%] ml-auto">
                  <div className={`p-3 rounded-2xl rounded-tr-xs shadow-xs border text-xs ${bubbleColor}`}>
                    {/* Header info */}
                    <div className="flex items-center justify-between gap-3 mb-1.5 pb-1 border-b border-black/5 dark:border-white/10 text-[10px]">
                      <div className="flex items-center gap-1.5 font-bold">
                        {isCall ? (
                          <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white flex items-center gap-1 font-extrabold text-[9px] uppercase">
                            <PhoneCall className="w-2.5 h-2.5" />
                            {r.type === 'call_incoming' ? 'Incoming Call' : 'Outgoing Call'}
                          </span>
                        ) : isWhatsApp ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white flex items-center gap-1 font-extrabold text-[9px] uppercase">
                            <MessageSquare className="w-2.5 h-2.5" />
                            WhatsApp
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-600 text-white flex items-center gap-1 font-extrabold text-[9px] uppercase">
                            <FileText className="w-2.5 h-2.5" />
                            Note
                          </span>
                        )}

                        <span className="opacity-90">{r.authorName || 'Staff'}</span>
                        <span className="opacity-60 text-[9px]">({r.authorRole || 'staff'})</span>
                      </div>

                      <div className="flex items-center gap-1.5 opacity-60">
                        {r.callDuration && (
                          <span className="font-bold text-blue-700 dark:text-blue-300">
                            ⏱️ {r.callDuration}
                          </span>
                        )}
                        <span>{formatTimeOnly(r.createdAt)}</span>
                        {(isAdmin || currentUser?._id === r.authorId) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRemark(r._id)}
                            className="hover:text-red-500 p-0.5 rounded transition-colors cursor-pointer ml-1"
                            title="Delete record"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Message content */}
                    <p className="whitespace-pre-wrap leading-relaxed text-xs">
                      {r.text}
                    </p>

                    {/* Follow-up tag if scheduled inside remark */}
                    {r.followUpDate && (
                      <div className="mt-2 pt-1.5 border-t border-black/5 dark:border-white/10 flex items-center gap-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                        <Calendar className="w-3 h-3" />
                        <span>Scheduled: {formatDateTime(r.followUpDate)}</span>
                      </div>
                    )}
                  </div>

                  <span className="text-[10px] text-slate-400 text-right pr-1">
                    {formatDateOnly(r.createdAt)}
                  </span>
                </div>
              );
            })
          )}
          <div ref={chatBottomRef} />
        </div>

        {/* BOTTOM: FAST FOLLOW-UP LOGGER COMPOSER */}
        <form 
          onSubmit={handleSubmitFollowUp}
          className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-3"
        >
          {/* Interaction Type Selector Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => setInteractionType('whatsapp_call')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                interactionType === 'whatsapp_call'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              WhatsApp Call
            </button>
            <button
              type="button"
              onClick={() => setInteractionType('whatsapp_msg')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                interactionType === 'whatsapp_msg'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp Chat
            </button>
            <button
              type="button"
              onClick={() => setInteractionType('call_outgoing')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                interactionType === 'call_outgoing'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <PhoneOutgoing className="w-3.5 h-3.5" />
              Direct Call (Out)
            </button>
            <button
              type="button"
              onClick={() => setInteractionType('call_incoming')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                interactionType === 'call_incoming'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <PhoneIncoming className="w-3.5 h-3.5" />
              Customer Called (In)
            </button>
            <button
              type="button"
              onClick={() => setInteractionType('note')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                interactionType === 'note'
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Team Note
            </button>
          </div>

          {/* Discussion Notes input */}
          <div className="relative">
            <textarea
              rows={2}
              required
              value={discussionText}
              onChange={(e) => setDiscussionText(e.target.value)}
              placeholder={`Log discussion summary... (e.g. Discussed 25kg shipment to Pune, customer asked for quotation)`}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500 resize-none font-medium leading-relaxed"
            />
            {interactionType.includes('call') && (
              <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
                <input
                  type="text"
                  value={callDuration}
                  onChange={(e) => setCallDuration(e.target.value)}
                  placeholder="Duration (e.g. 3m 30s)"
                  className="w-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 outline-none"
                />
              </div>
            )}
          </div>

          {/* NEXT FOLLOW-UP SCHEDULING DRAWER ACCORDION */}
          <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl p-3 border border-emerald-200 dark:border-emerald-900/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={scheduleNext}
                  onChange={(e) => setScheduleNext(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                />
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                  Schedule Next Follow-Up Date & Reminder
                </span>
              </label>

              {scheduleNext && (
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendEmailNotification}
                    onChange={(e) => setSendEmailNotification(e.target.checked)}
                    className="rounded text-emerald-600 h-3.5 w-3.5"
                  />
                  <span>📧 Email alert to handler</span>
                </label>
              )}
            </div>

            {scheduleNext && (
              <div className="space-y-2 pt-1 animate-in fade-in duration-150">
                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-slate-500 font-medium">Quick set:</span>
                  <button
                    type="button"
                    onClick={() => setQuickDate(3, 'Afternoon follow-up')}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-800 dark:text-emerald-300 font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    +3 Hours
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickDate(24, 'Call back tomorrow')}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-800 dark:text-emerald-300 font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickDate(48, 'Check decision')}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-800 dark:text-emerald-300 font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    In 2 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickDate(168, 'Weekly check')}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-800 dark:text-emerald-300 font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    Next Week
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                      Follow-up Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      required={scheduleNext}
                      value={nextFollowUpDate}
                      onChange={(e) => setNextFollowUpDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                      Follow-up Agenda / Note
                    </label>
                    <input
                      type="text"
                      value={nextFollowUpNote}
                      onChange={(e) => setNextFollowUpNote(e.target.value)}
                      placeholder="e.g. Call for rate confirmation"
                      className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Take initiative checkbox if not current handler */}
          {!isCurrentHandler && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-amber-950 dark:text-amber-200 font-bold">
                <input
                  type="checkbox"
                  checked={takeOverOwnership}
                  onChange={(e) => setTakeOverOwnership(e.target.checked)}
                  className="rounded text-amber-600 focus:ring-amber-500 h-4 w-4"
                />
                <span>✋ Take initiative & assign this lead to me upon logging</span>
              </label>
              <span className="text-[10px] text-amber-700 dark:text-amber-300 font-medium hidden sm:inline">
                Transfers ownership to you
              </span>
            </div>
          )}

          {/* Submit Action Button */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-400">
              Logging as <strong className="text-slate-700 dark:text-slate-200">{currentUser?.name || 'Staff'}</strong>
            </span>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-md transition-all cursor-pointer hover:scale-[1.02] active:scale-95"
            >
              {isSubmitting ? (
                <span>Saving...</span>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Log Follow-up & Notify</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
