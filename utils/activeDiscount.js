const { Op } = require('sequelize');

// Discount buyers see and pay: already started and not yet ended.
const activeDiscountWhere = (now = new Date()) => ({
  startDate: { [Op.lte]: now },
  endDate: { [Op.gte]: now },
});

module.exports = { activeDiscountWhere };
