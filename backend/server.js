/* =========================================================
   PORTFOLIO BACKEND  (one file)

   Public:   reviews (read + submit), contact form (saved copy), resume list + files
   Private:  /api/admin/*  (login, messages, reviews, resumes)

   Admin sections (Messages, Reviews, Resumes) are each locked behind an e-mailed
   one-time code. Extra setup for that (nothing works without it):
     npm i nodemailer
     SMTP_USER   = the Gmail address that SENDS the codes
     SMTP_PASS   = a Gmail "App password" (Google Account > Security > 2-Step Verification > App passwords)
     OTP_EMAIL_TO = the address that RECEIVES the codes (optional, defaults to SMTP_USER)
     LOGIN_ALERT = 0   (optional) turns off the "new login" e-mail

   First time setup for the admin page:
     1. In this folder run:   node server.js hash-password
        (it asks for a NEW admin password and prints two lines)
     2. Put those two lines in backend/.env AND in the Vercel
        environment variables, then redeploy.
   ========================================================= */

require("dotenv").config({
    path: require("path").join(__dirname, ".env")
});

const crypto = require("crypto");
const HASH_MODE = process.argv[2] === "hash-password";

if (!HASH_MODE) {
    console.log("MONGO_URI loaded:", !!process.env.MONGO_URI);
}


// ===============================
// ONE-TIME TOOL:  node server.js hash-password
// ===============================

if (HASH_MODE) {

    const readline = require("readline");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    let muted = false;
    rl._writeToOutput = function (text) {
        rl.output.write(muted ? "" : text);
    };

    rl.question("New admin password (at least 12 characters): ", password => {
        muted = false;
        console.log("");
        rl.close();

        if (password.length < 12) {
            console.log("Too short. Use a long password or a passphrase (12+ characters).");
            process.exit(1);
        }

        const salt = crypto.randomBytes(16);
        const hash = crypto.scryptSync(password, salt, 64);

        console.log("Add these two lines to backend/.env and to Vercel > Settings > Environment Variables:\n");
        console.log("ADMIN_PASSWORD_HASH=scrypt:" + salt.toString("hex") + ":" + hash.toString("hex"));
        console.log("ADMIN_TOKEN_SECRET=" + crypto.randomBytes(32).toString("hex"));
        console.log("\nNever share these lines and never commit them to git.");
        process.exit(0);
    });

    muted = true;
}


const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const Review = require("./models/Review");


// ===============================
// MODELS THAT LIVE IN THIS FILE
// ===============================

// A message sent through the contact form (EmailJS still mails it too)
const Message = mongoose.models.Message || mongoose.model(
    "Message",
    new mongoose.Schema(
        {
            name: { type: String, required: true, trim: true, maxlength: 80 },
            email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
            message: { type: String, required: true, trim: true, maxlength: 3000 },
            read: { type: Boolean, default: false },

            // hashed visitor address, only used to stop one person flooding the form
            ipHash: { type: String, select: false }
        },
        { timestamps: true }
    )
);

// A resume PDF uploaded from the admin page.
// The file itself lives in MongoDB (Vercel's disk is read-only), so it survives redeploys.
const Resume = mongoose.models.Resume || mongoose.model(
    "Resume",
    new mongoose.Schema(
        {
            label: { type: String, required: true, trim: true, maxlength: 80 },     // shown in the Resume dropdown
            filename: { type: String, required: true, trim: true, maxlength: 150 }, // original file name
            contentType: { type: String, default: "application/pdf" },
            size: { type: Number, required: true },                                 // bytes
            visible: { type: Boolean, default: true },                              // listed on the public site?
            order: { type: Number, default: 0 },                                    // position in the dropdown

            // select:false keeps the heavy file out of every normal query
            data: { type: Buffer, required: true, select: false }
        },
        { timestamps: true }
    )
);

// Logged-out admin tokens. A token that was signed out can never be used again,
// even if someone copied it. Records delete themselves when the token would have expired anyway.
const RevokedToken = mongoose.models.RevokedToken || mongoose.model(
    "RevokedToken",
    new mongoose.Schema({
        n: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true, index: { expires: 0 } }
    })
);

// One pending e-mail code per login and section. Deletes itself when it expires.
const Otp = mongoose.models.Otp || mongoose.model(
    "Otp",
    new mongoose.Schema({
        n: { type: String, required: true },           // the admin login this code belongs to
        section: { type: String, required: true },
        codeHash: { type: String, required: true },    // the code itself is never stored
        attempts: { type: Number, default: 0 },
        sentAt: { type: Date, default: Date.now },
        expiresAt: { type: Date, required: true, index: { expires: 0 } }
    }).index({ n: 1, section: 1 }, { unique: true })
);

// One row per code e-mail sent, only to cap how many can be sent per hour
const OtpLog = mongoose.models.OtpLog || mongoose.model(
    "OtpLog",
    new mongoose.Schema({
        n: { type: String, required: true, index: true },
        createdAt: { type: Date, default: Date.now, expires: 3600 }
    })
);

// Failed admin logins (to lock the login after too many wrong passwords).
// Records delete themselves after 24 hours.
const AdminAttempt = mongoose.models.AdminAttempt || mongoose.model(
    "AdminAttempt",
    new mongoose.Schema({
        key: { type: String, required: true, unique: true },
        count: { type: Number, default: 0 },
        lockedUntil: { type: Date },
        updatedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 }
    })
);


// ===============================
// ADMIN SECURITY HELPERS
// ===============================

const ADMIN_HASH = process.env.ADMIN_PASSWORD_HASH || "";
const TOKEN_SECRET = process.env.ADMIN_TOKEN_SECRET || "";

const TOKEN_TTL_MS = 30 * 60 * 1000;   // a login lasts 30 minutes
const LOCK_MS = 15 * 60 * 1000;        // lock time after too many failures
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_GLOBAL = 25;           // across all visitors together

