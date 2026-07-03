const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'hirehelper_super_secret_jwt_key_2026';

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' })); // allow image base64 uploads
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// JSON File Database Configuration
const DB_FILE = path.join(__dirname, 'data.json');

function readDB() {
    if (!fs.existsSync(DB_FILE)) {
        const initialDB = {
            users: [],
            tasks: [],
            requests: [],
            accepted_tasks: [],
            notifications: []
        };
        fs.writeFileSync(DB_FILE, JSON.stringify(initialDB, null, 2), 'utf8');
    }
    try {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {
        console.error("Error reading JSON database, resetting file:", e);
        return { users: [], tasks: [], requests: [], accepted_tasks: [], notifications: [] };
    }
}

function writeDB(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// Helper to generate UUIDs
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

// Mailer Setup — Dual Mode: Real SMTP or Fallback (show OTP on screen)
let transporter;
let smtpReady = false;

async function initMailer() {
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    // Check if credentials are real (not placeholder)
    if (user && pass && !user.includes('your_email') && pass !== 'xxxx xxxx xxxx xxxx') {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.gmail.com',
            port: parseInt(process.env.SMTP_PORT) || 587,
            secure: process.env.SMTP_PORT === '465',
            auth: { user, pass }
        });
        try {
            await transporter.verify();
            smtpReady = true;
            console.log(`✅ Gmail SMTP ready. Emails will be sent from: ${user}`);
        } catch (error) {
            console.warn('⚠️  Gmail SMTP connection failed:', error.message);
            console.warn('   → OTP codes will be shown on-screen instead.');
            transporter = null;
            smtpReady = false;
        }
    } else {
        console.log('📌 SMTP not configured — running in DEMO MODE.');
        console.log('   → OTP codes will be shown directly on screen.');
        console.log('   → To send real emails, configure .env with Gmail App Password.');
        transporter = null;
        smtpReady = false;
    }
}

// Returns { sent: true/false } — never throws
async function sendOTPEmail(email, name, otp) {
    if (!transporter || !smtpReady) {
        console.log(`📋 [DEMO] OTP for ${email}: ${otp}`);
        return { sent: false };
    }

    const from = process.env.SMTP_FROM || `"HireHelper" <${process.env.SMTP_USER}>`;
    const subject = '🔐 Your HireHelper Verification Code';

    const html = `
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0;">
        <tr><td align="center">
          <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;box-shadow:0 4px 24px rgba(37,99,235,0.08);overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#2563eb,#7c3aed);padding:32px 40px;text-align:center;">
                <h1 style="color:#ffffff;margin:0;font-size:28px;font-weight:800;">HireHelper</h1>
                <p style="color:rgba(255,255,255,0.8);margin:6px 0 0;font-size:13px;">On-Demand Task Assistance</p>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 40px;">
                <p style="color:#1e293b;font-size:16px;margin:0 0 8px;">Hello <strong>${name}</strong>,</p>
                <p style="color:#475569;font-size:14px;line-height:1.6;margin:0 0 28px;">
                  Use the verification code below to confirm your email and activate your account.
                </p>
                <div style="background:linear-gradient(135deg,#eff6ff,#f5f3ff);border:2px solid #c7d2fe;border-radius:12px;padding:24px;text-align:center;margin:0 0 24px;">
                  <p style="color:#6366f1;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin:0 0 10px;">Your Verification Code</p>
                  <div style="font-size:42px;font-weight:800;color:#2563eb;letter-spacing:10px;font-family:'Courier New',monospace;">${otp}</div>
                </div>
                <div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:8px;padding:12px 16px;margin:0 0 24px;">
                  <p style="color:#dc2626;font-size:13px;font-weight:600;margin:0;">⚠️ This code expires in <strong>5 minutes</strong>.</p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;text-align:center;">
                <p style="color:#94a3b8;font-size:12px;margin:0;">© 2026 HireHelper</p>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </body>
    </html>
    `;

    try {
        const info = await transporter.sendMail({ from, to: email, subject, html });
        console.log(`📧 OTP email sent to ${email} (ID: ${info.messageId})`);
        return { sent: true };
    } catch (err) {
        console.warn(`⚠️  Email send failed for ${email}:`, err.message);
        console.log(`📋 [FALLBACK] OTP for ${email}: ${otp}`);
        return { sent: false };
    }
}

