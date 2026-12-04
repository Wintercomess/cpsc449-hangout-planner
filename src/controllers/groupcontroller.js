const mongoose = require('mongoose');
const Group = require('../models/Group');
const Idea = require('../models/Idea');
const Task = require('../models/Task');
const Expense = require('../models/Expense');
const { emitToGroup } = require('../socket');

require('../models/User');

// POST /api/groups
async function createGroup(req, res) {
  const { name, description } = req.body || {};
  const userId = req.user.userId;

  if (!name?.trim()) {
    return res.status(400).json({ success: false, error: 'Group name is required' });
  }

  const group = await Group.create({
    name: name.trim(),
    description: description?.trim() || '',
    createdBy: userId,
    members: [{ user: userId, role: 'owner' }],
  });

  res.status(201).json({ success: true, data: group });
}

// GET /api/groups  -> only the groups the logged-in user is in
async function getAllGroups(req, res) {
  const groups = await Group.find({ 'members.user': req.user.userId })
    .populate('createdBy', 'name email')
    .populate('members.user', 'name email')
    .sort({ createdAt: -1 });

  res.status(200).json({ success: true, data: groups });
}

// GET /api/groups/:id
async function getGroupById(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, error: 'Invalid group ID' });
  }

  const group = await Group.findById(req.params.id)
    .populate('createdBy', 'name email')
    .populate('members.user', 'name email');

  if (!group) {
    return res.status(404).json({ success: false, error: 'Group not found' });
  }

  res.status(200).json({ success: true, data: group });
}

// PATCH /api/groups/:id
async function updateGroup(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, error: 'Invalid group ID' });
  }

  const { name, description } = req.body || {};
  const updates = {};
  if (name !== undefined) updates.name = name.trim();
  if (description !== undefined) updates.description = description.trim();

  const group = await Group.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  })
    .populate('createdBy', 'name email')
    .populate('members.user', 'name email');

  if (!group) {
    return res.status(404).json({ success: false, error: 'Group not found' });
  }

  emitToGroup(group._id.toString(), 'group:updated', group);

  res.status(200).json({ success: true, data: group });
}

// DELETE /api/groups/:id
async function deleteGroup(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, error: 'Invalid group ID' });
  }

  const group = await Group.findByIdAndDelete(req.params.id);

  if (!group) {
    return res.status(404).json({ success: false, error: 'Group not found' });
  }

  // Also delete the group's hangout ideas, tasks and expenses so nothing is left behind
  await Promise.all([
    Idea.deleteMany({ group: group._id }),
    Task.deleteMany({ group: group._id }),
    Expense.deleteMany({ group: group._id }),
  ]);

  emitToGroup(group._id.toString(), 'group:deleted', { id: group._id });

  res.status(200).json({ success: true, message: 'Group deleted successfully' });
}

module.exports = {
  createGroup,
  getAllGroups,
  getGroupById,
  updateGroup,
  deleteGroup,
};