// The admin stays switched OFF until both secrets exist (it never falls back to a default password)
const adminEnabled = () =>
    ADMIN_HASH.startsWith("scrypt:") && TOKEN_SECRET.length >= 32;

const sha256 = value =>
    crypto.createHash("sha256").update(String(value)).digest("hex");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// stored format: scrypt:<saltHex>:<hashHex>
function verifyPassword(password, stored) {
    try {
        const parts = String(stored || "").split(":");
        if (parts.length !== 3 || parts[0] !== "scrypt") return false;

        const salt = Buffer.from(parts[1], "hex");
        const expected = Buffer.from(parts[2], "hex");
        if (!salt.length || !expected.length) return false;

        const actual = crypto.scryptSync(String(password), salt, expected.length);
        return crypto.timingSafeEqual(actual, expected);
    } catch (err) {
        return false;
    }
}

// scrypt on a worker thread: the server keeps answering other requests while it runs
const scryptAsync = (password, salt, length) => new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, length, (err, key) => err ? reject(err) : resolve(key));
});

async function verifyPasswordAsync(password, stored) {
    try {
        const parts = String(stored || "").split(":");
        if (parts.length !== 3 || parts[0] !== "scrypt") return false;

        const salt = Buffer.from(parts[1], "hex");
        const expected = Buffer.from(parts[2], "hex");
        if (!salt.length || !expected.length) return false;

        const actual = await scryptAsync(String(password), salt, expected.length);
        return crypto.timingSafeEqual(actual, expected);
    } catch (err) {
        return false;
    }
}

// Work the visitor should not wait for (login alert e-mail, clean-up writes).
// With "npm i @vercel/functions" Vercel keeps the function alive until it finishes.
let waitUntilFn = null;
try { waitUntilFn = require("@vercel/functions").waitUntil; } catch (err) { /* optional */ }

function background(promise) {
    const safe = Promise.resolve(promise).catch(err => console.error("BACKGROUND TASK ERROR:", err));
    if (waitUntilFn) { try { waitUntilFn(safe); } catch (err) { /* ignore */ } }
    return safe;
}

const tokenSignature = payload =>
    crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");

function signToken() {
    const payload = Buffer.from(JSON.stringify({
        exp: Date.now() + TOKEN_TTL_MS,
        n: crypto.randomBytes(8).toString("hex")
    })).toString("base64url");

    return payload + "." + tokenSignature(payload);
}

function verifyToken(token) {
    try {
        if (typeof token !== "string" || token.length > 500) return false;

        const [payload, sig, extra] = token.split(".");
        if (!payload || !sig || extra !== undefined) return false;

        const a = Buffer.from(sig);
        const b = Buffer.from(tokenSignature(payload));
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        return typeof data.exp === "number" && data.exp > Date.now();
    } catch (err) {
        return false;
    }
}

// milliseconds left on the lock (0 = not locked)
async function lockRemaining(keys) {
    const locked = await AdminAttempt.find({
        key: { $in: keys },
        lockedUntil: { $gt: new Date() }
    });

    if (!locked.length) return 0;
    return Math.max(...locked.map(d => d.lockedUntil.getTime())) - Date.now();
}

async function recordFailure(key, limit) {
    const doc = await AdminAttempt.findOneAndUpdate(
        { key },
        { $inc: { count: 1 }, $set: { updatedAt: new Date() } },
        { upsert: true, new: true }
    );

    if (doc.count >= limit) {
        doc.lockedUntil = new Date(Date.now() + LOCK_MS);
        doc.count = 0;
        await doc.save();
    }
}

async function clearFailures(key) {
    await AdminAttempt.updateOne(
        { key },
        { $set: { count: 0 }, $unset: { lockedUntil: 1 } }
    );
}

// the signed content of a token (only read AFTER verifyToken has accepted the signature)
function tokenData(token) {
    try {
        return JSON.parse(Buffer.from(String(token).split(".")[0], "base64url").toString("utf8"));
    } catch (err) {
        return null;
    }
}

const bearer = req => {
    const header = req.headers.authorization || "";
    return header.startsWith("Bearer ") ? header.slice(7) : "";
};

const SECTION_PATH = /^\/(messages|reviews|resumes)(\/|$)/;

const lockedReply = () => ({ status: 403, body: { success: false, code: "locked", message: "Verification required" } });

// Login token + (for a section) its unlock token, checked with ONE database query.
// Signatures and expiry are checked first, without touching the database.
async function authorize(req, section) {

    if (!adminEnabled()) {
        return { status: 503, body: { success: false, message: "Admin is not configured" } };
    }

    const token = bearer(req);

    if (!verifyToken(token)) {
        return { status: 401, body: { success: false, message: "Unauthorized" } };
    }

    const loginN = tokenData(token).n;
    let unlock = null;

    if (section) {
        unlock = readUnlockToken(String(req.headers["x-unlock"] || ""), section, loginN);
        if (!unlock) return lockedReply();
    }

    try {
        await connectDB();

        const ids = unlock ? [loginN, unlock.n] : [loginN];
        const hit = await RevokedToken.find({ n: { $in: ids } }).select("n").lean();

        if (hit.some(d => d.n === loginN)) {
            return { status: 401, body: { success: false, message: "Unauthorized" } };
        }

        if (unlock && hit.some(d => d.n === unlock.n)) return lockedReply();

    } catch (err) {
        // a database hiccup must not look like "wrong login" (that would sign the admin out)
        console.error("AUTH CHECK ERROR:", err);
        return { status: 503, body: { success: false, message: "Server is busy. Please try again." } };
    }

    return { ok: true };
}

async function requireAdmin(req, res, next) {

    const m = SECTION_PATH.exec(req.path);
    const result = await authorize(req, m ? m[1] : null);

    if (!result.ok) return res.status(result.status).json(result.body);

    next();
}

const validId = id => typeof id === "string" && mongoose.isValidObjectId(id);