// Seed Initial Database Data
function seedDatabase() {
    const db = readDB();
    if (db.users.length > 0) return; // already seeded

    console.log("🌱 Seeding database initial records...");

    const userSarah = {
        id: "sarah-johnson-uuid",
        first_name: "Sarah",
        last_name: "Johnson",
        phone_number: "+1 (555) 123-4567",
        email_id: "sarah.j@example.com",
        password: bcrypt.hashSync("password123", 10),
        bio: "Helpful neighbor and organic gardener. Love pets and outdoors!",
        profile_picture: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        is_verified: true,
        otp_code: null,
        otp_expires_at: null
    };

    const userRobert = {
        id: "robert-wilson-uuid",
        first_name: "Robert",
        last_name: "Wilson",
        phone_number: "+1 (555) 987-6543",
        email_id: "robert.w@example.com",
        password: bcrypt.hashSync("password123", 10),
        bio: "Professional painter and handyman. 10+ years of home maintenance experience.",
        profile_picture: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        is_verified: true,
        otp_code: null,
        otp_expires_at: null
    };

    const userEmily = {
        id: "emily-chen-uuid",
        first_name: "Emily",
        last_name: "Chen",
        phone_number: "+1 (555) 456-7890",
        email_id: "emily.c@example.com",
        password: bcrypt.hashSync("password123", 10),
        bio: "IT systems consultant. Can help set up computers, Wi-Fi networks, and smart home gadgets.",
        profile_picture: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        is_verified: true,
        otp_code: null,
        otp_expires_at: null
    };

    const userJohn = {
        id: "john-doe-uuid",
        first_name: "John",
        last_name: "Doe",
        phone_number: "+1 (555) 123-4567",
        email_id: "test@gmail.com",
        password: bcrypt.hashSync("password123", 10),
        bio: "Experienced handyman and problem solver. Available for various tasks including furniture assembly, basic electrical work, and home organization.",
        profile_picture: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        is_verified: true,
        otp_code: null,
        otp_expires_at: null
    };

    db.users = [userSarah, userRobert, userEmily, userJohn];

    // Seed tasks
    db.tasks = [
        {
            id: "task-1",
            user_id: "sarah-johnson-uuid",
            title: "Help Moving Furniture",
            description: "Need help moving furniture from my apartment to a new house. Heavy lifting required. Will provide pizza and drinks!",
            location: "Downtown Seattle, WA",
            start_time: "2026-07-04T14:00",
            end_time: "2026-07-04T18:00",
            status: "active",
            category: "moving",
            picture: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80"
        },
        {
            id: "task-2",
            user_id: "robert-wilson-uuid",
            title: "Garden Cleanup",
            description: "Looking for someone to help clean up my backyard garden. Weeding, pruning, and general cleanup needed before summer.",
            location: "Bellevue, WA",
            start_time: "2026-07-06T09:00",
            end_time: "2026-07-06T13:00",
            status: "active",
            category: "gardening",
            picture: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=800&q=80"
        },
        {
            id: "task-3",
            user_id: "emily-chen-uuid",
            title: "Room Painting Project",
            description: "Need help painting two bedrooms. Paint and supplies provided. Looking for someone with painting experience.",
            location: "Redmond, WA",
            start_time: "2026-07-07T08:00",
            end_time: "2026-07-07T17:00",
            status: "active",
            category: "painting",
            picture: "https://images.unsplash.com/photo-1589939705384-5185137a7f0f?auto=format&fit=crop&w=800&q=80"
        },
        {
            id: "task-4",
            user_id: "john-doe-uuid",
            title: "Computer Setup Help",
            description: "Need help setting up my new office desktop and home network setup. Technical knowledge required.",
            location: "Your Location",
            start_time: "2026-07-06T15:00",
            end_time: "2026-07-06T18:00",
            status: "active",
            category: "tech",
            picture: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=800&q=80"
        },
        {
            id: "task-5",
            user_id: "john-doe-uuid",
            title: "Car Wash & Detail",
            description: "Looking for someone to wash and detail my car. All supplies will be provided.",
            location: "Your Location",
            start_time: "2026-07-09T10:00",
            end_time: "2026-07-09T12:00",
            status: "in-progress",
            category: "car-care",
            picture: "https://images.unsplash.com/photo-1601362840469-51e4d8d59085?auto=format&fit=crop&w=800&q=80"
        }
    ];

    // Seed requests
    db.requests = [
        {
            id: "request-1",
            task_id: "task-4",
            requester_id: "sarah-johnson-uuid",
            status: "pending",
            message: "Hi! I'd love to help with your computer setup! I have 5+ years of IT experience and can handle networking, software installation, and troubleshooting. Available tomorrow afternoon as requested.",
            created_at: new Date().toISOString()
        },
        {
            id: "request-2",
            task_id: "task-4",
            requester_id: "emily-chen-uuid",
            status: "pending",
            message: "I'd be happy to help setup! I'm a software engineer with experience in home networking and system configuration. I can bring my own tools if needed.",
            created_at: new Date().toISOString()
        },
        {
            id: "request-3",
            task_id: "task-1",
            requester_id: "john-doe-uuid",
            status: "pending",
            message: "I'd be happy to help with your move! I have experience with heavy lifting and can bring some moving equipment. Available Saturday afternoon as requested.",
            created_at: new Date().toISOString()
        }
    ];

    // Seed accepted tasks
    db.accepted_tasks = [
        {
            user_id: "sarah-johnson-uuid",
            task_id: "task-5",
            status: "in-progress"
        }
    ];

    // Seed notifications
    db.notifications = [
        {
            id: "notif-1",
            user_id: "john-doe-uuid",
            body: "Sarah Johnson has sent a request to help with your task 'Computer Setup Help'.",
            is_read: false,
            created_at: new Date().toISOString()
        },
        {
            id: "notif-2",
            user_id: "john-doe-uuid",
            body: "Emily Chen has sent a request to help with your task 'Computer Setup Help'.",
            is_read: false,
            created_at: new Date().toISOString()
        }
    ];

    writeDB(db);
    console.log("✅ Database seeded successfully!");
}

