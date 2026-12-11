/* =========================================================
   PORTFOLIO BACKEND  (one file)

   Public:   reviews (read + submit), contact form (saved copy)
   Private:  /api/admin/*  (login, messages, reviews)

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

function requireAdmin(req, res, next) {

    if (!adminEnabled()) {
        return res.status(503).json({ success: false, message: "Admin is not configured" });
    }

    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";

    if (!verifyToken(token)) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    next();
}

const validId = id => typeof id === "string" && mongoose.isValidObjectId(id);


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
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({ limit: "20kb" }));

app.use((req, res, next) => {
    res.set({
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer"
    });
    next();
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
            reviews: "/api/reviews"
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

        if (!emailRegex.test(email)) {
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
// ADMIN: LOGIN
// ===============================

app.post("/api/admin/login", async (req, res) => {

    res.set("Cache-Control", "no-store");

    if (!adminEnabled()) {
        return res.status(503).json({ success: false, message: "Admin is not configured" });
    }

    try {

        await connectDB();

        const ipKey = "ip:" + sha256(req.ip);

        const remaining = await lockRemaining([ipKey, "global"]);

        if (remaining > 0) {
            res.set("Retry-After", String(Math.ceil(remaining / 1000)));
            return res.status(429).json({
                success: false,
                message: "Too many attempts. Try again in " + Math.ceil(remaining / 60000) + " minute(s)."
            });
        }

        const password = req.body && req.body.password;

        const correct =
            typeof password === "string" &&
            password.length > 0 &&
            password.length <= 200 &&
            verifyPassword(password, ADMIN_HASH);

        if (!correct) {
            await recordFailure(ipKey, MAX_FAILS_PER_IP);
            await recordFailure("global", MAX_FAILS_GLOBAL);
            await sleep(500); // slows guessing down even before the lock starts

            return res.status(401).json({ success: false, message: "Wrong password" });
        }

        await clearFailures(ipKey);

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


// everything below this line needs a valid admin token
app.use("/api/admin", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
app.use("/api/admin", requireAdmin);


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


// ===============================
// BAD JSON / UNEXPECTED ERRORS
// ===============================

app.use((err, req, res, next) => {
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