const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const dbURI = process.env.DATABASE_URL;
const trustProxyHops = process.env.TRUST_PROXY_HOPS;
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

function validateConfig() {
  const missing = ['JWT_SECRET', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'DATABASE_URL']
    .filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  if (ADMIN_USERNAME !== ADMIN_USERNAME.trim() || ADMIN_USERNAME.length < 3 || ADMIN_USERNAME.length > 50) {
    throw new Error('ADMIN_USERNAME must be between 3 and 50 characters with no surrounding whitespace.');
  }
  if (JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long.');
  }
  if (ADMIN_PASSWORD.length < 12 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD must be 12 to 72 UTF-8 bytes long.');
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(dbURI)) {
    throw new Error('DATABASE_URL must be a MongoDB connection URI.');
  }
  if (trustProxyHops && !/^[1-3]$/.test(trustProxyHops)) {
    throw new Error('TRUST_PROXY_HOPS must be a number from 1 to 3 when configured.');
  }
  for (const origin of allowedOrigins) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(origin);
    } catch (error) {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if (origin === '*' || parsedOrigin.origin !== origin) {
      throw new Error(`CORS_ORIGINS must contain exact origins only: ${origin}`);
    }
  }
}
app.disable('x-powered-by');
if (trustProxyHops) {
  app.set('trust proxy', Number(trustProxyHops));
}
if (allowedOrigins.length) {
  app.use(cors({ origin: allowedOrigins }));
}
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});
app.use('/api/auth', createRateLimiter(10, 15 * 60 * 1000));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true, parameterLimit: 100 }));
app.use(express.static(path.join(__dirname, 'public')));

function createRateLimiter(limit, windowMs) {
  const requestsByIp = new Map();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of requestsByIp) {
      if (record.resetAt <= now) requestsByIp.delete(ip);
    }
  }, Math.min(windowMs, 60000));
  cleanupTimer.unref();

  return (req, res, next) => {
    const now = Date.now();
    let record = requestsByIp.get(req.ip);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
    }
    if (record.count >= limit) {
      res.setHeader('Retry-After', Math.ceil((record.resetAt - now) / 1000));
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    record.count += 1;
    requestsByIp.set(req.ip, record);
    next();
  };
}

async function connectToDatabase() {
  await mongoose.connect(dbURI, {
    serverSelectionTimeoutMS: 10000,
    family: 4
  });
  console.log('Successfully connected to MongoDB Atlas!');
}
const userSchema = new mongoose.Schema({
  _id: { type: String, default: uuidv4 },
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  name: { type: String },
  profilePicture: { type: String },
  aboutMe: { type: String },
  createdAt: { type: Date, default: Date.now },
  isVerified: { type: Boolean, default: true },
  isAdmin: { type: Boolean, default: false }
});
const User = mongoose.model('User', userSchema);
const uploadSchema = new mongoose.Schema({
  _id: { type: String, default: uuidv4 },
  title: { type: String, required: true },
  image: { type: String, required: true },
  uploadedBy: { type: String, ref: 'User', required: true },
  author: { type: String, default: '' },
  synopsis: { type: String, default: '' },
  genre: { type: String, default: '' },
  status: { type: String, default: 'published' },
  uploadedAt: { type: Date, default: Date.now }
});
const Upload = mongoose.model('Upload', uploadSchema);

function normalizeGenres(value) {
  return [...new Set(String(value || '')
    .split(',')
    .map((genre) => genre.trim())
    .filter(Boolean))]
    .join(', ');
}
const ratingSchema = new mongoose.Schema({
  _id: { type: String, default: uuidv4 },
  uploadId: { type: String, ref: 'Upload', required: true },
  userId: { type: String, ref: 'User', required: true },
  rating: { type: Number, required: true }
}, { timestamps: { createdAt: 'createdAt', updatedAt: false } });
ratingSchema.index({ uploadId: 1, userId: 1 }, { unique: true });
const Rating = mongoose.model('Rating', ratingSchema);

