const Idea = require('../models/Idea');
const { emitToGroup } = require('../socket');

async function getFormattedIdeas(groupId) {
  const ideas = await Idea.find({ group: groupId }).sort({ createdAt: -1 }).lean();
  return ideas.map((idea) => ({ ...idea, voteCount: idea.votes.length }));
}

// POST /api/groups/:id/ideas
async function createIdea(req, res) {
  const { id: groupId } = req.params;
  const { category, value, hangoutTitle } = req.body || {};

  if (!category || !value?.trim()) {
    return res.status(400).json({ success: false, error: 'category and value are required' });
  }

  const idea = await Idea.create({
    group: groupId,
    hangoutTitle: hangoutTitle?.trim() || 'Group Plan',
    category,
    value: value.trim(),
    proposedBy: req.user.userId,
  });

  const ideas = await getFormattedIdeas(groupId);
  emitToGroup(groupId, 'votes:updated', ideas);

  res.status(201).json({ success: true, data: idea });
}

// GET /api/groups/:id/ideas
async function getIdeas(req, res) {
  const ideas = await getFormattedIdeas(req.params.id);
  res.status(200).json({ success: true, data: ideas });
}

// POST /api/groups/:id/vote
// POST /api/groups/:id/vote
async function castVote(req, res) {
  const { id: groupId } = req.params;
  const { ideaId } = req.body || {};
  const voterId = req.user.userId;

  if (!ideaId) {
    return res.status(400).json({ success: false, error: 'ideaId is required' });
  }

  const targetIdea = await Idea.findOne({ _id: ideaId, group: groupId });
  if (!targetIdea) {
    return res.status(404).json({ success: false, error: 'Idea not found' });
  }

  const alreadyVoted = targetIdea.votes.some((v) => String(v) === String(voterId));

  // Clear previous vote in the same hangout and category (enforces 1 vote per category)
  await Idea.updateMany(
    {
      group: groupId,
      hangoutTitle: targetIdea.hangoutTitle,
      category: targetIdea.category,
    },
    { $pull: { votes: voterId } }
  );

  // Only add the vote if they weren't already voting for this option (otherwise it stays unvoted)
  if (!alreadyVoted) {
    await Idea.findByIdAndUpdate(ideaId, { $addToSet: { votes: voterId } });
  }

  const ideas = await getFormattedIdeas(groupId);
  emitToGroup(groupId, 'votes:updated', ideas);

  res.status(200).json({ success: true, data: ideas });
}

// POST /api/groups/:id/finalize
async function finalizePlan(req, res) {
  const { id: groupId } = req.params;
  const { hangoutTitle } = req.body || {};

  const filter = { group: groupId };
  if (hangoutTitle) filter.hangoutTitle = hangoutTitle;

  const ideas = await Idea.find(filter);

  const winners = {};
  for (const category of ['location', 'date', 'time']) {
    const inCategory = ideas.filter((i) => i.category === category);
    if (inCategory.length > 0) {
      inCategory.sort((a, b) => b.votes.length - a.votes.length);
      winners[category] = inCategory[0];
    }
  }

  const winnerIds = Object.values(winners).map((w) => w._id);
  await Idea.updateMany(filter, { isFinalized: false });
  await Idea.updateMany({ _id: { $in: winnerIds } }, { isFinalized: true });

  emitToGroup(groupId, 'plan:finalized', winners);

  res.status(200).json({ success: true, data: winners });
}

// DELETE /api/groups/:id/hangouts/:title  (owner or organizer)
// A hangout is all the date/place options that share the same hangoutTitle
async function deleteHangout(req, res) {
  const { id: groupId, title } = req.params;

  const result = await Idea.deleteMany({ group: groupId, hangoutTitle: title });
  if (result.deletedCount === 0) {
    return res.status(404).json({ success: false, error: 'Hangout not found' });
  }

  const ideas = await getFormattedIdeas(groupId);
  emitToGroup(groupId, 'votes:updated', ideas);

  res.status(200).json({ success: true, message: 'Hangout deleted' });
}

module.exports = { createIdea, getIdeas, castVote, finalizePlan, deleteHangout };