// ===============================
// SECTION LOCKS + E-MAILED CODES
//
// Logging in with the password is step 1. Each section then needs its own code
// (sent by e-mail) before the server returns or changes anything in it.
// A section "unlock" token lasts 10 minutes, is tied to ONE login and ONE section,
// and is signed with a different label than login tokens, so it can never pass as a login.
// ===============================

const SECTIONS = {
    messages: "Messages",
    reviews: "Reviews",
    resumes: "Resumes"
};

const INTENTS = {
    messages: {
        open: "Open and read messages",
        read: "Mark a message as read / unread",
        delete: "Delete a message",
        bulk: "Run a bulk action on messages"
    },
    reviews: {
        open: "Open and read reviews",
        publish: "Publish a review on the website",
        unpublish: "Remove a review from the website",
        verify: "Change a review's verified status",
        edit: "Edit a review",
        delete: "Delete a review",
        bulk: "Run a bulk action on reviews"
    },
    resumes: {
        open: "Open the resume files",
        upload: "Upload a resume",
        rename: "Rename a resume",
        visibility: "Show or hide a resume on the website",
        reorder: "Change the order of resumes",
        download: "Download a resume",
        delete: "Delete a resume"
    }
};

const OTP_TTL_MS = 5 * 60 * 1000;          // a code is valid for 5 minutes
const OTP_COOLDOWN_MS = 30 * 1000;         // wait before asking for another
const OTP_MAX_TRIES = 5;                   // wrong guesses allowed per code
const OTP_MAX_PER_LOGIN_HOUR = 8;
const OTP_MAX_GLOBAL_HOUR = 20;
const UNLOCK_TTL_MS = 10 * 60 * 1000;      // a section stays open for 10 minutes

const escHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

// signed unlock token (different HMAC label from login tokens)
const unlockSignature = payload =>
    crypto.createHmac("sha256", TOKEN_SECRET).update("unlock." + payload).digest("base64url");

function signUnlockToken(section, loginN) {
    const payload = Buffer.from(JSON.stringify({
        exp: Date.now() + UNLOCK_TTL_MS,
        n: crypto.randomBytes(8).toString("hex"),
        sec: section,
        l: loginN
    })).toString("base64url");

    return payload + "." + unlockSignature(payload);
}

function readUnlockToken(token, section, loginN) {
    try {
        if (typeof token !== "string" || token.length > 600 || !loginN) return null;

        const [payload, sig, extra] = token.split(".");
        if (!payload || !sig || extra !== undefined) return null;

        const a = Buffer.from(sig);
        const b = Buffer.from(unlockSignature(payload));
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));

        if (data.sec !== section || data.l !== loginN) return null;
        if (typeof data.exp !== "number" || data.exp <= Date.now()) return null;
        if (typeof data.n !== "string") return null;

        return data;
    } catch (err) {
        return null;
    }
}

// ---------- who is asking (shown in the e-mails) ----------