const commentSchema = new mongoose.Schema({
  _id: { type: String, default: uuidv4 },
  uploadId: { type: String, ref: 'Upload', required: true },
  user: { type: String, default: 'Guest' },
  text: { type: String, required: true, maxlength: 220 },
  profilePicture: { type: String, default: null },
  createdAt: { type: Date, default: Date.now }
});
const Comment = mongoose.model('Comment', commentSchema);
const reportSchema = new mongoose.Schema({
  _id: { type: String, default: uuidv4 },
  reporterId: { type: String, ref: 'User', required: true },
  targetType: { type: String, enum: ['title', 'comment'], required: true },
  targetId: { type: String, required: true },
  uploadId: { type: String, ref: 'Upload', required: true },
  reason: { type: String, enum: ['inappropriate', 'spam', 'copyright', 'other'], required: true },
  details: { type: String, default: '', maxlength: 500 },
  status: { type: String, enum: ['open', 'dismissed', 'actioned'], default: 'open' },
  createdAt: { type: Date, default: Date.now }
});
reportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } }
);
const Report = mongoose.model('Report', reportSchema);
async function ensureAdminExists() {
  const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const admin = await User.findOne({ username: ADMIN_USERNAME });

  if (admin) {
    if (!(await bcrypt.compare(ADMIN_PASSWORD, admin.password)) || !admin.isAdmin) {
      admin.password = hashedPassword;
      admin.isAdmin = true;
      await admin.save();
    }
    return;
  }

  await User.create({
    _id: uuidv4(),
    username: ADMIN_USERNAME,
    password: hashedPassword,
    name: 'Admin',
    isVerified: true,
    isAdmin: true
  });
}
app.post('/api/auth/signup', async (req, res) => {
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  if (username.length < 3 || username.length > 50) {
    return res.status(400).json({ error: 'Username must be between 3 and 50 characters' });
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Password must be at least 12 characters and no more than 72 UTF-8 bytes' });
  }

  try {
    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    const newUser = await User.create({
      _id: userId,
      username,
      password: hashedPassword,
      name: username,
      isVerified: true,
      isAdmin: false
    });

    const token = jwt.sign({ id: newUser._id, username: newUser.username, isAdmin: newUser.isAdmin }, JWT_SECRET, {
      expiresIn: '7d'
    });

    res.json({
      success: true,
      token,
      user: {
        id: newUser._id,
        username: newUser.username,
        name: newUser.username,
        isAdmin: newUser.isAdmin
      }
    });
  } catch (error) {
    console.error('Signup failed:', error);
    res.status(500).json({ error: 'Unable to create account' });
  }
});
app.post('/api/auth/admin-signup', async (req, res) => {
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
    return res.status(403).json({ error: 'Invalid admin credentials. Only authorized credentials can create the admin account.' });
  }

  try {
    const existingAdmin = await User.findOne({ username });
    if (existingAdmin) {
      return res.status(400).json({ error: 'Admin account already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    const newAdmin = await User.create({
      _id: userId,
      username,
      password: hashedPassword,
      name: username,
      isVerified: true,
      isAdmin: true
    });

    const token = jwt.sign({ id: newAdmin._id, username: newAdmin.username, isAdmin: true }, JWT_SECRET, {
      expiresIn: '7d'
    });

    res.json({
      success: true,
      token,
      user: {
        id: newAdmin._id,
        username: newAdmin.username,
        name: newAdmin.username,
        isAdmin: true
      }
    });
  } catch (error) {
    console.error('Admin account creation failed:', error);
    res.status(500).json({ error: 'Unable to create admin account' });
  }
});
app.post('/api/auth/signin', async (req, res) => {
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Invalid username or password' });
  }

  try {
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user._id, username: user.username, isAdmin: user.isAdmin }, JWT_SECRET, {
      expiresIn: '7d'
    });

    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        username: user.username,
        name: user.name || user.username,
        isAdmin: !!user.isAdmin
      }
    });
  } catch (error) {
    console.error('Signin failed:', error);
    res.status(500).json({ error: 'Unable to sign in' });
  }
});

function isAdminUser(user) {
  return Boolean(user && (user.isAdmin === true || user.isAdmin === 1 || user.isAdmin === '1'));
}

async function verifyToken(req, res, next) {
  const authorization = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) {
    return res.status(401).json({ error: 'No token provided' });
  }

  let decoded;
  try {
    decoded = jwt.verify(match[1], JWT_SECRET);
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
    return;
  }

  try {
    const user = await User.findById(decoded.id).select('isAdmin');
    if (!user) return res.status(401).json({ error: 'Invalid token' });
    req.user = { ...decoded, isAdmin: isAdminUser(user) };
    return next();
  } catch (error) {
    console.error('Token account lookup failed:', error);
    return res.status(500).json({ error: 'Unable to verify account' });
  }
}

