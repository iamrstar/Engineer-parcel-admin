const express = require('express');
const router = express.Router();
const Lead = require('../models/Lead');
const authMiddleware = require('../middleware/auth');
const User = require('../models/User');
const Admin = require('../models/Admin');
const { sendFollowUpNotificationEmail } = require('../services/leadNotificationService');

// Helper to extract active user/admin information safely
const getActiveUser = (req) => {
  if (req.user) {
    const userRole = (req.user.role || '').toLowerCase();
    return {
      _id: req.user._id,
      name: req.user.name || req.user.username || 'User',
      role: req.user.role || 'staff',
      isAdmin: !req.user.role || ['admin', 'office_admin', 'main_admin'].includes(userRole),
      model: 'User'
    };
  }
  if (req.admin) {
    const adminRole = (req.admin.role || 'admin').toLowerCase();
    return {
      _id: req.admin._id,
      name: req.admin.username || req.admin.name || 'Admin',
      role: req.admin.role || 'admin',
      isAdmin: !req.admin.role || ['admin', 'office_admin', 'main_admin'].includes(adminRole),
      model: req.admin.constructor?.modelName || 'Admin'
    };
  }
  return null;
};

// Get leads for the current user and admin views
router.get('/', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    // Dynamic Rolling Window: Today & Yesterday in Indian Standard Time (IST)
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);

    // Auto-archive any leads created before yesterday (including old pipeline leads) into Old Leads in DB
    await Lead.updateMany(
      { createdAt: { $lt: startOfYesterday }, isOldLead: { $ne: true } },
      { $set: { isOldLead: true, markedOldAt: new Date(), markedOldBy: 'System Auto-Archive (Pre-Yesterday)' } }
    );

    // Sync all incoming leads without an explicit admin/staff creator to 'Website'
    await Lead.updateMany(
      {
        $or: [
          { createdBy: null },
          { createdBy: { $exists: false } },
          { source: { $in: ['Admin Leads', null, ''] }, createdByName: { $in: ['', null] } }
        ]
      },
      { $set: { source: 'Website', channel: 'Website' } }
    );

    // Fetch pending leads that this user has NOT declined, NOT marked as old, strictly created Today or Yesterday
    const pendingLeads = await Lead.find({
      status: 'New',
      isOldLead: { $ne: true },
      createdAt: { $gte: startOfYesterday },
      declinedBy: { $ne: active._id }
    }).sort({ createdAt: -1 });

    // Fetch leads assigned to this user
    const myLeadsRaw = await Lead.find({
      assignedTo: active._id
    })
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role')
      .populate('leadGeneratedBy', 'name username email role')
      .sort({ createdAt: -1 });

    // Fetch all processed leads AND any pre-yesterday unaccepted / old leads (for Team and Archive visibility)
    const allLeadsRaw = await Lead.find({
      $or: [
        { status: { $ne: 'New' } },
        { isOldLead: true },
        { createdAt: { $lt: startOfYesterday } }
      ]
    })
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role')
      .populate('leadGeneratedBy', 'name username email role')
      .sort({ createdAt: -1 });

    const formatLead = (l) => {
      const obj = l.toObject ? l.toObject() : l;
      if (!obj.acceptedByName && obj.assignedTo) {
        obj.acceptedByName = obj.assignedTo.name || obj.assignedTo.username || 'Staff Member';
      }
      if (!obj.acceptedAt) {
        obj.acceptedAt = obj.updatedAt || obj.createdAt;
      }
      if (!obj.leadGeneratedBy) {
        if (obj.createdByModel === 'User' && obj.createdBy) {
          obj.leadGeneratedBy = obj.createdBy;
          obj.leadGeneratedByName = obj.createdByName || '';
        } else if (obj.acceptedByModel === 'User' && obj.acceptedBy) {
          obj.leadGeneratedBy = obj.acceptedBy;
          obj.leadGeneratedByName = obj.acceptedByName || '';
        }
      }
      return obj;
    };

    const myLeads = myLeadsRaw.map(formatLead);
    const allLeads = allLeadsRaw.map(formatLead);

    // Compute follow-up counts
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const relevantLeads = active.isAdmin ? allLeads : myLeads;
    let overdueCount = 0;
    let dueTodayCount = 0;
    let upcomingCount = 0;

    relevantLeads.forEach(l => {
      const isOld = l.isOldLead === true || (l.createdAt && new Date(l.createdAt) < startOfYesterday);
      if (!isOld && l.nextFollowUpDate && l.status !== 'Converted' && l.status !== 'Not Converted') {
        const d = new Date(l.nextFollowUpDate);
        if (d < startOfToday) {
          overdueCount++;
        } else if (d <= endOfToday) {
          dueTodayCount++;
        } else {
          upcomingCount++;
        }
      }
    });

    // Always fetch active staff list so Admin can assign leads
    const staffList = await User.find({ isActive: true })
      .select('_id name username role email')
      .sort({ name: 1 });

    res.json({
      success: true,
      pendingLeads,
      myLeads,
      allLeads,
      isAdmin: active.isAdmin,
      currentUserId: active._id,
      staffList,
      staff: staffList,
      followUpCounts: {
        overdue: overdueCount,
        dueToday: dueTodayCount,
        upcoming: upcomingCount,
        totalScheduled: overdueCount + dueTodayCount + upcomingCount
      }
    });
  } catch (error) {
    console.error('Error fetching leads:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Get staff list for lead reassignment
router.get('/staff-list', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const staff = await User.find({ isActive: true })
      .select('_id name username role email')
      .sort({ name: 1 });

    res.json({ success: true, staff, staffList: staff });
  } catch (error) {
    console.error('Error fetching staff list:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Create a new lead
// Staff: Only provides name and phone, auto-assigned to them.
// Admin: Can provide full details or choose assignment directly to any staff member.
router.post('/', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { 
      name, 
      phone, 
      email, 
      company,
      channel,
      pickupCity,
      deliveryCity,
      estimatedWeight,
      estimatedValue,
      notes, 
      temperature,
      status: initialStatus,
      nextFollowUpDate,
      nextFollowUpNote 
    } = req.body;

    // Source should default to 'Admin Leads' when added from dashboard
    const source = (req.body.source && req.body.source.trim() !== '') ? req.body.source.trim() : 'Admin Leads';

    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Name and Phone number are required' });
    }

    const isStaff = !active.isAdmin;

    const leadData = {
      name: name.trim(),
      phone: phone.trim(),
      email: email ? email.trim() : '',
      company: company ? company.trim() : '',
      channel: channel || 'WhatsApp Message',
      pickupCity: pickupCity ? pickupCity.trim() : '',
      deliveryCity: deliveryCity ? deliveryCity.trim() : '',
      estimatedWeight: estimatedWeight ? estimatedWeight.trim() : '',
      estimatedValue: Number(estimatedValue) || 0,
      source: source || 'Admin Leads',
      notes: notes || '',
      temperature: (temperature && ['Hot', 'Warm', 'Cold', 'None'].includes(temperature)) ? temperature : 'Warm',
      createdBy: active._id,
      createdByModel: active.model,
      createdByName: active.name
    };

    if (nextFollowUpDate) {
      leadData.nextFollowUpDate = new Date(nextFollowUpDate);
      leadData.nextFollowUpNote = (nextFollowUpNote || '').trim();
    }

    // If submitted by staff: auto-assign directly to this staff member
    let assignedHandlerUser = null;
    if (isStaff) {
      leadData.status = initialStatus || (nextFollowUpDate ? 'Follow-up Scheduled' : 'Accepted');
      leadData.assignedTo = active._id;
      leadData.acceptedBy = active._id;
      leadData.acceptedByModel = active.model;
      leadData.acceptedByName = active.name;
      leadData.acceptedAt = new Date();
      leadData.leadGeneratedBy = active._id;
      leadData.leadGeneratedByName = active.name;
      assignedHandlerUser = active;
    } else {
      // If submitted by Admin:
      // If admin selected a specific staff member in assignedTo
      if (req.body.assignedTo && req.body.assignedTo.trim() !== '' && req.body.assignedTo !== 'unassigned') {
        const targetUserId = req.body.assignedTo.trim();
        let targetName = 'Staff Member';
        const targetUser = await User.findById(targetUserId);
        if (targetUser) {
          targetName = targetUser.name || targetUser.username;
          assignedHandlerUser = targetUser;
        }

        leadData.status = initialStatus || (nextFollowUpDate ? 'Follow-up Scheduled' : 'Accepted');
        leadData.assignedTo = targetUserId;
        leadData.acceptedBy = targetUserId;
        leadData.acceptedByModel = 'User';
        leadData.acceptedByName = targetName;
        leadData.acceptedAt = new Date();
        leadData.leadGeneratedBy = targetUserId;
        leadData.leadGeneratedByName = targetName;
      } else {
        // Unassigned -> Pending available for team pool
        leadData.status = initialStatus || 'New';
        leadData.assignedTo = null;
      }

      // Allow Admin to explicitly pick who generated the lead (if different from assigned handler)
      if (req.body.leadGeneratedBy && req.body.leadGeneratedBy.trim() !== '') {
        const genId = req.body.leadGeneratedBy.trim();
        const genUser = await User.findById(genId).select('name username').lean();
        if (genUser) {
          leadData.leadGeneratedBy = genUser._id;
          leadData.leadGeneratedByName = genUser.name || genUser.username || '';
        }
      }
    }

    // If an initial note was written, log it as the first remark
    if (notes && notes.trim()) {
      leadData.remarks = [{
        type: channel === 'Phone Call' ? 'call_incoming' : channel.includes('WhatsApp') ? 'whatsapp_msg' : 'note',
        text: `Initial Inquiry: ${notes.trim()}`,
        authorId: active._id,
        authorModel: active.model || 'User',
        authorName: active.name || 'Staff Member',
        authorRole: active.role || 'staff',
        createdAt: new Date()
      }];
      leadData.lastFollowUpDate = new Date();
      leadData.lastFollowUpBy = {
        id: active._id,
        name: active.name || 'Staff Member',
        role: active.role || 'staff'
      };
      leadData.lastFollowUpSummary = notes.trim();
      leadData.lastFollowUpChannel = channel || 'WhatsApp Message';
    }

    const lead = new Lead(leadData);
    await lead.save();

    // Trigger email alert if follow-up is scheduled and assigned
    if (lead.nextFollowUpDate && assignedHandlerUser && assignedHandlerUser.email) {
      sendFollowUpNotificationEmail({
        handler: assignedHandlerUser,
        lead,
        followUpDate: lead.nextFollowUpDate,
        followUpNote: lead.nextFollowUpNote || lead.notes,
        loggedBy: active.name
      }).catch(err => console.warn('Background email send error:', err.message));
    }

    const io = req.app.get('socketio');
    if (io) {
      if (lead.status === 'New') {
        io.emit('new_lead', lead);
      } else {
        io.emit('lead_accepted', {
          leadId: lead._id,
          assignedTo: lead.assignedTo,
          acceptedByName: lead.acceptedByName,
          acceptedAt: lead.acceptedAt
        });
      }
    }

    res.status(201).json({ 
      success: true, 
      message: isStaff 
        ? `Lead created and auto-assigned to you successfully!` 
        : 'Lead created successfully', 
      lead 
    });
  } catch (error) {
    console.error('Error creating lead:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error creating lead' });
  }
});

