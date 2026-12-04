const express = require('express');
const router = express.Router();
const groupcontroller = require('../controllers/groupcontroller');
const votingController = require('../controllers/voting.controller');
const taskController = require('../controllers/task.controller');
const expenseController = require('../controllers/expense.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireGroupRole } = require('../middleware/groupRbac.middleware');

// Every group route needs a logged-in user (401 if not).
router.use(requireAuth);

// Who can do what inside a group (403 if your role isn't listed):
//   owner     - everything, plus edit/delete the group (and change roles, see member.routes.js)
//   organizer - finalize the vote, create/delete tasks, edit/delete expenses
//   member    - view, suggest ideas, vote, claim tasks, add expenses
const anyMember = requireGroupRole('owner', 'organizer', 'member');
const organizers = requireGroupRole('owner', 'organizer');
const ownerOnly = requireGroupRole('owner');

// Group CRUD
router.post('/', groupcontroller.createGroup); // creator becomes the owner
router.get('/', groupcontroller.getAllGroups); // only the groups you're in
router.get('/:id', anyMember, groupcontroller.getGroupById);
router.patch('/:id', ownerOnly, groupcontroller.updateGroup);
router.delete('/:id', ownerOnly, groupcontroller.deleteGroup);

// Voting
router.post('/:id/ideas', anyMember, votingController.createIdea);
router.get('/:id/ideas', anyMember, votingController.getIdeas);
router.post('/:id/vote', anyMember, votingController.castVote);
router.post('/:id/finalize', organizers, votingController.finalizePlan);
router.delete('/:id/hangouts/:title', organizers, votingController.deleteHangout);

// Tasks
router.post('/:id/tasks', organizers, taskController.createTask);
router.get('/:id/tasks', anyMember, taskController.getTasks);
router.patch('/:id/tasks/:taskId', anyMember, taskController.updateTask); // members claim tasks
router.delete('/:id/tasks/:taskId', organizers, taskController.deleteTask);

// Expenses
router.post('/:id/expenses', anyMember, expenseController.createExpense);
router.get('/:id/expenses', anyMember, expenseController.getExpenses);
router.patch('/:id/expenses/:expenseId', organizers, expenseController.updateExpense);
router.delete('/:id/expenses/:expenseId', organizers, expenseController.deleteExpense);

module.exports = router;
