const mongoose = require("mongoose");

const ROLE_FIELDS = ["salesAgent", "handlingAgent", "packagingAgent", "trackingAgent"];

const ROLE_FIELD_LABELS = {
  salesAgent: "Lead Generation (Lead by)",
  handlingAgent: "Lead Conversion (Handled by)",
  packagingAgent: "Dispatch by",
  trackingAgent: "Tracking by",
};

function normalizeObjectId(val) {
  if (!val || val === "none" || val === "None" || val === "") return null;
  const raw = typeof val === "object" ? val._id : val;
  if (!raw) return null;
  const str = raw.toString().trim();
  return mongoose.Types.ObjectId.isValid(str) ? str : null;
}

function getActorInfo(req) {
  const actor = req.user || req.admin || {};
  const actorId = actor._id || actor.id || null;
  const actorName =
    req.user?.name ||
    req.user?.username ||
    req.admin?.name ||
    req.admin?.username ||
    "Admin";
  const actorRole = req.user?.role || req.admin?.role || "admin";
  return { actorId, actorName, actorRole };
}

async function resolveUsersMap(UserModel, ids) {
  const uniqueIds = [...new Set(ids.filter((id) => id && mongoose.Types.ObjectId.isValid(String(id))).map(String))];
  const map = {};
  if (uniqueIds.length === 0) return map;
  const users = await UserModel.find({ _id: { $in: uniqueIds } })
    .select("name username role")
    .lean();
  users.forEach((u) => {
    const label = u.name || u.username || "Staff";
    map[u._id.toString()] = u.role ? `${label} (${u.role})` : label;
  });
  return map;
}

/**
 * Build structured roleChangesHistory entries for changed internal role fields.
 */
async function buildRoleChangeEntries({ UserModel, existingDoc, incomingRoles, actor, actionPrefix = "Updated" }) {
  const idsToResolve = [];
  const normalizedPairs = [];

  for (const field of ROLE_FIELDS) {
    if (incomingRoles[field] === undefined) continue;
    const oldVal = normalizeObjectId(existingDoc?.[field]);
    const newVal = normalizeObjectId(incomingRoles[field]);
    if (oldVal !== newVal) {
      if (oldVal) idsToResolve.push(oldVal);
      if (newVal) idsToResolve.push(newVal);
      normalizedPairs.push({ field, oldVal, newVal });
    }
  }

  if (normalizedPairs.length === 0) return [];

  const usersMap = await resolveUsersMap(UserModel, idsToResolve);
  const now = new Date();

  return normalizedPairs.map(({ field, oldVal, newVal }) => {
    const fieldLabel = ROLE_FIELD_LABELS[field] || field;
    const oldLabel = oldVal ? usersMap[oldVal] || oldVal : "None";
    const newLabel = newVal ? usersMap[newVal] || newVal : "None";
    return {
      action: `${actionPrefix} ${fieldLabel}`,
      field,
      oldValue: oldVal || null,
      oldValueName: oldLabel,
      newValue: newVal || null,
      newValueName: newLabel,
      updatedBy: actor?.actorId || null,
      updatedByName: actor?.actorName || "Admin",
      updatedByRole: actor?.actorRole || "admin",
      details: `Changed from ${oldLabel} to ${newLabel}`,
      timestamp: now,
    };
  });
}

/**
 * Build initial role assignment history entries when a booking is first created.
 */
async function buildInitialRoleEntries({ UserModel, assignedRoles, actor, sourceLabel = "at booking creation" }) {
  const ids = ROLE_FIELDS.map((f) => normalizeObjectId(assignedRoles[f])).filter(Boolean);
  if (ids.length === 0) return [];

  const usersMap = await resolveUsersMap(UserModel, ids);
  const now = new Date();
  const entries = [];

  for (const field of ROLE_FIELDS) {
    const newVal = normalizeObjectId(assignedRoles[field]);
    if (!newVal) continue;
    const fieldLabel = ROLE_FIELD_LABELS[field] || field;
    const newLabel = usersMap[newVal] || newVal;
    entries.push({
      action: `Assigned ${fieldLabel}`,
      field,
      oldValue: null,
      oldValueName: "None",
      newValue: newVal,
      newValueName: newLabel,
      updatedBy: actor?.actorId || null,
      updatedByName: actor?.actorName || "Admin",
      updatedByRole: actor?.actorRole || "admin",
      details: `Assigned ${newLabel} ${sourceLabel}`,
      timestamp: now,
    });
  }

  return entries;
}

module.exports = {
  ROLE_FIELDS,
  ROLE_FIELD_LABELS,
  normalizeObjectId,
  getActorInfo,
  buildRoleChangeEntries,
  buildInitialRoleEntries,
};