// Reassign a lead to another staff member (Admin only)
router.put('/:id/assign', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });
    if (!active.isAdmin) {
      return res.status(403).json({ success: false, message: 'Only administrators can reassign leads' });
    }

    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'Target user ID is required' });
    }

    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Target staff user not found' });
    }

    const targetName = targetUser.name || targetUser.username || 'Staff Member';

    // Preserve original lead generator before updating current assigned handler
    if (!lead.leadGeneratedBy) {
      if (lead.createdByModel === 'User' && lead.createdBy) {
        lead.leadGeneratedBy = lead.createdBy;
        lead.leadGeneratedByName = lead.createdByName || '';
      } else if (lead.acceptedByModel === 'User' && lead.acceptedBy) {
        lead.leadGeneratedBy = lead.acceptedBy;
        lead.leadGeneratedByName = lead.acceptedByName || '';
      } else {
        lead.leadGeneratedBy = targetUser._id;
        lead.leadGeneratedByName = targetName;
      }
    }

    lead.assignedTo = targetUser._id;
    lead.assignedToModel = 'User';
    lead.acceptedByName = targetName;
    lead.acceptedBy = targetUser._id;
    lead.acceptedByModel = 'User';
    if (lead.status === 'New') {
      lead.status = 'Accepted';
    }
    if (!lead.acceptedAt) {
      lead.acceptedAt = new Date();
    }
    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }
    await lead.save();

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_accepted', {
        leadId: lead._id,
        assignedTo: targetUser._id,
        acceptedByName: targetName,
        acceptedAt: lead.acceptedAt
      });
    }

    res.json({ success: true, message: `Lead successfully reassigned to ${targetName}`, lead });
  } catch (error) {
    console.error('Error reassigning lead:', error);
    res.status(500).json({ success: false, message: 'Server error reassigning lead' });
  }
});