// JWT Token Authentication Middleware
function verifyToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
        return res.status(401).json({ success: false, message: 'Access Denied: No token provided.' });
    }

    const token = authHeader.split(' ')[1]; // Bearer <token>
    if (!token) {
        return res.status(401).json({ success: false, message: 'Access Denied: Token format is invalid.' });
    }

    try {
        const verified = jwt.verify(token, JWT_SECRET);
        req.userId = verified.id;
        next();
    } catch (err) {
        res.status(401).json({ success: false, message: 'Access Denied: Invalid or expired token.' });
    }
}

// =======================================================
//                    API AUTH ENDPOINTS
// =======================================================

// 1. REGISTER
app.post('/api/auth/register', async (req, res) => {
    const { first_name, last_name, email_id, phone_number, password } = req.body;
    
    if (!first_name || !last_name || !email_id || !password) {
        return res.status(400).json({ success: false, message: "Missing required fields." });
    }

    const db = readDB();
    const emailLower = email_id.toLowerCase();
    
    // Check if user already exists
    const existingUser = db.users.find(u => u.email_id.toLowerCase() === emailLower);
    if (existingUser) {
        if (existingUser.is_verified) {
            return res.status(400).json({ success: false, message: "Email is already registered." });
        }
        // If not verified, we overwrite or update their verification parameters
        existingUser.first_name = first_name;
        existingUser.last_name = last_name;
        existingUser.phone_number = phone_number || "";
        existingUser.password = bcrypt.hashSync(password, 10);
        
        // Generate new OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        existingUser.otp_code = otp;
        existingUser.otp_expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min expiry
        
        writeDB(db);
        
        const result = await sendOTPEmail(existingUser.email_id, `${first_name} ${last_name}`, otp);
        const response = { 
            success: true, 
            message: result.sent 
                ? `A new verification code has been sent to ${existingUser.email_id}. Check your inbox.`
                : `Verification code generated for ${existingUser.email_id}.`,
            userId: existingUser.id
        };
        if (!result.sent) response._fallback_otp = otp;
        return res.json(response);
    }

    // New user
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const newUser = {
        id: generateUUID(),
        first_name,
        last_name,
        phone_number: phone_number || "",
        email_id: emailLower,
        password: bcrypt.hashSync(password, 10),
        bio: "",
        profile_picture: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80",
        is_verified: false,
        otp_code: otp,
        otp_expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString()
    };

    db.users.push(newUser);
    writeDB(db);

    const result = await sendOTPEmail(newUser.email_id, `${first_name} ${last_name}`, otp);

    const response = { 
        success: true, 
        message: result.sent 
            ? `Verification code sent to ${emailLower}. Check your inbox and spam folder.`
            : `Verification code generated for ${emailLower}.`,
        userId: newUser.id
    };
    if (!result.sent) response._fallback_otp = otp;
    res.json(response);
});