function describeDevice(ua) {
    ua = String(ua || "");

    let browser = "Unknown browser";
    if (/Edg\//.test(ua)) browser = "Edge";
    else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
    else if (/Firefox\//.test(ua)) browser = "Firefox";
    else if (/Chrome\/|CriOS\//.test(ua)) browser = "Chrome";
    else if (/Safari\//.test(ua)) browser = "Safari";
    else if (/curl|python|node|axios|postman/i.test(ua)) browser = "Script / API client";

    let os = "Unknown OS";
    if (/Windows/.test(ua)) os = "Windows";
    else if (/Android/.test(ua)) os = "Android";
    else if (/iPhone|iPad|iPod/.test(ua)) os = "iOS";
    else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS";
    else if (/CrOS/.test(ua)) os = "ChromeOS";
    else if (/Linux/.test(ua)) os = "Linux";

    let kind = "Desktop";
    if (/iPad|Tablet/.test(ua)) kind = "Tablet";
    else if (/Mobi|Android|iPhone/.test(ua)) kind = "Mobile";

    return browser + " on " + os + " (" + kind + ")";
}

function describeWhere(req) {
    const safe = v => { try { return decodeURIComponent(String(v || "")); } catch (e) { return ""; } };

    const city = safe(req.headers["x-vercel-ip-city"]);
    const region = safe(req.headers["x-vercel-ip-country-region"]);
    const code = String(req.headers["x-vercel-ip-country"] || "").toUpperCase();

    let country = code;
    try { if (code) country = new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code; } catch (e) { /* keep the code */ }

    const parts = [city, region, country].filter(Boolean);
    return parts.length ? parts.join(", ") : "Unknown (location not available)";
}

const nowIST = () =>
    new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }) + " IST";

function whoIsAsking(req) {
    return {
        device: describeDevice(req.headers["user-agent"]),
        location: describeWhere(req),
        ip: String(req.ip || "unknown"),
        time: nowIST()
    };
}

// ---------- e-mail ----------

let mailer = null;

function getMailer() {
    if (mailer) return mailer;

    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!user || !pass) return null;

    let nodemailer;
    try {
        nodemailer = require("nodemailer");
    } catch (err) {
        console.error("nodemailer is not installed. Run: npm i nodemailer");
        return null;
    }

    mailer = nodemailer.createTransport({
        service: "gmail",
        auth: { user, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
    });
    return mailer;
}

const mailTo = () => process.env.OTP_EMAIL_TO || process.env.SMTP_USER || "";
const mailReady = () => !!(getMailer() && mailTo());

function maskEmail(address) {
    const [name, domain] = String(address).split("@");
    if (!name || !domain) return "your e-mail";
    return name.charAt(0) + "•••" + (name.length > 1 ? name.charAt(name.length - 1) : "") + "@" + domain;
}

function mailShell(title, bodyHtml) {
    return '<div style="background:#f4f6fb;padding:24px 12px;font-family:Segoe UI,Roboto,Arial,sans-serif">' +
        '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dce0ea;border-radius:14px;overflow:hidden">' +
        '<div style="background:#0f172a;color:#ffffff;padding:16px 22px;font-size:15px;font-weight:600">' + escHtml(title) + '</div>' +
        '<div style="padding:22px;color:#1f2937;font-size:14px;line-height:1.55">' + bodyHtml + '</div></div></div>';
}

function infoTable(rows) {
    return '<table style="width:100%;border-collapse:collapse;margin:14px 0">' + rows.map(r =>
        '<tr><td style="padding:7px 0;color:#6b7280;width:36%;vertical-align:top">' + escHtml(r[0]) +
        '</td><td style="padding:7px 0;color:#111827;font-weight:600">' + escHtml(r[1]) + '</td></tr>'
    ).join("") + '</table>';
}

async function sendOtpMail({ code, section, intentText, label, who }) {
    const subject = "Admin verification · " + SECTIONS[section] + " · " + intentText;

    const html = mailShell("Portfolio admin · verification code",
        '<p>Someone is asking to unlock the <b>' + escHtml(SECTIONS[section]) + '</b> section of your admin page.</p>' +
        '<div style="margin:16px 0;padding:14px;text-align:center;background:#eef2ff;border-radius:10px;' +
        'font-size:32px;letter-spacing:10px;font-weight:700;color:#1e3a8a">' + escHtml(code) + '</div>' +
        '<p style="margin:0;color:#6b7280">Valid for 5 minutes. It unlocks this section for 10 minutes.</p>' +
        infoTable([
            ["Section", SECTIONS[section]],
            ["Action requested", intentText + (label ? " (" + label + ")" : "")],
            ["Device", who.device],
            ["Location", who.location + " (approximate, from IP)"],
            ["IP address", who.ip],
            ["Time", who.time]
        ]) +
        '<p style="padding:12px;background:#fef2f2;border-radius:8px;color:#991b1b;margin:0">' +
        '<b>Not you?</b> Do not use or share this code. Someone may know your admin password: change it now ' +
        '(<code>node server.js hash-password</code>, then update the Vercel environment variables).</p>');

    const text = "Admin verification code: " + code + "\n\n" +
        "Section: " + SECTIONS[section] + "\n" +
        "Action: " + intentText + (label ? " (" + label + ")" : "") + "\n" +
        "Device: " + who.device + "\n" +
        "Location: " + who.location + " (approximate)\n" +
        "IP: " + who.ip + "\n" +
        "Time: " + who.time + "\n\n" +
        "Valid for 5 minutes. If this was not you, do not share the code and change your admin password.";

    await getMailer().sendMail({
        from: '"Portfolio Admin" <' + process.env.SMTP_USER + '>',
        to: mailTo(),
        subject,
        text,
        html
    });
}

async function sendLoginAlert(who) {
    if (process.env.LOGIN_ALERT === "0" || !mailReady()) return;

    const html = mailShell("Portfolio admin · new login",
        '<p>The admin password was just used to sign in.</p>' +
        infoTable([
            ["Device", who.device],
            ["Location", who.location + " (approximate, from IP)"],
            ["IP address", who.ip],
            ["Time", who.time]
        ]) +
        '<p style="margin:0;color:#6b7280">Every section still needs its own e-mailed code. ' +
        'If this was not you, change the admin password now.</p>');

    // never let a slow mail server hold up the login for long
    await Promise.race([
        getMailer().sendMail({
            from: '"Portfolio Admin" <' + process.env.SMTP_USER + '>',
            to: mailTo(),
            subject: "Admin login · " + who.device + " · " + who.location,
            html
        }),
        sleep(5000)
    ]);
}


// ===============================
// APP + MIDDLEWARE
// ===============================

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

// CORS: only my own site (and local testing) may call this API
app.use(cors({
    origin: [
        "https://satyamtiwari23.github.io",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:5501",
        "http://localhost:5501"
    ],
    methods: ["GET", "POST", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Unlock"]
}));

app.use((req, res, next) => {
    res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
    });
    next();
});

// Resume PDFs are sent as base64 JSON. Vercel allows about 4.5 MB per request,
// so uploads are capped at 3 MB of real file (about 4 MB once base64-encoded).
const MAX_RESUME_BYTES = 3 * 1000 * 1000;
const MAX_RESUMES = 12;

const jsonSmall = express.json({ limit: "20kb" });
const jsonLarge = express.json({ limit: "4200kb" });
const textTiny = express.text({ type: "*/*", limit: "1kb" });

app.use(async (req, res, next) => {

    // the browser sends the sign-out as a tiny plain-text POST (the only kind that survives a closing page)
    if (req.method === "POST" && req.path === "/api/admin/logout") {
        return textTiny(req, res, next);
    }

    if (req.method === "POST" && req.path === "/api/admin/resumes") {

        // only a logged-in admin with the Resumes section unlocked may make the server read a large body
        const result = await authorize(req, "resumes");

        if (!result.ok) return res.status(result.status).json(result.body);

        return jsonLarge(req, res, next);
    }

    jsonSmall(req, res, next);
});


// ===============================
// MONGODB CONNECTION
// ===============================

let cached = global.mongoConnection;

if (!cached) {
    cached = global.mongoConnection = {
        conn: null,
        promise: null
    };
}

async function connectDB() {

    // Already connected
    if (
        cached.conn &&
        mongoose.connection.readyState === 1
    ) {
        return cached.conn;
    }

    // Connection is already being established
    if (!cached.promise) {

        cached.promise = mongoose.connect(
            process.env.MONGO_URI,
            {
                serverSelectionTimeoutMS: 5000,
                maxPoolSize: 10
            }
        );
    }

    try {

        cached.conn = await cached.promise;

        console.log("MongoDB Connected");

        return cached.conn;

    } catch (error) {

        cached.promise = null;

        console.error(
            "MongoDB Connection Error:",
            error
        );

        throw error;
    }
}


// ===============================
// HOME + HEALTH
// ===============================

app.get("/", (req, res) => {

    res.json({
        status: "Online",
        message: "Portfolio Backend is Running 🚀",
        endpoints: {
            reviews: "/api/reviews",
            resumes: "/api/resumes"
        }
    });

});

app.get("/health", async (req, res) => {

    try {

        await connectDB();

        res.status(200).json({
            status: "ok",
            database: "connected"
        });

    } catch (error) {

        console.error("Health Check Error:", error);

        res.status(500).json({
            status: "error",
            database: "disconnected"
        });

    }

});


// ===============================
// PUBLIC: SUBMIT REVIEW
// ===============================

app.post("/api/reviews", async (req, res) => {

    console.log("POST REVIEW HIT");

    try {

        await connectDB();

        const {
            name,
            email,
            country,
            service,
            review: reviewText,
            rating,
            recommend
        } = req.body;

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (typeof email !== "string" || !emailRegex.test(email)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Email"
            });
        }

        const ratingNum = Number(rating);

        if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
            return res.status(400).json({
                success: false,
                message: "Invalid rating"
            });
        }

        const cleanName = String(name ?? "").trim().slice(0, 80);
        const cleanText = String(reviewText ?? "").trim().slice(0, 1000);

        if (!cleanName || !cleanText) {
            return res.status(400).json({
                success: false,
                message: "Name and review are required"
            });
        }

        // flood guard: at most 3 reviews per email per hour, and 60 per hour in total
        const lastHour = new Date(Date.now() - 60 * 60 * 1000);
        const cleanEmail = String(email).trim().toLowerCase();

        const [sameEmail, everyone] = await Promise.all([
            Review.countDocuments({ email: cleanEmail, createdAt: { $gt: lastHour } }),
            Review.countDocuments({ createdAt: { $gt: lastHour } })
        ]);

        if (sameEmail >= 3 || everyone >= 60) {
            return res.status(429).json({
                success: false,
                message: "Too many reviews right now. Please try again later."
            });
        }

        const review = new Review({

            name: cleanName,
            email: String(email).trim().toLowerCase(),
            country: String(country ?? "").slice(0, 60),
            service: String(service ?? "").slice(0, 80),
            review: cleanText,
            rating: ratingNum,
            recommend: String(recommend ?? "").slice(0, 20),

            // New reviews are NOT automatically verified or approved
            verifiedClient: false,
            approved: false

        });

        await review.save();

        res.status(201).json({
            success: true,
            message: "Review submitted and is pending verification."
        });

    } catch (err) {

        console.error("POST REVIEW ERROR:", err);

        res.status(500).json({
            success: false,
            message: "Failed to save review"
        });

    }

});