// Accept a lead
router.put('/:id/accept', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    if (lead.status !== 'New') return res.status(400).json({ success: false, message: 'Lead already accepted or updated' });

    const userName = active.name;
    lead.status = 'Accepted';
    lead.assignedTo = active._id;
    lead.assignedToModel = active.model || 'User';
    lead.acceptedBy = active._id;
    lead.acceptedByModel = active.model || 'User';
    lead.acceptedByName = userName;
    lead.acceptedAt = new Date();
    if (!lead.leadGeneratedBy && (active.model === 'User' || !active.isAdmin)) {
      lead.leadGeneratedBy = active._id;
      lead.leadGeneratedByName = userName;
    }
    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }
    await lead.save();

    // Emit event that lead was accepted so it updates real-time across users
    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_accepted', {
        leadId: lead._id,
        assignedTo: active._id,
        acceptedByName: userName,
        acceptedAt: lead.acceptedAt
      });
    }

    res.json({ success: true, lead });
  } catch (error) {
    console.error('Error accepting lead:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Take initiative on any lead (Claim / Take Over by any staff or admin)
router.put('/:id/take-initiative', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const lead = await Lead.findById(req.params.id)
      .populate('assignedTo', 'name username email role');
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    const prevHandlerName = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || 'Team Pool';
    const isAlreadyHandler = lead.assignedTo?._id?.toString() === active._id.toString();

    if (isAlreadyHandler) {
      return res.json({ success: true, message: 'You are already the primary handler for this lead', lead });
    }

    // Preserve original lead generator so takeover splits Lead Gen vs Conversion fairly
    if (!lead.leadGeneratedBy) {
      if (lead.createdByModel === 'User' && lead.createdBy) {
        lead.leadGeneratedBy = lead.createdBy;
        lead.leadGeneratedByName = lead.createdByName || '';
      } else if (lead.acceptedByModel === 'User' && lead.acceptedBy) {
        lead.leadGeneratedBy = lead.acceptedBy._id || lead.acceptedBy;
        lead.leadGeneratedByName = lead.acceptedByName || '';
      } else if (lead.assignedTo && lead.assignedToModel !== 'Admin') {
        lead.leadGeneratedBy = lead.assignedTo._id || lead.assignedTo;
        lead.leadGeneratedByName = prevHandlerName;
      } else if (active.model === 'User' || !active.isAdmin) {
        lead.leadGeneratedBy = active._id;
        lead.leadGeneratedByName = active.name;
      }
    }

    lead.assignedTo = active._id;
    lead.assignedToModel = active.model || 'User';
    lead.acceptedBy = active._id;
    lead.acceptedByModel = active.model || 'User';
    lead.acceptedByName = active.name;
    lead.acceptedAt = new Date();

    if (lead.status === 'New') {
      lead.status = 'Accepted';
    }

    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    // Add transfer record to communication remarks
    lead.remarks = lead.remarks || [];
    lead.remarks.push({
      type: 'transfer',
      text: `${active.name} (${active.role}) took initiative and took over handling this lead from ${prevHandlerName}.`,
      authorId: active._id,
      authorModel: active.model || 'User',
      authorName: active.name,
      authorRole: active.role || 'staff',
      createdAt: new Date()
    });

    await lead.save();

    const populatedLead = await Lead.findById(lead._id)
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role')
      .populate('leadGeneratedBy', 'name username email role');

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_accepted', {
        leadId: lead._id,
        assignedTo: active._id,
        acceptedByName: active.name,
        acceptedAt: lead.acceptedAt
      });
      io.emit('lead_follow_up_logged', {
        leadId: lead._id,
        lead: populatedLead
      });
      io.emit('lead_status_changed', {
        leadId: lead._id,
        lead: populatedLead
      });
    }

    res.json({
      success: true,
      message: `You have successfully taken initiative on this lead from ${prevHandlerName}!`,
      lead: populatedLead
    });
  } catch (error) {
    console.error('Error taking initiative on lead:', error);
    res.status(500).json({ success: false, message: 'Server error taking initiative' });
  }
});