app.get('/api/uploads/:id/comments', async (req, res) => {
  try {
    const upload = await Upload.findById(req.params.id).select('status');
    if (!upload || upload.status !== 'published') {
      return res.status(404).json({ error: 'Title not found' });
    }
    const comments = await Comment.find({ uploadId: req.params.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json(comments);
  } catch (error) {
    res.status(500).json({ error: 'Error loading comments' });
  }
});

app.post('/api/uploads/:id/comments', createRateLimiter(30, 60 * 1000), async (req, res) => {
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'Comment text is required' });
  if (text.length > 220) return res.status(400).json({ error: 'Comment is too long' });

  try {
    const upload = await Upload.findById(req.params.id).select('status');
    if (!upload || upload.status !== 'published') {
      return res.status(404).json({ error: 'Title not found' });
    }
    let commenter = { user: 'Guest', profilePicture: null };
    if (req.headers.authorization) {
      const authorization = /^Bearer\s+(.+)$/i.exec(req.headers.authorization);
      if (!authorization) return res.status(401).json({ error: 'Invalid token' });
      const decoded = jwt.verify(authorization[1], JWT_SECRET);
      const user = await User.findById(decoded.id).select('username name profilePicture');
      if (!user) return res.status(401).json({ error: 'Invalid token' });
      commenter = {
        user: user.name || user.username,
        profilePicture: user.profilePicture || null
      };
    }
    const comment = await Comment.create({
      uploadId: req.params.id,
      user: commenter.user,
      text,
      profilePicture: commenter.profilePicture
    });
    res.status(201).json(comment);
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    res.status(500).json({ error: 'Error saving comment' });
  }
});
app.post('/api/reports', createRateLimiter(5, 15 * 60 * 1000), verifyToken, async (req, res) => {
  const body = req.body || {};
  const { targetType, targetId, reason } = body;
  const details = typeof body.details === 'string' ? body.details.trim() : '';
  const validReasons = ['inappropriate', 'spam', 'copyright', 'other'];

  if (!['title', 'comment'].includes(targetType) ||
      typeof targetId !== 'string' || !targetId.trim() || targetId.length > 100 ||
      !validReasons.includes(reason) ||
      (body.details !== undefined && typeof body.details !== 'string') ||
      details.length > 500) {
    return res.status(400).json({ error: 'A valid report target, reason, and details are required' });
  }

  try {
    let uploadId = targetId;
    if (targetType === 'title') {
      const upload = await Upload.findById(targetId).select('_id status');
      if (!upload || upload.status !== 'published') {
        return res.status(404).json({ error: 'Title not found' });
      }
    } else {
      const comment = await Comment.findById(targetId).select('uploadId');
      if (!comment) return res.status(404).json({ error: 'Comment not found' });
      const upload = await Upload.findById(comment.uploadId).select('_id status');
      if (!upload || upload.status !== 'published') {
        return res.status(404).json({ error: 'Title not found' });
      }
      uploadId = comment.uploadId;
    }

    const existingReport = await Report.findOne({
      reporterId: req.user.id,
      targetType,
      targetId,
      status: 'open'
    }).select('_id');
    if (existingReport) {
      return res.status(409).json({ error: 'You already reported this item' });
    }

    const report = await Report.create({
      reporterId: req.user.id,
      targetType,
      targetId,
      uploadId,
      reason,
      details
    });
    return res.status(201).json({ success: true, id: report._id });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'You already reported this item' });
    }
    console.error('Error creating report:', error);
    return res.status(500).json({ error: 'Unable to submit report' });
  }
});
app.get('/api/reports', verifyToken, async (req, res) => {
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const reports = await Report.find({ status: 'open' })
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();
    const uploadIds = [...new Set(reports.map((report) => report.uploadId))];
    const commentIds = reports
      .filter((report) => report.targetType === 'comment')
      .map((report) => report.targetId);
    const reporterIds = [...new Set(reports.map((report) => report.reporterId))];
    const [uploads, comments, reporters] = await Promise.all([
      Upload.find({ _id: { $in: uploadIds } }).select('title').lean(),
      Comment.find({ _id: { $in: commentIds } }).select('text user').lean(),
      User.find({ _id: { $in: reporterIds } }).select('username name').lean()
    ]);
    const uploadById = new Map(uploads.map((upload) => [upload._id, upload]));
    const commentById = new Map(comments.map((comment) => [comment._id, comment]));
    const reporterById = new Map(reporters.map((reporter) => [reporter._id, reporter]));

    return res.json(reports.map((report) => {
      const upload = uploadById.get(report.uploadId);
      const comment = report.targetType === 'comment' ? commentById.get(report.targetId) : null;
      const reporter = reporterById.get(report.reporterId);
      return {
        id: report._id,
        targetType: report.targetType,
        targetId: report.targetId,
        uploadId: report.uploadId,
        title: upload ? upload.title : 'Unavailable title',
        targetText: comment ? comment.text : '',
        targetAuthor: comment ? comment.user : '',
        reason: report.reason,
        details: report.details,
        reporterName: reporter ? (reporter.name || reporter.username) : 'Former user',
        createdAt: report.createdAt
      };
    }));
  } catch (error) {
    console.error('Error loading reports:', error);
    return res.status(500).json({ error: 'Unable to load reports' });
  }
});
app.patch('/api/reports/:id', verifyToken, async (req, res) => {
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  const status = req.body && req.body.status;
  if (!['dismissed', 'actioned'].includes(status)) {
    return res.status(400).json({ error: 'Report status must be dismissed or actioned' });
  }

  try {
    const report = await Report.findOneAndUpdate(
      { _id: req.params.id, status: 'open' },
      { status },
      { new: true, runValidators: true }
    );
    if (!report) return res.status(404).json({ error: 'Open report not found' });
    return res.json({ success: true, status: report.status });
  } catch (error) {
    console.error('Error updating report:', error);
    return res.status(500).json({ error: 'Unable to update report' });
  }
});
app.delete('/api/comments/:id', verifyToken, async (req, res) => {
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const comment = await Comment.findByIdAndDelete(req.params.id);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
    return res.json({ success: true });
  } catch (error) {
    console.error('Error deleting comment:', error);
    return res.status(500).json({ error: 'Unable to delete comment' });
  }
});
app.get('/api/uploads', (req, res, next) => {
  const status = req.query.status || 'published';
  if (status !== 'published' && status !== 'pending') {
    return res.status(400).json({ error: 'Invalid upload status' });
  }
  if (status === 'pending') return verifyToken(req, res, next);
  next();
}, async (req, res) => {
  const status = req.query.status || 'published';

  try {
    let filter = { status: status };
    if (status === 'pending' && !isAdminUser(req.user)) {
      filter.uploadedBy = req.user.id;
    }

    const rows = await Upload.find(filter)
      .select('id title author synopsis genre uploadedBy uploadedAt status')
      .sort({ uploadedAt: -1 })
      .limit(50)
      .lean();

    const uploadsWithRatings = await Promise.all(
      rows.map(async (upload) => {
        const ratingStats = await Rating.aggregate([
          { $match: { uploadId: upload._id } },
          {
            $group: {
              _id: null,
              avgRating: { $avg: '$rating' },
              totalRatings: { $sum: 1 }
            }
          }
        ]);

        const hasStats = ratingStats.length > 0;
        return {
          id: upload._id,
          title: upload.title,
          author: upload.author,
          synopsis: upload.synopsis,
          genre: upload.genre,
          uploadedBy: upload.uploadedBy,
          uploadedAt: upload.uploadedAt,
          status: upload.status,
          avgRating: hasStats ? parseFloat(ratingStats[0].avgRating).toFixed(1) : "0.0",
          totalRatings: hasStats ? ratingStats[0].totalRatings : 0
        };
      })
    );

    res.json(uploadsWithRatings);
  } catch (error) {
    res.status(500).json({ error: 'Error fetching uploads' });
  }
});
app.get('/api/uploads/:id/image', async (req, res) => {
  try {
    const row = await Upload.findById(req.params.id).select('image status uploadedBy');
    if (!row || !row.image) {
      return res.status(404).json({ error: 'Upload not found' });
    }
    if (row.status !== 'published') {
      const authorization = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
      if (!authorization) return res.status(401).json({ error: 'Authentication required' });
      let user;
      try {
        user = jwt.verify(authorization[1], JWT_SECRET);
      } catch (error) {
        return res.status(401).json({ error: 'Invalid token' });
      }
      const account = await User.findById(user.id).select('isAdmin');
      if (!account) return res.status(401).json({ error: 'Invalid token' });
      if (!isAdminUser(account) && row.uploadedBy !== user.id) {
        return res.status(403).json({ error: 'You cannot view this submission' });
      }
    }
    res.setHeader('Content-Type', 'image/png');
    res.send(Buffer.from(row.image.split(',')[1], 'base64'));
  } catch (error) {
    res.status(500).json({ error: 'Error pulling image file source raw binary content data stream' });
  }
});
app.post('/api/uploads', verifyToken, async (req, res) => {
  const { title, image, author, synopsis, genre } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || typeof image !== 'string') {
    return res.status(400).json({ error: 'Title and image required' });
  }
  if ([author, synopsis, genre].some((value) => value !== undefined && typeof value !== 'string')) {
    return res.status(400).json({ error: 'Title details must be text' });
  }
  if (title.length > 150 || String(author || '').length > 100 ||
      String(synopsis || '').length > 5000 || String(genre || '').length > 200) {
    return res.status(400).json({ error: 'One or more title fields are too long' });
  }
  if (image.length > 49 * 1024 * 1024 || !PNG_DATA_URL.test(image)) {
    return res.status(400).json({ error: 'Cover image must be a PNG smaller than 36 MB' });
  }
  try {
    const newUpload = await Upload.create({
      _id: uuidv4(),
      title,
      image,
      uploadedBy: req.user.id,
      author: author || '',
      synopsis: synopsis || '',
      genre: normalizeGenres(genre),
      status: 'pending'
    });
    res.json({ success: true, id: newUpload._id });
  } catch (error) {
    res.status(500).json({ error: 'Error creating upload' });
  }
});
app.delete('/api/uploads/:id', verifyToken, async (req, res) => {
  const uploadId = req.params.id;
  try {
    const upload = await Upload.findById(uploadId).select('uploadedBy status');
    if (!upload) {
      return res.status(404).json({ error: 'Upload not found' });
    }
    const isAdmin = isAdminUser(req.user);
    const isOwnerOfPending = upload.uploadedBy === req.user.id && upload.status === 'pending';
    if (!isAdmin && !isOwnerOfPending) {
      return res.status(403).json({ error: 'You can only delete your own pending submissions' });
    }
    await Rating.deleteMany({ uploadId: uploadId });
    await Comment.deleteMany({ uploadId: uploadId });
    await Upload.findByIdAndDelete(uploadId);
    res.json({ success: true, message: 'Upload deleted' });
  } catch (error) {
    res.status(500).json({ error: 'Error deleting upload elements' });
  }
});
app.put('/api/uploads/:id', verifyToken, async (req, res) => {
  const uploadId = req.params.id;
  const { title, image, author, synopsis, genre } = req.body || {};
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Title is required' });
  }
  if ([author, synopsis, genre].some((value) => value !== undefined && typeof value !== 'string')) {
    return res.status(400).json({ error: 'Title details must be text' });
  }
  if (title.length > 150 || String(author || '').length > 100 ||
      String(synopsis || '').length > 5000 || String(genre || '').length > 200) {
    return res.status(400).json({ error: 'One or more title fields are too long' });
  }
  if (image !== undefined && image !== '' &&
      (typeof image !== 'string' || image.length > 49 * 1024 * 1024 || !PNG_DATA_URL.test(image))) {
    return res.status(400).json({ error: 'Cover image must be a PNG smaller than 36 MB' });
  }
  try {
    const upload = await Upload.findById(uploadId);
    if (!upload) {
      return res.status(404).json({ error: 'Upload not found' });
    }
    if (upload.uploadedBy !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own uploads' });
    }
    if (upload.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending uploads can be edited' });
    }
    upload.title = title;
    upload.author = author || '';
    upload.synopsis = synopsis || '';
    upload.genre = normalizeGenres(genre);
    if (image) upload.image = image;
    await upload.save();
    res.json({ success: true, id: uploadId });
  } catch (error) {
    res.status(500).json({ error: 'Error updating upload' });
  }
});
app.post('/api/uploads/:id/publish', verifyToken, async (req, res) => {
  const uploadId = req.params.id;
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Only admins can publish uploads' });
  }
  try {
    const upload = await Upload.findById(uploadId);
    if (!upload) {
      return res.status(404).json({ error: 'Upload not found' });
    }
    if (upload.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending uploads can be published' });
    }
    upload.status = 'published';
    await upload.save();
    res.json({
      success: true,
      upload: {
        id: upload._id,
        title: upload.title,
        author: upload.author,
        synopsis: upload.synopsis,
        genre: upload.genre,
        uploadedBy: upload.uploadedBy,
        uploadedAt: upload.uploadedAt,
        status: upload.status
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Error publishing upload' });
  }
});
app.post('/api/uploads/:id/reject', verifyToken, async (req, res) => {
  const uploadId = req.params.id;
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Only admins can reject uploads' });
  }
  try {
    const upload = await Upload.findById(uploadId);
    if (!upload) {
      return res.status(404).json({ error: 'Upload not found' });
    }
    if (upload.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending uploads can be rejected' });
    }
    await Rating.deleteMany({ uploadId: uploadId });
    await Comment.deleteMany({ uploadId: uploadId });
    await Upload.findByIdAndDelete(uploadId);
    res.json({ success: true, message: 'Upload rejected and removed' });
  } catch (error) {
    res.status(500).json({ error: 'Error rejecting upload' });
  }
});
app.post('/api/ratings', verifyToken, async (req, res) => {
  const { uploadId, rating } = req.body || {};
  if (typeof uploadId !== 'string' || !uploadId ||
      typeof rating !== 'number' || !Number.isFinite(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Valid uploadId and rating (1-5) required' });
  }
  try {
    await Rating.findOneAndUpdate(
      { uploadId, userId: req.user.id },
      { rating },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const stats = await Rating.aggregate([
      { $match: { uploadId: uploadId } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$rating' },
          totalRatings: { $sum: 1 }
        }
      }
    ]);
    res.json({
      success: true,
      avgRating: stats.length > 0 ? parseFloat(stats[0].avgRating).toFixed(1) : "0.0",
      totalRatings: stats.length > 0 ? stats[0].totalRatings : 0
    });
  } catch (error) {
    res.status(500).json({ error: 'Error saving rating metric points data' });
  }
});
app.get('/api/ratings/:uploadId', verifyToken, async (req, res) => {
  try {
    const row = await Rating.findOne({ uploadId: req.params.uploadId, userId: req.user.id }).select('rating');
    res.json({ rating: row ? row.rating : 0 });
  } catch (error) {
    res.json({ rating: 0 });
  }
});
app.get('/api/profile', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({
      id: user._id,
      username: user.username,
      name: user.name,
      profilePicture: user.profilePicture,
      aboutMe: user.aboutMe,
      createdAt: user.createdAt,
      isAdmin: user.isAdmin
    });
  } catch (error) {
    res.status(500).json({ error: 'Error fetching profile dataset' });
  }
});
app.put('/api/profile', verifyToken, async (req, res) => {
  const { name, aboutMe, profilePicture } = req.body || {};
  const updateData = {};
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 50) {
      return res.status(400).json({ error: 'Name must be between 1 and 50 characters' });
    }
    updateData.name = name.trim();
  }
  if (aboutMe !== undefined) {
    if (typeof aboutMe !== 'string' || aboutMe.length > 300) {
      return res.status(400).json({ error: 'About Me must be 300 characters or less' });
    }
    updateData.aboutMe = aboutMe;
  }
  if (profilePicture !== undefined) {
    if (typeof profilePicture !== 'string' || profilePicture.length > 7 * 1024 * 1024 || !IMAGE_DATA_URL.test(profilePicture)) {
      return res.status(400).json({ error: 'Profile picture must be a supported image under 5 MB' });
    }
    updateData.profilePicture = profilePicture;
  }
  if (Object.keys(updateData).length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }
  try {
    const updatedUser = await User.findByIdAndUpdate(req.user.id, updateData, { new: true }).select('-password');
    res.json({
      success: true,
      user: {
        id: updatedUser._id,
        username: updatedUser.username,
        name: updatedUser.name,
        profilePicture: updatedUser.profilePicture,
        aboutMe: updatedUser.aboutMe,
        createdAt: updatedUser.createdAt,
        isAdmin: updatedUser.isAdmin
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Error updating profile dataset' });
  }
});
app.get('/api/profile/:userId/picture', async (req, res) => {
  try {
    const row = await User.findById(req.params.userId).select('profilePicture');
    if (!row || !row.profilePicture) {
      return res.status(404).json({ error: 'Profile picture not found' });
    }
    const picture = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(row.profilePicture);
    if (!picture) return res.status(404).json({ error: 'Profile picture not found' });
    res.setHeader('Content-Type', picture[1]);
    res.send(Buffer.from(picture[2], 'base64'));
  } catch (error) {
    res.status(500).json({ error: 'Error pulling profile media data stream payload' });
  }
});
async function startServer() {
  try {
    validateConfig();
    await connectToDatabase();
    await ensureAdminExists();
  } catch (error) {
    console.error('Server startup failed:', error.message);
    console.error('Check the required environment variables and MongoDB network access.');
    process.exitCode = 1;
    return;
  }

  app.listen(PORT, () => {
    console.log(`🚀 Comicary Mongoose server running on http://localhost:${PORT}`);
  });
}
startServer();