// ===============================
// PUBLIC: GET PUBLISHED REVIEWS
// ===============================

app.get("/api/reviews", async (req, res) => {

    try {

        await connectDB();

        const reviews = await Review.find({
            verifiedClient: true,
            approved: true
        })
            // Only the fields the website needs. The visitor's EMAIL stays private.
            .select("name country service review rating verifiedClient createdAt")
            .sort({ createdAt: -1 });

        res.set("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=300");
        res.status(200).json(reviews);

    } catch (err) {

        console.error("GET REVIEWS ERROR:", err);

        res.status(500).json({
            success: false,
            message: "Failed to load reviews"
        });

    }

});


// ===============================
// PUBLIC: CONTACT FORM (saved copy for the admin page)
// ===============================

app.post("/api/contact", async (req, res) => {

    try {

        await connectDB();

        const { name, email, message } = req.body || {};

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        const cleanName = String(name ?? "").trim().slice(0, 80);
        const cleanEmail = String(email ?? "").trim().toLowerCase().slice(0, 120);
        const cleanMessage = String(message ?? "").trim().slice(0, 3000);

        if (!cleanName || !cleanMessage || !emailRegex.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: "Name, a valid email and a message are required"
            });
        }

        // at most 5 messages per hour from one visitor
        const ipHash = sha256(req.ip + ":" + (TOKEN_SECRET || "contact"));
        const lastHour = new Date(Date.now() - 60 * 60 * 1000);

        const recent = await Message.countDocuments({
            ipHash,
            createdAt: { $gt: lastHour }
        });

        if (recent >= 5) {
            return res.status(429).json({
                success: false,
                message: "Too many messages. Please try again later."
            });
        }

        await Message.create({
            name: cleanName,
            email: cleanEmail,
            message: cleanMessage,
            ipHash
        });

        res.status(201).json({ success: true });

    } catch (err) {

        console.error("CONTACT ERROR:", err);

        res.status(500).json({
            success: false,
            message: "Failed to save message"
        });

    }

});


// ===============================
// PUBLIC: RESUMES (only the ones switched "visible" in the admin page)
// ===============================

const safeName = value =>
    String(value || "resume").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "resume";

function sendResume(res, doc, disposition) {
    res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": disposition + '; filename="' + safeName(doc.filename) + '"',
        "Content-Length": String(doc.data.length)
    });
    res.end(doc.data);
}

// The admin page and the portfolio call this first, so the server and database
// connection are already awake by the time a visitor needs them.
app.get("/api/warm", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try { await connectDB(); } catch (err) { /* the real request will report it */ }
    res.status(204).end();
});

app.get("/api/resumes", async (req, res) => {

    try {
        await connectDB();

        const resumes = await Resume.find({ visible: true })
            .sort({ order: 1, createdAt: 1 })
            .select("label filename size updatedAt")
            .lean();

        // the CDN keeps a copy for 30 s and may show an older one for a while while it refreshes,
        // so visitors get the list instantly instead of waiting for a cold server
        res.set("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=600");
        res.json({ success: true, resumes });

    } catch (err) {
        console.error("GET RESUMES ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load resumes" });
    }

});

app.get("/api/resumes/:id/file", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(404).json({ success: false, message: "Not found" });
        }

        await connectDB();

        const doc = await Resume.findOne({ _id: req.params.id, visible: true }).select("+data filename");

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.set("Cache-Control", "public, max-age=60, s-maxage=60");
        sendResume(res, doc, "inline");

    } catch (err) {
        console.error("GET RESUME FILE ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load file" });
    }

});