// 2. VERIFY OTP AND ACTIVATE
app.post('/api/auth/verify-otp', (req, res) => {
    const { userId, code } = req.body;
    if (!userId || !code) {
        return res.status(400).json({ success: false, message: "Missing userId or code." });
    }

    const db = readDB();
    const user = db.users.find(u => u.id === userId);
    
    if (!user) {
        return res.status(404).json({ success: false, message: "User not found." });
    }

    if (user.is_verified) {
        return res.status(400).json({ success: false, message: "User is already verified." });
    }

    // Check expiry
    if (new Date() > new Date(user.otp_expires_at)) {
        return res.status(400).json({ success: false, message: "OTP has expired. Please request a new one." });
    }

    // Verify code
    if (user.otp_code !== code) {
        return res.status(400).json({ success: false, message: "Incorrect verification code." });
    }

    // Activate User
    user.is_verified = true;
    user.otp_code = null;
    user.otp_expires_at = null;
    
    writeDB(db);

    // Automatically sign token on successful verification
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '1h' });
    
    res.json({
        success: true,
        message: "Account verified and activated successfully!",
        token,
        user: {
            id: user.id,
            first_name: user.first_name,
            last_name: user.last_name,
            email_id: user.email_id,
            phone_number: user.phone_number,
            profile_picture: user.profile_picture,
            bio: user.bio
        }
    });
});

// 3. RESEND OTP
app.post('/api/auth/resend-otp', async (req, res) => {
    const { userId } = req.body;
    if (!userId) {
        return res.status(400).json({ success: false, message: "Missing userId." });
    }

    const db = readDB();
    const user = db.users.find(u => u.id === userId);
    if (!user) {
        return res.status(404).json({ success: false, message: "User not found." });
    }

    // Generate new OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otp_code = otp;
    user.otp_expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min expiry
    
    writeDB(db);

    const result = await sendOTPEmail(user.email_id, `${user.first_name} ${user.last_name}`, otp);

    const response = { 
        success: true, 
        message: result.sent 
            ? `A new verification code has been sent to ${user.email_id}.`
            : `New verification code generated.`
    };
    if (!result.sent) response._fallback_otp = otp;
    res.json(response);
});

