const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ message: 'Войдите в аккаунт, чтобы продолжить.' });

  try {
    req.userId = jwt.verify(token, process.env.JWT_SECRET).sub;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Сессия истекла. Войдите снова.' });
    }
    return next(error);
  }
}

function validateObjectId(req, res, next) {
  const mongoose = require('mongoose');
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Некорректный идентификатор.' });
  return next();
}

module.exports = { requireAuth, validateObjectId };