// ===============================
// ADMIN: LOGIN
// ===============================

app.post("/api/admin/login", async (req, res) => {

    res.set("Cache-Control", "no-store");

    if (!adminEnabled()) {
        return res.status(503).json({ success: false, message: "Admin is not configured" });
    }

    try {
        const password = req.body && req.body.password;
        const shapeOk = typeof password === "string" && password.length > 0 && password.length <= 200;
        const ipKey = "ip:" + sha256(req.ip);

        // the database connection, the lock check and the (deliberately slow) password hash
        // all run at the same time instead of one after the other
        const hashing = shapeOk ? verifyPasswordAsync(password, ADMIN_HASH) : Promise.resolve(false);

        await connectDB();

        const [remaining, correct] = await Promise.all([lockRemaining([ipKey, "global"]), hashing]);

        if (remaining > 0) {
            res.set("Retry-After", String(Math.ceil(remaining / 1000)));
            return res.status(429).json({
                success: false,
                message: "Too many attempts. Try again in " + Math.ceil(remaining / 60000) + " minute(s)."
            });
        }

        if (!correct) {
            await Promise.all([
                recordFailure(ipKey, MAX_FAILS_PER_IP),
                recordFailure("global", MAX_FAILS_GLOBAL),
                sleep(500) // slows guessing down even before the lock starts
            ]);

            return res.status(401).json({ success: false, message: "Wrong password" });
        }

        // the visitor does not wait for these two
        background(clearFailures(ipKey));
        background(sendLoginAlert(whoIsAsking(req)));

        res.json({
            success: true,
            token: signToken(),
            expiresInMs: TOKEN_TTL_MS
        });

    } catch (err) {

        console.error("ADMIN LOGIN ERROR:", err);

        res.status(500).json({ success: false, message: "Login failed" });

    }

});


// ===============================
// ADMIN: LOGOUT  (the token is revoked on the server, so a copied token is dead too)
// Accepts the token in the Authorization header or as the plain-text body.
// ===============================

app.post("/api/admin/logout", async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {
        const fromBody = typeof req.body === "string" ? req.body.trim() : "";
        const token = bearer(req) || fromBody;

        if (adminEnabled() && verifyToken(token)) {
            const data = tokenData(token);

            await connectDB();

            await RevokedToken.updateOne(
                { n: data.n },
                { $setOnInsert: { n: data.n, expiresAt: new Date(data.exp + 60 * 1000) } },
                { upsert: true }
            );
        }

        // same answer whether or not the token was valid
        res.status(204).end();

    } catch (err) {
        console.error("ADMIN LOGOUT ERROR:", err);
        res.status(500).json({ success: false, message: "Logout failed" });
    }

});


// everything below this line needs a valid admin token
app.use("/api/admin", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
app.use("/api/admin", requireAdmin);


// ===============================
// ADMIN: E-MAILED CODES
// ===============================

app.post("/api/admin/otp/request", async (req, res) => {

    try {
        const body = req.body || {};
        const section = typeof body.section === "string" ? body.section : "";

        if (!SECTIONS[section]) {
            return res.status(400).json({ success: false, message: "Unknown section" });
        }

        if (!mailReady()) {
            return res.status(503).json({ success: false, message: "E-mail codes are not set up on the server yet" });
        }

        const intentKey = typeof body.intent === "string" && INTENTS[section][body.intent] ? body.intent : "open";
        const intentText = INTENTS[section][intentKey];
        const label = String(body.label ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 60);

        const loginN = tokenData(bearer(req)).n;

        await connectDB();

        // the three look-ups are independent, so they run together
        const [existing, mine, everyone] = await Promise.all([
            Otp.findOne({ n: loginN, section }).lean(),
            OtpLog.countDocuments({ n: loginN }),
            OtpLog.countDocuments({})
        ]);

        if (existing && Date.now() - new Date(existing.sentAt).getTime() < OTP_COOLDOWN_MS) {
            const wait = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - new Date(existing.sentAt).getTime())) / 1000);
            res.set("Retry-After", String(wait));
            return res.status(429).json({ success: false, message: "Please wait " + wait + " seconds before asking for another code." });
        }

        if (mine >= OTP_MAX_PER_LOGIN_HOUR || everyone >= OTP_MAX_GLOBAL_HOUR) {
            return res.status(429).json({ success: false, message: "Too many codes requested. Try again later." });
        }

        const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
        const codeHash = sha256(code + ":" + loginN + ":" + section + ":" + TOKEN_SECRET);

        await Promise.all([
            Otp.findOneAndUpdate(
                { n: loginN, section },
                { $set: { codeHash, attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + OTP_TTL_MS) } },
                { upsert: true }
            ),
            OtpLog.create({ n: loginN })
        ]);

        try {
            await sendOtpMail({ code, section, intentText, label, who: whoIsAsking(req) });
        } catch (err) {
            console.error("OTP MAIL ERROR:", err);
            await Otp.deleteOne({ n: loginN, section });
            return res.status(502).json({ success: false, message: "Could not send the e-mail. Check the server mail settings." });
        }

        // the code itself is NEVER part of the response
        res.json({
            success: true,
            sentTo: maskEmail(mailTo()),
            expiresInMs: OTP_TTL_MS,
            cooldownMs: OTP_COOLDOWN_MS
        });

    } catch (err) {
        console.error("OTP REQUEST ERROR:", err);
        res.status(500).json({ success: false, message: "Could not send a code" });
    }

});