// 4. LOGIN
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ success: false, message: "Missing email or password." });
    }

    const db = readDB();
    const user = db.users.find(u => u.email_id.toLowerCase() === email.toLowerCase());

    if (!user) {
        return res.status(400).json({ success: false, message: "Invalid email or password." });
    }

    // BCrypt check
    const isPassValid = bcrypt.compareSync(password, user.password);
    if (!isPassValid) {
        return res.status(400).json({ success: false, message: "Invalid email or password." });
    }

    // Check verification status
    if (!user.is_verified) {
        // Re-generate OTP on login attempt
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        user.otp_code = otp;
        user.otp_expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min expiry
        writeDB(db);
        
        const result = await sendOTPEmail(user.email_id, `${user.first_name} ${user.last_name}`, otp);

        const response = { 
            success: true, 
            needsVerification: true, 
            userId: user.id, 
            message: result.sent 
                ? `Your account is not verified. A code has been sent to ${user.email_id}.`
                : `Your account is not verified. Use the code shown below.`
        };
        if (!result.sent) response._fallback_otp = otp;
        return res.json(response);
    }

    // Sign JWT
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '1h' });

    res.json({
        success: true,
        needsVerification: false,
        token,
        user: {
            id: user.id,
            first_name: user.first_name,
            last_name: user.last_name,
            email_id: user.email_id,
            phone_number: user.phone_number,
            profile_picture: user.profile_picture,
            bio: user.bio
        }
    });
});

// 5. FORGOT PASSWORD — Send OTP to email
app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ success: false, message: 'Please provide your email address.' });
    }

    const db = readDB();
    const user = db.users.find(u => u.email_id.toLowerCase() === email.toLowerCase());

    // Always return success to prevent email enumeration
    if (!user || !user.is_verified) {
        return res.json({ success: true, message: 'If that email is registered, a reset code has been sent.' });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.reset_otp_code = otp;
    user.reset_otp_expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min
    writeDB(db);

    const html = `
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0;">
        <tr><td align="center">
          <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;box-shadow:0 4px 24px rgba(239,68,68,0.08);overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#ef4444,#dc2626);padding:32px 40px;text-align:center;">
                <h1 style="color:#ffffff;margin:0;font-size:28px;font-weight:800;">HireHelper</h1>
                <p style="color:rgba(255,255,255,0.85);margin:6px 0 0;font-size:13px;">Password Reset Request</p>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 40px;">
                <p style="color:#1e293b;font-size:16px;margin:0 0 8px;">Hello <strong>${user.first_name}</strong>,</p>
                <p style="color:#475569;font-size:14px;line-height:1.6;margin:0 0 28px;">
                  We received a request to reset your HireHelper password. Use the code below to proceed. If you didn't request this, you can safely ignore this email.
                </p>
                <div style="background:linear-gradient(135deg,#fef2f2,#fff5f5);border:2px solid #fca5a5;border-radius:12px;padding:24px;text-align:center;margin:0 0 24px;">
                  <p style="color:#dc2626;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin:0 0 10px;">Password Reset Code</p>
                  <div style="font-size:42px;font-weight:800;color:#dc2626;letter-spacing:10px;font-family:'Courier New',monospace;">${otp}</div>
                </div>
                <div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:8px;padding:12px 16px;margin:0 0 24px;">
                  <p style="color:#dc2626;font-size:13px;font-weight:600;margin:0;">⚠️ This code expires in <strong>5 minutes</strong>. Never share it with anyone.</p>
                </div>
                <p style="color:#94a3b8;font-size:12px;margin:0;">If you did not request a password reset, please ignore this email. Your password will remain unchanged.</p>
              </td>
            </tr>
            <tr>
              <td style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;text-align:center;">
                <p style="color:#94a3b8;font-size:12px;margin:0;">© 2026 HireHelper · On-Demand Task Assistance Platform</p>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </body>
    </html>
    `;

    let emailSent = false;
    if (transporter && smtpReady) {
        try {
            await transporter.sendMail({
                from: process.env.SMTP_FROM || `"HireHelper" <${process.env.SMTP_USER}>`,
                to: user.email_id,
                subject: '🔑 Reset Your HireHelper Password',
                html
            });
            console.log(`🔑 Password reset OTP sent to ${user.email_id}`);
            emailSent = true;
        } catch (err) {
            console.warn('⚠️  Reset email failed:', err.message);
            console.log(`📋 [FALLBACK] Reset OTP for ${user.email_id}: ${otp}`);
        }
    } else {
        console.log(`📋 [DEMO] Reset OTP for ${user.email_id}: ${otp}`);
    }

    const response = { 
        success: true, 
        message: emailSent 
            ? 'A reset code has been sent to your email.'
            : 'Reset code generated.'
    };
    if (!emailSent) response._fallback_otp = otp;
    res.json(response);
});

