const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    password: { type: String, required: function requirePassword() { return !this.googleId; }, minlength: 8, select: false },
    googleId: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password') && this.password) this.password = await bcrypt.hash(this.password, 12);
});
userSchema.methods.verifyPassword = function verifyPassword(password) {
  return this.password ? bcrypt.compare(password, this.password) : false;
};

const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    hours: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
    category: { type: String, required: true, enum: ['Авто', 'Здоровье', 'Имущество', 'Путешествия', 'Бизнес'] },
    description: { type: String, required: true, trim: true, maxlength: 1500 },
    coverage: { type: Number, required: true, min: 1000 },
    price: { type: Number, required: true, min: 1 },
    termMonths: { type: Number, required: true, min: 1, max: 120 },
    accent: { type: String, default: 'blue' },
  },
  { timestamps: true }
);

const policySchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'InsuranceProduct', required: true },
    customerName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    customerPhone: { type: String, required: true, trim: true, match: /^\+?[0-9 ()-]{7,20}$/ },
    status: { type: String, enum: ['pending', 'active', 'expired'], default: 'pending' },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    autoRenew: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const claimSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    policy: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy', required: true },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    status: { type: String, enum: ['Принято', 'На рассмотрении', 'Решено'], default: 'Принято' },
    document: {
      name: { type: String, default: '' },
      storedName: { type: String, default: '' },
      size: { type: Number, default: 0 },
      mimeType: { type: String, default: '' },
      analysis: { type: String, default: '' },
      analyzedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Branch: mongoose.models.Branch || mongoose.model('Branch', branchSchema),
  InsuranceProduct: mongoose.models.InsuranceProduct || mongoose.model('InsuranceProduct', productSchema),
  Policy: mongoose.models.Policy || mongoose.model('Policy', policySchema),
  Claim: mongoose.models.Claim || mongoose.model('Claim', claimSchema),
};