app.post("/api/admin/otp/verify", async (req, res) => {

    try {
        const body = req.body || {};
        const section = typeof body.section === "string" ? body.section : "";
        const code = typeof body.code === "string" ? body.code.trim() : "";

        if (!SECTIONS[section] || !/^\d{6}$/.test(code)) {
            return res.status(400).json({ success: false, message: "Enter the 6-digit code from your e-mail" });
        }

        const loginN = tokenData(bearer(req)).n;

        await connectDB();

        // count the attempt first, so parallel guesses cannot sneak past the limit
        const rec = await Otp.findOneAndUpdate(
            { n: loginN, section, expiresAt: { $gt: new Date() } },
            { $inc: { attempts: 1 } },
            { new: true }
        );

        if (!rec) {
            return res.status(400).json({ success: false, message: "That code has expired. Ask for a new one." });
        }

        if (rec.attempts > OTP_MAX_TRIES) {
            await Otp.deleteOne({ n: loginN, section });
            return res.status(429).json({ success: false, message: "Too many wrong codes. Ask for a new one." });
        }

        const given = Buffer.from(sha256(code + ":" + loginN + ":" + section + ":" + TOKEN_SECRET));
        const wanted = Buffer.from(String(rec.codeHash));

        if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
            await sleep(400);
            const left = Math.max(0, OTP_MAX_TRIES - rec.attempts);
            return res.status(400).json({ success: false, message: "Wrong code. " + left + (left === 1 ? " try" : " tries") + " left." });
        }

        // a code works exactly once
        await Otp.deleteOne({ n: loginN, section });

        res.json({
            success: true,
            unlockToken: signUnlockToken(section, loginN),
            expiresInMs: UNLOCK_TTL_MS
        });

    } catch (err) {
        console.error("OTP VERIFY ERROR:", err);
        res.status(500).json({ success: false, message: "Could not check the code" });
    }

});

// "Lock now": kills the unlock token on the server too
app.post("/api/admin/otp/lock", async (req, res) => {

    try {
        const section = req.body && typeof req.body.section === "string" ? req.body.section : "";
        const token = String(req.headers["x-unlock"] || "");
        const data = SECTIONS[section] ? readUnlockToken(token, section, tokenData(bearer(req)).n) : null;

        if (data) {
            await connectDB();

            await RevokedToken.updateOne(
                { n: data.n },
                { $setOnInsert: { n: data.n, expiresAt: new Date(data.exp + 60 * 1000) } },
                { upsert: true }
            );
        }

        res.json({ success: true });

    } catch (err) {
        console.error("OTP LOCK ERROR:", err);
        res.status(500).json({ success: false, message: "Could not lock" });
    }

});

// (each section's unlock token is checked inside requireAdmin, together with the login, in one query)


// ===============================
// ADMIN: MESSAGES
// ===============================

app.get("/api/admin/messages", async (req, res) => {

    try {
        await connectDB();

        const messages = await Message.find().sort({ createdAt: -1 }).limit(500).lean();

        res.json({ success: true, messages });

    } catch (err) {
        console.error("ADMIN MESSAGES ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load messages" });
    }

});

app.post("/api/admin/messages/bulk", async (req, res) => {

    try {
        const { action, ids } = req.body || {};

        if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(validId)) {
            return res.status(400).json({ success: false, message: "Bad ids" });
        }

        await connectDB();

        const filter = { _id: { $in: ids } };
        let result;

        if (action === "read") result = await Message.updateMany(filter, { $set: { read: true } });
        else if (action === "unread") result = await Message.updateMany(filter, { $set: { read: false } });
        else if (action === "delete") result = await Message.deleteMany(filter);
        else return res.status(400).json({ success: false, message: "Unknown action" });

        res.json({ success: true, affected: result.deletedCount ?? result.modifiedCount ?? 0 });

    } catch (err) {
        console.error("ADMIN MESSAGE BULK ERROR:", err);
        res.status(500).json({ success: false, message: "Bulk action failed" });
    }

});

app.patch("/api/admin/messages/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        const body = req.body || {};

        if (typeof body.read !== "boolean") {
            return res.status(400).json({ success: false, message: "Nothing to change" });
        }

        await connectDB();

        const doc = await Message.findByIdAndUpdate(
            req.params.id,
            { $set: { read: body.read } },
            { new: true }
        ).lean();

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true, message: doc });

    } catch (err) {
        console.error("ADMIN MESSAGE PATCH ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to update message" });
    }

});

app.delete("/api/admin/messages/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        await connectDB();

        const doc = await Message.findByIdAndDelete(req.params.id);

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true });

    } catch (err) {
        console.error("ADMIN MESSAGE DELETE ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to delete message" });
    }

});


// ===============================
// ADMIN: REVIEWS
// (a review shows on the website only when approved AND verifiedClient are both true)
// ===============================

app.get("/api/admin/reviews", async (req, res) => {

    try {
        await connectDB();

        const reviews = await Review.find().sort({ createdAt: -1 }).limit(500).lean();

        res.json({ success: true, reviews });

    } catch (err) {
        console.error("ADMIN REVIEWS ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load reviews" });
    }

});

app.patch("/api/admin/reviews/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        const body = req.body || {};
        const set = {};

        if (typeof body.approved === "boolean") set.approved = body.approved;
        if (typeof body.verifiedClient === "boolean") set.verifiedClient = body.verifiedClient;

        if (typeof body.name === "string") {
            const v = body.name.trim().slice(0, 80);
            if (!v) return res.status(400).json({ success: false, message: "Name cannot be empty" });
            set.name = v;
        }

        if (typeof body.review === "string") {
            const v = body.review.trim().slice(0, 1000);
            if (!v) return res.status(400).json({ success: false, message: "Review cannot be empty" });
            set.review = v;
        }

        if (typeof body.country === "string") set.country = body.country.trim().slice(0, 60);
        if (typeof body.service === "string") set.service = body.service.trim().slice(0, 80);
        if (typeof body.recommend === "string") set.recommend = body.recommend.trim().slice(0, 20);

        if (body.rating !== undefined) {
            const n = Number(body.rating);
            if (!Number.isInteger(n) || n < 1 || n > 5) {
                return res.status(400).json({ success: false, message: "Rating must be 1 to 5" });
            }
            set.rating = n;
        }

        if (!Object.keys(set).length) {
            return res.status(400).json({ success: false, message: "Nothing to change" });
        }

        await connectDB();

        const doc = await Review.findByIdAndUpdate(
            req.params.id,
            { $set: set },
            { new: true, runValidators: true }
        ).lean();

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true, review: doc });

    } catch (err) {
        console.error("ADMIN REVIEW PATCH ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to update review" });
    }

});