// Toggle Old Lead / Archive status (Admin only)
router.put('/:id/toggle-old', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });
    if (!active.isAdmin) {
      return res.status(403).json({ success: false, message: 'Only administrators can mark leads as old or fresh' });
    }

    const lead = await Lead.findById(req.params.id)
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role');
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    // Determine target state
    const targetOld = req.body.isOldLead !== undefined ? Boolean(req.body.isOldLead) : !Boolean(lead.isOldLead);

    lead.isOldLead = targetOld;
    if (targetOld) {
      lead.markedOldAt = new Date();
      lead.markedOldBy = active.name;
    } else {
      lead.markedOldAt = null;
      lead.markedOldBy = '';
    }

    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    lead.remarks = lead.remarks || [];
    lead.remarks.push({
      type: 'archive_toggle',
      text: targetOld 
        ? `${active.name} (Admin) marked this lead as an Old Lead (Archived).` 
        : `${active.name} (Admin) restored this lead to Fresh Leads (20 & 21 Nov Pipeline).`,
      authorId: active._id,
      authorModel: active.model || 'User',
      authorName: active.name,
      authorRole: active.role || 'admin',
      createdAt: new Date()
    });

    await lead.save();

    const populatedLead = await Lead.findById(lead._id)
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role')
      .populate('leadGeneratedBy', 'name username email role');

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_status_changed', {
        leadId: lead._id,
        lead: populatedLead
      });
      io.emit('lead_follow_up_logged', {
        leadId: lead._id,
        lead: populatedLead
      });
    }

    res.json({
      success: true,
      message: targetOld ? 'Lead marked as Old Lead (Archived)' : 'Lead restored as Fresh Lead',
      lead: populatedLead
    });
  } catch (error) {
    console.error('Error toggling old lead status:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error toggling old lead status' });
  }
});