// 6. RESET PASSWORD — Verify OTP and update password
app.post('/api/auth/reset-password', async (req, res) => {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
        return res.status(400).json({ success: false, message: 'Missing required fields.' });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const db = readDB();
    const user = db.users.find(u => u.email_id.toLowerCase() === email.toLowerCase());

    if (!user) {
        return res.status(400).json({ success: false, message: 'Invalid request.' });
    }

    if (!user.reset_otp_code) {
        return res.status(400).json({ success: false, message: 'No reset request found. Please request a new code.' });
    }

    if (new Date() > new Date(user.reset_otp_expires_at)) {
        return res.status(400).json({ success: false, message: 'Reset code has expired. Please request a new one.' });
    }

    if (user.reset_otp_code !== code) {
        return res.status(400).json({ success: false, message: 'Incorrect reset code. Please try again.' });
    }

    // Update password and clear reset tokens
    user.password = bcrypt.hashSync(newPassword, 10);
    user.reset_otp_code = null;
    user.reset_otp_expires_at = null;
    writeDB(db);

    console.log(`✅ Password reset successful for ${user.email_id}`);
    res.json({ success: true, message: 'Password has been reset successfully! You can now log in.' });
});



// =======================================================
//                PROTECTED TASKS ROUTE ACTIONS
// =======================================================

// 1. GET FEED TASKS
app.get('/api/tasks/feed', verifyToken, (req, res) => {
    const db = readDB();
    const currentUserId = req.userId;

    // Filter active tasks not created by current user
    const feed = db.tasks.filter(t => t.user_id !== currentUserId && t.status === 'active');

    const result = feed.map(t => {
        const creator = db.users.find(u => u.id === t.user_id) || { first_name: "Unknown", last_name: "User", profile_picture: "" };
        return {
            ...t,
            creator: {
                name: `${creator.first_name} ${creator.last_name}`,
                profile_picture: creator.profile_picture
            }
        };
    });

    res.json({ success: true, tasks: result });
});

// 2. GET USER'S POSTED TASKS
app.get('/api/tasks/my', verifyToken, (req, res) => {
    const db = readDB();
    const currentUserId = req.userId;
    const myTasks = db.tasks.filter(t => t.user_id === currentUserId);
    res.json({ success: true, tasks: myTasks });
});

// 3. CREATE TASK
app.post('/api/tasks/create', verifyToken, (req, res) => {
    const { title, description, location, start_time, end_time, category, picture } = req.body;
    if (!title || !description || !location || !start_time || !category) {
        return res.status(400).json({ success: false, message: "Missing required fields." });
    }

    const db = readDB();
    const newTask = {
        id: generateUUID(),
        user_id: req.userId,
        title,
        description,
        location,
        start_time,
        end_time: end_time || null,
        status: "active",
        category,
        picture: picture || "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80"
    };

    db.tasks.unshift(newTask);
    writeDB(db);
    res.json({ success: true, task: newTask });
});

// =======================================================
//              PROTECTED REQUESTS ROUTE ACTIONS
// =======================================================