app.delete("/api/admin/reviews/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        await connectDB();

        const doc = await Review.findByIdAndDelete(req.params.id);

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true });

    } catch (err) {
        console.error("ADMIN REVIEW DELETE ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to delete review" });
    }

});


app.post("/api/admin/reviews/bulk", async (req, res) => {

    try {
        const { action, ids } = req.body || {};

        if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(validId)) {
            return res.status(400).json({ success: false, message: "Bad ids" });
        }

        await connectDB();

        const filter = { _id: { $in: ids } };
        let result;

        if (action === "publish") result = await Review.updateMany(filter, { $set: { approved: true, verifiedClient: true } });
        else if (action === "unpublish") result = await Review.updateMany(filter, { $set: { approved: false } });
        else if (action === "delete") result = await Review.deleteMany(filter);
        else return res.status(400).json({ success: false, message: "Unknown action" });

        res.json({ success: true, affected: result.deletedCount ?? result.modifiedCount ?? 0 });

    } catch (err) {
        console.error("ADMIN REVIEW BULK ERROR:", err);
        res.status(500).json({ success: false, message: "Bulk action failed" });
    }

});


// ===============================
// ADMIN: RESUMES (PDF files stored in MongoDB)
// ===============================

app.get("/api/admin/resumes", async (req, res) => {

    try {
        await connectDB();

        const resumes = await Resume.find().sort({ order: 1, createdAt: 1 }).lean();

        res.json({ success: true, resumes, maxBytes: MAX_RESUME_BYTES, maxFiles: MAX_RESUMES });

    } catch (err) {
        console.error("ADMIN RESUMES ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load resumes" });
    }

});

app.post("/api/admin/resumes", async (req, res) => {

    try {
        const { label, filename, data } = req.body || {};

        const cleanLabel = String(label ?? "").trim().slice(0, 80);
        const cleanFile = safeName(String(filename ?? "").trim());

        if (!cleanLabel) {
            return res.status(400).json({ success: false, message: "Give the resume a name" });
        }

        if (typeof data !== "string" || !data.length) {
            return res.status(400).json({ success: false, message: "No file received" });
        }

        const buf = Buffer.from(data, "base64");

        if (buf.length < 100) {
            return res.status(400).json({ success: false, message: "The file looks empty" });
        }

        if (buf.length > MAX_RESUME_BYTES) {
            return res.status(413).json({ success: false, message: "File is too large (3 MB maximum)" });
        }

        // real PDFs start with %PDF-  (the file extension alone proves nothing)
        if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") {
            return res.status(400).json({ success: false, message: "Only PDF files are allowed" });
        }

        await connectDB();

        if (await Resume.countDocuments() >= MAX_RESUMES) {
            return res.status(400).json({ success: false, message: "Limit reached (" + MAX_RESUMES + " files). Delete one first." });
        }

        const last = await Resume.findOne().sort({ order: -1 }).select("order").lean();

        const doc = await Resume.create({
            label: cleanLabel,
            filename: cleanFile.toLowerCase().endsWith(".pdf") ? cleanFile : cleanFile + ".pdf",
            size: buf.length,
            data: buf,
            order: last ? (last.order || 0) + 1 : 0
        });

        const resume = await Resume.findById(doc._id).lean();

        res.status(201).json({ success: true, resume });

    } catch (err) {
        console.error("ADMIN RESUME UPLOAD ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to save the file" });
    }

});

app.get("/api/admin/resumes/:id/file", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        await connectDB();

        const doc = await Resume.findById(req.params.id).select("+data filename");

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        sendResume(res, doc, "attachment");

    } catch (err) {
        console.error("ADMIN RESUME FILE ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to load file" });
    }

});

app.patch("/api/admin/resumes/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        const body = req.body || {};
        const set = {};

        if (typeof body.label === "string") {
            const v = body.label.trim().slice(0, 80);
            if (!v) return res.status(400).json({ success: false, message: "Name cannot be empty" });
            set.label = v;
        }

        if (typeof body.visible === "boolean") set.visible = body.visible;

        if (Number.isInteger(body.order) && body.order >= 0 && body.order < 1000) set.order = body.order;

        if (!Object.keys(set).length) {
            return res.status(400).json({ success: false, message: "Nothing to change" });
        }

        await connectDB();

        const doc = await Resume.findByIdAndUpdate(
            req.params.id,
            { $set: set },
            { new: true, runValidators: true }
        ).lean();

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true, resume: doc });

    } catch (err) {
        console.error("ADMIN RESUME PATCH ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to update resume" });
    }

});

app.delete("/api/admin/resumes/:id", async (req, res) => {

    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Bad id" });
        }

        await connectDB();

        const doc = await Resume.findByIdAndDelete(req.params.id);

        if (!doc) return res.status(404).json({ success: false, message: "Not found" });

        res.json({ success: true });

    } catch (err) {
        console.error("ADMIN RESUME DELETE ERROR:", err);
        res.status(500).json({ success: false, message: "Failed to delete resume" });
    }

});


// ===============================
// BAD JSON / UNEXPECTED ERRORS
// ===============================

app.use((err, req, res, next) => {

    if (err && err.type === "entity.too.large") {
        return res.status(413).json({ success: false, message: "File is too large (3 MB maximum)" });
    }

    res.status(400).json({ success: false, message: "Bad request" });
});


// ===============================
// SERVER
// ===============================

const PORT = process.env.PORT || 8000;

if (!HASH_MODE) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;