const mongoose = require('mongoose');

const leadSchema = new mongoose.Schema({
  name: { type: String, default: 'Guest Lead', trim: true },
  phone: { type: String, required: true, trim: true },
  email: { type: String, default: '', trim: true },
  company: { type: String, default: '', trim: true },
  source: { type: String, default: 'Website' },
  channel: { 
    type: String, 
    enum: ['Website', 'WhatsApp Message', 'WhatsApp Call', 'Phone Call', 'Referral', 'Walk-in', 'Other'],
    default: 'Website' 
  },
  pickupCity: { type: String, default: '', trim: true },
  deliveryCity: { type: String, default: '', trim: true },
  estimatedWeight: { type: String, default: '', trim: true },
  estimatedValue: { type: Number, default: 0 },
  details: { type: Object, default: {} },
  notes: { type: String, default: '' },

  // Admin Management & Follow-up Fields
  status: {
    type: String,
    enum: ['New', 'Accepted', 'Contacted', 'Follow-up Scheduled', 'Quotation Sent', 'Converted', 'Not Converted'],
    default: 'New'
  },
  temperature: {
    type: String,
    enum: ['None', 'Hot', 'Cold', 'Warm'],
    default: 'None'
  },
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'assignedToModel',
    default: null
  },
  assignedToModel: {
    type: String,
    enum: ['User', 'Admin'],
    default: 'User'
  },
  acceptedBy: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'acceptedByModel',
    default: null
  },
  acceptedByModel: {
    type: String,
    enum: ['User', 'Admin'],
    default: 'User'
  },
  acceptedByName: {
    type: String,
    default: ''
  },
  acceptedAt: {
    type: Date,
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'createdByModel',
    default: null
  },
  createdByModel: {
    type: String,
    enum: ['User', 'Admin'],
    default: 'Admin'
  },
  createdByName: {
    type: String,
    default: ''
  },
  leadGeneratedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  leadGeneratedByName: {
    type: String,
    default: ''
  },
  declinedBy: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],

  // Old Lead / Archive toggle
  isOldLead: {
    type: Boolean,
    default: false
  },
  markedOldAt: {
    type: Date,
    default: null
  },
  markedOldBy: {
    type: String,
    default: ''
  },

  // Converted Order (EP ID) Association
  convertedToBookingId: {
    type: String, // e.g. "EP04602"
    default: ''
  },
  convertedBooking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    default: null
  },
  convertedAt: {
    type: Date,
    default: null
  },
  convertedBy: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'convertedByModel',
    default: null
  },
  convertedByModel: {
    type: String,
    enum: ['User', 'Admin'],
    default: 'User'
  },
  convertedByName: {
    type: String,
    default: ''
  },

  // Next Follow-up Scheduling
  nextFollowUpDate: {
    type: Date,
    default: null
  },
  nextFollowUpNote: {
    type: String,
    default: ''
  },
  nextFollowUpReminderSent: {
    type: Boolean,
    default: false
  },

  // Last Follow-up Tracking
  lastFollowUpDate: {
    type: Date,
    default: null
  },
  lastFollowUpBy: {
    id: { type: mongoose.Schema.Types.ObjectId },
    name: { type: String, default: '' },
    role: { type: String, default: '' }
  },
  lastFollowUpSummary: {
    type: String,
    default: ''
  },
  lastFollowUpChannel: {
    type: String,
    default: ''
  },

  // WhatsApp-style Communication Feed & Remarks
  remarks: [{
    type: { 
      type: String, 
      enum: ['note', 'call_incoming', 'call_outgoing', 'whatsapp_msg', 'whatsapp_call', 'email', 'status_change', 'meeting', 'transfer', 'archive_toggle'], 
      default: 'note' 
    },
    text: { type: String, required: true, trim: true },
    callDuration: { type: String, default: '' },
    followUpDate: { type: Date, default: null },
    authorId: { type: mongoose.Schema.Types.ObjectId },
    authorModel: { type: String, enum: ['User', 'Admin'], default: 'User' },
    authorName: { type: String, default: 'Staff' },
    authorRole: { type: String, default: 'staff' },
    createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

module.exports = mongoose.model('Lead', leadSchema);