// Decline a lead
router.put('/:id/decline', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    if (!lead.declinedBy.includes(active._id)) {
      lead.declinedBy.push(active._id);
    }

    // Check if declined by ALL staff/admins
    const totalStaff = await User.countDocuments({ role: { $in: ['admin', 'staff'] } });
    
    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    if (lead.declinedBy.length >= totalStaff) {
      // Reset and trigger popup again
      lead.declinedBy = [];
      await lead.save();

      const io = req.app.get('socketio');
      if (io) {
        io.emit('new_lead', lead);
      }
    } else {
      await lead.save();
    }

    res.json({ success: true, lead });
  } catch (error) {
    console.error('Error declining lead:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Update lead status/temperature/notes
router.put('/:id/status', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { status, temperature, notes } = req.body;
    const lead = await Lead.findById(req.params.id);
    
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    
    const isOwner = lead.assignedTo && lead.assignedTo.toString() === active._id.toString();
    if (!isOwner && !active.isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this lead' });
    }

    if (status) lead.status = status;
    if (temperature) lead.temperature = temperature;
    if (notes !== undefined) lead.notes = notes;

    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    await lead.save();
    res.json({ success: true, lead });
  } catch (error) {
    console.error('Error updating lead status:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Log a full follow-up interaction (call, whatsapp, note, meeting) + schedule next follow-up
router.post('/:id/follow-up', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const {
      type, // 'call_incoming', 'call_outgoing', 'whatsapp_msg', 'whatsapp_call', 'note', 'meeting', 'email'
      text, // Summary of discussion
      callDuration,
      nextFollowUpDate,
      nextFollowUpNote,
      status, // Optional status update: 'Contacted', 'Follow-up Scheduled', 'Quotation Sent', 'Converted', etc.
      temperature, // Optional: 'Hot', 'Warm', 'Cold'
      sendEmailNotification = true,
      takeOver = false
    } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Follow-up summary / discussion notes are required' });
    }

    const lead = await Lead.findById(req.params.id)
      .populate('assignedTo', 'name username email role');
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    // Handle Take Initiative / Transfer Ownership if requested or if lead was unassigned
    const isCurrentHandler = lead.assignedTo?._id?.toString() === active._id.toString();
    if (!isCurrentHandler && (takeOver || !lead.assignedTo)) {
      const prevHandlerName = lead.acceptedByName || lead.assignedTo?.name || lead.assignedTo?.username || 'Team Pool';
      lead.assignedTo = active._id;
      lead.assignedToModel = active.model || 'User';
      lead.acceptedBy = active._id;
      lead.acceptedByModel = active.model || 'User';
      lead.acceptedByName = active.name;
      lead.acceptedAt = new Date();
      if (lead.status === 'New') lead.status = 'Accepted';

      lead.remarks = lead.remarks || [];
      lead.remarks.push({
        type: 'transfer',
        text: `${active.name} (${active.role}) took initiative and took over handling this lead from ${prevHandlerName}.`,
        authorId: active._id,
        authorModel: active.model || 'User',
        authorName: active.name,
        authorRole: active.role || 'staff',
        createdAt: new Date()
      });
    }

    // Build the remark/activity item
    const newRemark = {
      type: type || 'note',
      text: text.trim(),
      callDuration: callDuration || '',
      followUpDate: nextFollowUpDate ? new Date(nextFollowUpDate) : null,
      authorId: active._id,
      authorModel: active.model || 'User',
      authorName: active.name || 'Staff Member',
      authorRole: active.role || 'staff',
      createdAt: new Date()
    };

    lead.remarks = lead.remarks || [];
    lead.remarks.push(newRemark);

    // Update last follow-up info
    lead.lastFollowUpDate = new Date();
    lead.lastFollowUpBy = {
      id: active._id,
      name: active.name || 'Staff Member',
      role: active.role || 'staff'
    };
    lead.lastFollowUpSummary = text.trim();
    lead.lastFollowUpChannel = type || 'note';

    // If next follow-up is scheduled
    if (nextFollowUpDate) {
      lead.nextFollowUpDate = new Date(nextFollowUpDate);
      lead.nextFollowUpNote = (nextFollowUpNote || '').trim();
      lead.nextFollowUpReminderSent = false;
      if (!status && lead.status !== 'Converted' && lead.status !== 'Not Converted') {
        lead.status = 'Follow-up Scheduled';
      }
    }

    // Optional status & temperature updates
    if (status) lead.status = status;
    if (temperature) lead.temperature = temperature;

    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    await lead.save();

    const populatedLead = await Lead.findById(lead._id)
      .populate('assignedTo', 'name username email role')
      .populate('acceptedBy', 'name username email role')
      .populate('leadGeneratedBy', 'name username email role');

    // Trigger personal email notification if next follow-up is scheduled
    if (sendEmailNotification && populatedLead.nextFollowUpDate && populatedLead.assignedTo) {
      try {
        const handler = await User.findById(populatedLead.assignedTo);
        if (handler && handler.email) {
          sendFollowUpNotificationEmail({
            handler,
            lead: populatedLead,
            followUpDate: populatedLead.nextFollowUpDate,
            followUpNote: populatedLead.nextFollowUpNote || text.trim(),
            loggedBy: active.name
          }).catch(err => console.warn('Background email send error:', err.message));
        }
      } catch (emailErr) {
        console.warn('Error fetching handler for email alert:', emailErr.message);
      }
    }

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_follow_up_logged', {
        leadId: populatedLead._id,
        lead: populatedLead,
        remark: populatedLead.remarks[populatedLead.remarks.length - 1],
        lastFollowUp: {
          date: populatedLead.lastFollowUpDate,
          by: populatedLead.lastFollowUpBy,
          summary: populatedLead.lastFollowUpSummary,
          channel: populatedLead.lastFollowUpChannel
        },
        nextFollowUpDate: populatedLead.nextFollowUpDate,
        status: populatedLead.status
      });
      io.emit('lead_accepted', {
        leadId: populatedLead._id,
        assignedTo: populatedLead.assignedTo?._id || populatedLead.assignedTo,
        acceptedByName: populatedLead.acceptedByName,
        acceptedAt: populatedLead.acceptedAt
      });
    }

    res.json({
      success: true,
      message: 'Follow-up logged successfully',
      lead: populatedLead,
      remarks: populatedLead.remarks
    });
  } catch (error) {
    console.error('Error logging follow-up:', error);
    res.status(500).json({ success: false, message: 'Server error logging follow-up' });
  }
});