// 1. GET INCOMING REQUESTS FOR OWNED TASKS
app.get('/api/requests/incoming', verifyToken, (req, res) => {
    const db = readDB();
    const currentUserId = req.userId;

    const myTaskIds = db.tasks.filter(t => t.user_id === currentUserId).map(t => t.id);
    const incoming = db.requests.filter(r => myTaskIds.includes(r.task_id));

    const result = incoming.map(r => {
        const requester = db.users.find(u => u.id === r.requester_id) || {};
        const task = db.tasks.find(t => t.id === r.task_id) || {};
        return {
            ...r,
            requester: {
                name: `${requester.first_name} ${requester.last_name}`,
                profile_picture: requester.profile_picture,
                phone_number: requester.phone_number
            },
            task: {
                title: task.title,
                category: task.category,
                location: task.location,
                start_time: task.start_time
            }
        };
    });

    res.json({ success: true, requests: result });
});

// 2. GET SENT REQUESTS
app.get('/api/requests/sent', verifyToken, (req, res) => {
    const db = readDB();
    const sent = db.requests.filter(r => r.requester_id === req.userId);

    const result = sent.map(r => {
        const task = db.tasks.find(t => t.id === r.task_id) || {};
        const creator = db.users.find(u => u.id === task.user_id) || {};
        return {
            ...r,
            task: {
                title: task.title,
                category: task.category,
                location: task.location,
                start_time: task.start_time,
                picture: task.picture,
                creator_name: `${creator.first_name} ${creator.last_name}`
            }
        };
    });

    res.json({ success: true, requests: result });
});

// 3. SEND REQUEST TO HELP
app.post('/api/requests/send', verifyToken, (req, res) => {
    const { task_id, message } = req.body;
    if (!task_id || !message) {
        return res.status(400).json({ success: false, message: "Missing task_id or message." });
    }

    const db = readDB();
    const existing = db.requests.find(r => r.task_id === task_id && r.requester_id === req.userId);
    if (existing) {
        return res.status(400).json({ success: false, message: "You have already requested to help with this task." });
    }

    const newRequest = {
        id: generateUUID(),
        task_id,
        requester_id: req.userId,
        status: "pending",
        message,
        created_at: new Date().toISOString()
    };

    db.requests.push(newRequest);

    // Add notification
    const task = db.tasks.find(t => t.id === task_id);
    if (task) {
        const requester = db.users.find(u => u.id === req.userId);
        const name = requester ? `${requester.first_name} ${requester.last_name}` : "Someone";
        
        db.notifications.unshift({
            id: generateUUID(),
            user_id: task.user_id,
            body: `${name} has requested to help with your task: "${task.title}".`,
            is_read: false,
            created_at: new Date().toISOString()
        });
    }

    writeDB(db);
    res.json({ success: true, request: newRequest });
});

// 4. ACCEPT / DECLINE HELP REQUEST
app.post('/api/requests/status', verifyToken, (req, res) => {
    const { request_id, status } = req.body; // status: 'accepted' | 'rejected'
    if (!request_id || !status) {
        return res.status(400).json({ success: false, message: "Missing parameters." });
    }

    const db = readDB();
    const rIndex = db.requests.findIndex(r => r.id === request_id);
    if (rIndex === -1) {
        return res.status(404).json({ success: false, message: "Request not found." });
    }

    const request = db.requests[rIndex];
    request.status = status;

    const task = db.tasks.find(t => t.id === request.task_id);
    if (!task) {
        return res.status(404).json({ success: false, message: "Task not found." });
    }

    // Access control: only task creator can accept/decline requests
    if (task.user_id !== req.userId) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not own this task." });
    }

    const taskTitle = task.title;

    if (status === 'accepted') {
        task.status = 'in-progress';
        
        // Link in AcceptedTasks
        db.accepted_tasks.push({
            user_id: request.requester_id,
            task_id: request.task_id,
            status: "accepted"
        });

        // Reject other pending requests for the same task
        db.requests.forEach(r => {
            if (r.task_id === request.task_id && r.id !== request_id && r.status === 'pending') {
                r.status = 'rejected';
                db.notifications.unshift({
                    id: generateUUID(),
                    user_id: r.requester_id,
                    body: `Your request to help with "${taskTitle}" was declined because another helper was selected.`,
                    is_read: false,
                    created_at: new Date().toISOString()
                });
            }
        });

        // Notify helper
        db.notifications.unshift({
            id: generateUUID(),
            user_id: request.requester_id,
            body: `Congratulations! Your request to help with "${taskTitle}" has been ACCEPTED by the owner.`,
            is_read: false,
            created_at: new Date().toISOString()
        });
    } else {
        // Notify helper of declination
        db.notifications.unshift({
            id: generateUUID(),
            user_id: request.requester_id,
            body: `Your request to help with "${taskTitle}" was declined.`,
            is_read: false,
            created_at: new Date().toISOString()
        });
    }

    writeDB(db);
    res.json({ success: true });
});

