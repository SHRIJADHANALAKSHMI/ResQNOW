import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import * as db from "../db.js";
import * as mail from "../mail.js";

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET || "your-super-secret-key";
if (JWT_SECRET === "your-super-secret-key") {
  console.warn("Security warning: Using default JWT_SECRET. Please set a strong secret in your .env file.");
}

function signUserToken(userId, email) {
  return jwt.sign({ userId, email, type: "user" }, JWT_SECRET, { expiresIn: "7d" });
}

router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = (email || "").trim().toLowerCase();
    const trimmedName = (name || "").trim();

    if (!trimmedName || !normalizedEmail || !password) {
      return res.status(400).json({ error: "Name, email and password are required." });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existingUser = await db.query("SELECT id FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
    if (existingUser.length > 0) {
      return res.status(409).json({ error: "This email is already registered. Please log in." });
    }
    
    const password_hash = await bcrypt.hash(password, 10);

    const result = await db.query(
      "INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)",
      [trimmedName, normalizedEmail, password_hash]
    );
    
    const userId = result.insertId;

    const confirmationToken = jwt.sign({ userId, email: normalizedEmail }, JWT_SECRET, { expiresIn: "1d" });
    
    const confirmationUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/confirm-email?token=${encodeURIComponent(confirmationToken)}`;

    try {
      await mail.sendMail({
        to: normalizedEmail,
        subject: "Confirm Your Email for ResQNow",
        html: `Hello ${trimmedName},<br><br>Thank you for registering with ResQNow. Please click the link below to confirm your email address:<br><br><a href="${confirmationUrl}">Confirm Email</a><br><br>This link will expire in 24 hours.<br><br>Regards,<br>ResQNow Team`,
      });
      console.log(`[User Registration] Confirmation email sent to ${normalizedEmail}`);
    } catch (mailErr) {
      console.error("[User Registration confirmation email failed]", mailErr?.message || mailErr);
    }

    res.status(201).json({
      message: "We have sent you a link for confirmation, please confirm to login",
    });

  } catch (err) {
    console.error("[User Registration Error]", err);
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "This email is already registered. Please log in." });
    }
    return res.status(500).json({ error: "Registration failed due to a server error." });
  }
});

router.post('/login', async (req, res) => {

  try {

    const { email, password } = req.body;

    const normalizedEmail = (email || "").trim().toLowerCase();



    if (!normalizedEmail || !password) {

      return res.status(400).json({ error: "Email and password are required." });

    }



    const [user] = await db.query("SELECT * FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);



    // Added explicit logging as requested

    console.log(`[User Login] Attempting login for ${normalizedEmail}. User data from DB:`, user);



    if (!user) {

      return res.status(401).json({ error: "Invalid email or password." });

    }



    if (!user.email_confirmed) {

        console.warn(`[User Login] Login failed for ${normalizedEmail}: email not confirmed.`);

        return res.status(403).json({ error: "Please confirm your email before logging in. Check your inbox for a confirmation link." });

    }



    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {

      return res.status(401).json({ error: "Invalid email or password." });

    }



    const token = signUserToken(user.id, user.email);

    

    res.json({

      token,

      user: {

        id: user.id,

        name: user.full_name,

        email: user.email,

      },

    });

  } catch (err) {

    console.error("[User Login Error]", err);

    return res.status(500).json({ error: "Login failed due to a server error." });

  }

});



router.get('/confirm-email', async (req, res) => {

    // No direct connection object needed; using db.query helper

    try {

        const { token } = req.query;

        if (!token) {

            return res.status(400).json({error: 'Confirmation token is missing.'});

        }



        const decoded = jwt.verify(token, JWT_SECRET);

        const { userId } = decoded;

        console.log(`[Confirm-Email] STEP 1: Token decoded for userId: ${userId}`);



        // Use db.query helper to avoid calling .getConnection on a Promise
        // connection = await db.getPool().getConnection();

        // transactions not required for this simple update; using single query via db.query

        // Using db.query to perform the update (no explicit transaction)



        const updateResult = await db.query("UPDATE users SET email_confirmed = 1 WHERE id = ?", [userId]);



        console.log('[Confirm-Email] Update result:', updateResult);



        if (updateResult && typeof updateResult.affectedRows !== 'undefined' && updateResult.affectedRows === 0) {
          console.error(`[Confirm-Email] FAILED: No rows affected for ID ${userId}.`);
          return res.status(404).json({ error: "User not found or already confirmed." });
        }

        

        const userRows = await db.query("SELECT email, email_confirmed FROM users WHERE id = ? LIMIT 1", [userId]);

        console.log('[Confirm-Email] Verification SELECT executed. User status:', userRows[0]);

        

        if (userRows[0] && userRows[0].email_confirmed == 1) {
            console.log('[Confirm-Email] SUCCESS: email_confirmed is set for userId', userId);
            return res.status(200).json({ message: "Email confirmed successfully. You can now log in." });
        } else {
            console.error('[Confirm-Email] FAILED: email_confirmed NOT set after update.');
            return res.status(500).json({ error: 'Failed to confirm email.' });
        }



    } catch (err) {

        console.error("[Email Confirmation Error]", err);

        if (err instanceof jwt.JsonWebTokenError) {

            return res.status(400).json({ error: 'Invalid or expired confirmation link.'});

        }

        res.status(500).json({ error: 'Failed to confirm email due to a server error.' });

    }

});


export default router;