// Get due, overdue, and upcoming follow-ups
router.get('/follow-ups/due', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const query = {
      nextFollowUpDate: { $ne: null },
      status: { $nin: ['Converted', 'Not Converted'] }
    };

    if (!active.isAdmin) {
      query.assignedTo = active._id;
    }

    const leads = await Lead.find(query)
      .populate('assignedTo', 'name username email role')
      .sort({ nextFollowUpDate: 1 });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const overdue = [];
    const dueToday = [];
    const upcoming = [];

    leads.forEach(l => {
      const d = new Date(l.nextFollowUpDate);
      if (d < startOfToday) {
        overdue.push(l);
      } else if (d <= endOfToday) {
        dueToday.push(l);
      } else {
        upcoming.push(l);
      }
    });

    res.json({
      success: true,
      overdue,
      dueToday,
      upcoming,
      counts: {
        overdue: overdue.length,
        dueToday: dueToday.length,
        upcoming: upcoming.length,
        total: leads.length
      }
    });
  } catch (error) {
    console.error('Error fetching due follow-ups:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Add a chat-style remark / follow-up note to a lead
router.post('/:id/remarks', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Remark text cannot be empty' });
    }

    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }

    const newRemark = {
      text: text.trim(),
      authorId: active._id,
      authorModel: active.model || 'User',
      authorName: active.name || 'Staff Member',
      authorRole: active.role || 'staff',
      createdAt: new Date()
    };

    lead.remarks = lead.remarks || [];
    lead.remarks.push(newRemark);
    await lead.save();

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_remark_added', {
        leadId: lead._id,
        remark: lead.remarks[lead.remarks.length - 1]
      });
    }

    res.json({
      success: true,
      message: 'Remark added successfully',
      remarks: lead.remarks,
      lead
    });
  } catch (error) {
    console.error('Error adding lead remark:', error);
    res.status(500).json({ success: false, message: 'Server error adding remark' });
  }
});