// =======================================================
//            PROTECTED NOTIFICATIONS ENDPOINTS
// =======================================================
app.get('/api/notifications', verifyToken, (req, res) => {
    const db = readDB();
    const myNotifs = db.notifications.filter(n => n.user_id === req.userId);
    res.json({ success: true, notifications: myNotifs });
});

app.post('/api/notifications/read', verifyToken, (req, res) => {
    const db = readDB();
    db.notifications.forEach(n => {
        if (n.user_id === req.userId) {
            n.is_read = true;
        }
    });
    writeDB(db);
    res.json({ success: true });
});

// =======================================================
//               PROTECTED PROFILE SETTINGS
// =======================================================

// UPDATE PERSONAL INFO & PROFILE PIC
app.post('/api/profile/update', verifyToken, (req, res) => {
    const { first_name, last_name, email_id, phone_number, bio, profile_picture } = req.body;
    const db = readDB();
    const index = db.users.findIndex(u => u.id === req.userId);

    if (index === -1) {
        return res.status(404).json({ success: false, message: "User not found." });
    }

    // Check unique email if changing
    if (email_id && email_id.toLowerCase() !== db.users[index].email_id.toLowerCase()) {
        if (db.users.some(u => u.email_id.toLowerCase() === email_id.toLowerCase() && u.id !== req.userId)) {
            return res.status(400).json({ success: false, message: "Email is already taken by another user." });
        }
        db.users[index].email_id = email_id.toLowerCase();
    }

    if (first_name) db.users[index].first_name = first_name;
    if (last_name) db.users[index].last_name = last_name;
    if (phone_number !== undefined) db.users[index].phone_number = phone_number;
    if (bio !== undefined) db.users[index].bio = bio;
    if (profile_picture) db.users[index].profile_picture = profile_picture;

    writeDB(db);

    const user = db.users[index];
    res.json({
        success: true,
        user: {
            id: user.id,
            first_name: user.first_name,
            last_name: user.last_name,
            email_id: user.email_id,
            phone_number: user.phone_number,
            profile_picture: user.profile_picture,
            bio: user.bio
        }
    });
});

// UPDATE PASSWORD
app.post('/api/profile/password', verifyToken, (req, res) => {
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
        return res.status(400).json({ success: false, message: "Missing password parameters." });
    }

    const db = readDB();
    const index = db.users.findIndex(u => u.id === req.userId);

    if (index === -1) {
        return res.status(404).json({ success: false, message: "User not found." });
    }

    // Compare
    const isPassValid = bcrypt.compareSync(oldPassword, db.users[index].password);
    if (!isPassValid) {
        return res.status(400).json({ success: false, message: "Incorrect current password." });
    }

    db.users[index].password = bcrypt.hashSync(newPassword, 10);
    writeDB(db);

    res.json({ success: true, message: "Password updated successfully!" });
});

// Server Initialization
app.listen(PORT, async () => {
    console.log(`🚀 HireHelper Secure Backend server active on http://localhost:${PORT}`);
    seedDatabase();
    await initMailer();
});