// Delete a remark (Admin or author only)
router.delete('/:id/remarks/:remarkId', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    if (!active) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    const remarkIndex = (lead.remarks || []).findIndex(
      (r) => r._id.toString() === req.params.remarkId
    );
    if (remarkIndex === -1) {
      return res.status(404).json({ success: false, message: 'Remark not found' });
    }

    const remark = lead.remarks[remarkIndex];
    const isAuthor = remark.authorId && remark.authorId.toString() === active._id.toString();
    if (!active.isAdmin && !isAuthor) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this remark' });
    }

    lead.remarks.splice(remarkIndex, 1);
    if (!lead.name) {
      lead.name = lead.details?.name || 'Guest Lead';
    }
    await lead.save();

    const io = req.app.get('socketio');
    if (io) {
      io.emit('lead_remark_deleted', {
        leadId: lead._id,
        remarkId: req.params.remarkId
      });
    }

    res.json({ success: true, message: 'Remark deleted', remarks: lead.remarks, lead });
  } catch (error) {
    console.error('Error deleting remark:', error);
    res.status(500).json({ success: false, message: 'Server error deleting remark' });
  }
});

// Get summarized report
router.get('/report', authMiddleware, async (req, res) => {
  try {
    const active = getActiveUser(req);
    const filter = (active && !active.isAdmin) ? { assignedTo: active._id } : {};

    const totalOnlineLeads = await Lead.countDocuments({ ...filter, source: { $ne: 'Admin Leads' } });
    const totalAdminLeads = await Lead.countDocuments({ ...filter, source: 'Admin Leads' });
    const totalLeads = await Lead.countDocuments(filter);
    const convertedLeads = await Lead.countDocuments({ ...filter, status: 'Converted' });
    const notConvertedLeads = await Lead.countDocuments({ ...filter, status: 'Not Converted' });
    const acceptedLeads = await Lead.countDocuments({ ...filter, status: 'Accepted' });

    res.json({
      success: true,
      totalOnlineLeads,
      totalAdminLeads,
      totalLeads,
      convertedLeads,
      notConvertedLeads,
      acceptedLeads
    });
  } catch (error) {
    console.error('Error fetching report:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
